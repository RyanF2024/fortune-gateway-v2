-- Build 13.3: tenant budgets, atomic worst-case reservations under row lock, per-tenant usage (additive).

-- 1. Tenant budgets: one hard monthly limit per tenant binding. The row is also the reservation lock.
CREATE TABLE public.tenant_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.applications(id),
  tenant_binding_id uuid NOT NULL UNIQUE REFERENCES public.application_tenant_bindings(id),
  monthly_limit_usd numeric CHECK (monthly_limit_usd IS NULL OR monthly_limit_usd > 0),
  monthly_token_limit bigint CHECK (monthly_token_limit IS NULL OR monthly_token_limit > 0),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (monthly_limit_usd IS NOT NULL OR monthly_token_limit IS NOT NULL)
);
CREATE INDEX tenant_budgets_org_idx ON public.tenant_budgets (organization_id);
CREATE INDEX tenant_budgets_application_idx ON public.tenant_budgets (application_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_budgets TO authenticated;
GRANT ALL ON public.tenant_budgets TO service_role;
ALTER TABLE public.tenant_budgets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant budgets read by members" ON public.tenant_budgets FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));
CREATE POLICY "Tenant budgets insert by admins" ON public.tenant_budgets FOR INSERT TO authenticated
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN'::public.member_role));
CREATE POLICY "Tenant budgets update by admins" ON public.tenant_budgets FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, 'ADMIN'::public.member_role))
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN'::public.member_role));
CREATE POLICY "Tenant budgets delete by admins" ON public.tenant_budgets FOR DELETE TO authenticated
  USING (public.has_org_role(organization_id, 'ADMIN'::public.member_role));

CREATE FUNCTION public.tenant_budget_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.application_tenant_bindings b
      where b.id = new.tenant_binding_id and b.organization_id = new.organization_id and b.application_id = new.application_id) then
      raise exception 'The tenant binding must belong to the budget''s organisation and application';
    end if;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now(); new.updated_at := now();
    return new;
  end if;
  if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
     or new.application_id is distinct from old.application_id or new.tenant_binding_id is distinct from old.tenant_binding_id
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Tenant budget identity is immutable';
  end if;
  new.updated_at := now();
  return new;
end $$;
REVOKE EXECUTE ON FUNCTION public.tenant_budget_guard() FROM public, anon, authenticated;
CREATE TRIGGER tenant_budget_guard BEFORE INSERT OR UPDATE ON public.tenant_budgets
  FOR EACH ROW EXECUTE FUNCTION public.tenant_budget_guard();
CREATE TRIGGER tenant_budgets_audit AFTER INSERT OR UPDATE OR DELETE ON public.tenant_budgets
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- 2. Reservations: one per canonical task. Spend itself stays on ai_tasks; this holds only the in-flight ceiling.
CREATE TABLE public.tenant_budget_reservations (
  task_id uuid PRIMARY KEY REFERENCES public.ai_tasks(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.applications(id),
  tenant_binding_id uuid NOT NULL REFERENCES public.application_tenant_bindings(id),
  period_start timestamptz NOT NULL,
  reserved_usd numeric NOT NULL CHECK (reserved_usd >= 0),
  reserved_tokens bigint NOT NULL CHECK (reserved_tokens >= 0),
  limit_usd numeric,
  token_limit bigint,
  status text NOT NULL DEFAULT 'HELD' CHECK (status IN ('HELD','SETTLED','RELEASED')),
  actual_usd numeric,
  actual_tokens bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);
CREATE INDEX tenant_budget_reservations_org_idx ON public.tenant_budget_reservations (organization_id);
CREATE INDEX tenant_budget_reservations_application_idx ON public.tenant_budget_reservations (application_id);
CREATE INDEX tenant_budget_reservations_binding_idx ON public.tenant_budget_reservations (tenant_binding_id, period_start);
CREATE INDEX tenant_budget_reservations_held_idx ON public.tenant_budget_reservations (tenant_binding_id) WHERE status = 'HELD';

GRANT SELECT ON public.tenant_budget_reservations TO authenticated;
GRANT ALL ON public.tenant_budget_reservations TO service_role;
ALTER TABLE public.tenant_budget_reservations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant reservations read by members" ON public.tenant_budget_reservations FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

-- 3. Reserve under the budget's row lock. Committed spend and open holds are read in ONE statement (one
--    snapshot) so a run settling at the same moment is counted exactly once.
CREATE FUNCTION public.reserve_tenant_budget(_org uuid, _app uuid, _binding uuid, _task uuid, _usd numeric, _tokens bigint)
RETURNS TABLE(outcome text, limit_usd numeric, token_limit bigint, committed_usd numeric, committed_tokens bigint, held_usd numeric, held_tokens bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare b public.tenant_budgets; t public.ai_tasks; p timestamptz;
  c_usd numeric; c_tok bigint; h_usd numeric; h_tok bigint;
begin
  if _usd is null or _tokens is null or _usd < 0 or _tokens < 0 or _usd::text in ('NaN','Infinity','-Infinity') then
    return query select 'INVALID_ESTIMATE'::text, null::numeric, null::bigint, null::numeric, null::bigint, null::numeric, null::bigint; return;
  end if;
  select * into b from public.tenant_budgets x
    where x.tenant_binding_id = _binding and x.organization_id = _org and x.application_id = _app for update;
  if b.id is null then
    return query select 'NO_BUDGET'::text, null::numeric, null::bigint, null::numeric, null::bigint, null::numeric, null::bigint; return;
  end if;
  select * into t from public.ai_tasks x where x.id = _task;
  if t.id is null or t.organization_id <> _org or t.application_id <> _app or t.tenant_binding_id is distinct from _binding
     or t.status in ('COMPLETED','FAILED','TIMEOUT','CANCELLED') then
    return query select 'TASK_MISMATCH'::text, b.monthly_limit_usd, b.monthly_token_limit, null::numeric, null::bigint, null::numeric, null::bigint; return;
  end if;
  p := date_trunc('month', t.created_at);

  select
    (select coalesce(sum(x.cost_amount), 0) from public.ai_tasks x where x.tenant_binding_id = _binding and x.created_at >= p
       and x.created_at < p + interval '1 month' and x.status in ('COMPLETED','FAILED','TIMEOUT','CANCELLED')),
    (select coalesce(sum(x.total_tokens), 0) from public.ai_tasks x where x.tenant_binding_id = _binding and x.created_at >= p
       and x.created_at < p + interval '1 month' and x.status in ('COMPLETED','FAILED','TIMEOUT','CANCELLED')),
    (select coalesce(sum(r.reserved_usd), 0) from public.tenant_budget_reservations r
       where r.tenant_binding_id = _binding and r.status = 'HELD' and r.period_start = p and r.task_id <> _task),
    (select coalesce(sum(r.reserved_tokens), 0) from public.tenant_budget_reservations r
       where r.tenant_binding_id = _binding and r.status = 'HELD' and r.period_start = p and r.task_id <> _task)
  into c_usd, c_tok, h_usd, h_tok;

  if exists (select 1 from public.tenant_budget_reservations r where r.task_id = _task) then
    return query select 'RESERVED'::text, b.monthly_limit_usd, b.monthly_token_limit, c_usd, c_tok, h_usd, h_tok; return;
  end if;
  if (b.monthly_limit_usd is not null and c_usd + h_usd + _usd > b.monthly_limit_usd)
     or (b.monthly_token_limit is not null and c_tok + h_tok + _tokens > b.monthly_token_limit) then
    return query select 'TENANT_BUDGET_EXCEEDED'::text, b.monthly_limit_usd, b.monthly_token_limit, c_usd, c_tok, h_usd, h_tok; return;
  end if;

  insert into public.tenant_budget_reservations
    (task_id, organization_id, application_id, tenant_binding_id, period_start, reserved_usd, reserved_tokens, limit_usd, token_limit)
  values (_task, _org, _app, _binding, p, _usd, _tokens, b.monthly_limit_usd, b.monthly_token_limit);
  return query select 'RESERVED'::text, b.monthly_limit_usd, b.monthly_token_limit, c_usd, c_tok, h_usd, h_tok;
end $$;
REVOKE EXECUTE ON FUNCTION public.reserve_tenant_budget(uuid, uuid, uuid, uuid, numeric, bigint) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_tenant_budget(uuid, uuid, uuid, uuid, numeric, bigint) TO service_role;

-- 4. Settlement happens in the same transaction as the canonical terminal write, so no code path can forget it.
CREATE FUNCTION public.tenant_budget_settle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  update public.tenant_budget_reservations r
    set status = case when new.status = 'COMPLETED' then 'SETTLED' else 'RELEASED' end,
        actual_usd = coalesce(new.cost_amount, 0), actual_tokens = coalesce(new.total_tokens, 0), settled_at = now()
    where r.task_id = new.id and r.status = 'HELD';
  return null;
end $$;
REVOKE EXECUTE ON FUNCTION public.tenant_budget_settle() FROM public, anon, authenticated;
CREATE TRIGGER tenant_budget_settle AFTER UPDATE OF status ON public.ai_tasks
  FOR EACH ROW
  WHEN (new.tenant_binding_id IS NOT NULL AND new.status IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED') AND old.status IS DISTINCT FROM new.status)
  EXECUTE FUNCTION public.tenant_budget_settle();

-- 5. Per-tenant usage from canonical runs (caller's own access rules apply).
CREATE FUNCTION public.tenant_usage_summary(_org uuid, _from timestamptz DEFAULT date_trunc('month', now()), _app uuid DEFAULT NULL)
RETURNS TABLE(tenant_binding_id uuid, application_id uuid, application_name text, tenant_ref text, display_name text, binding_status text,
  runs bigint, completed bigint, failed bigint, input_tokens bigint, output_tokens bigint, total_tokens bigint, cost_usd numeric,
  month_usd numeric, month_tokens bigint, held_usd numeric, held_tokens bigint, open_holds bigint,
  monthly_limit_usd numeric, monthly_token_limit bigint, budget_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  select b.id, b.application_id, a.name, b.tenant_ref, b.display_name, b.status,
    coalesce(u.runs, 0), coalesce(u.completed, 0), coalesce(u.failed, 0),
    coalesce(u.input_tokens, 0), coalesce(u.output_tokens, 0), coalesce(u.total_tokens, 0), coalesce(u.cost_usd, 0),
    coalesce(m.month_usd, 0), coalesce(m.month_tokens, 0),
    coalesce(h.held_usd, 0), coalesce(h.held_tokens, 0), coalesce(h.open_holds, 0),
    tb.monthly_limit_usd, tb.monthly_token_limit, tb.id
  from public.application_tenant_bindings b
  join public.applications a on a.id = b.application_id
  left join public.tenant_budgets tb on tb.tenant_binding_id = b.id
  left join lateral (
    select count(*) runs, count(*) filter (where t.status = 'COMPLETED') completed,
      count(*) filter (where t.status in ('FAILED','TIMEOUT')) failed,
      sum(t.input_tokens)::bigint input_tokens, sum(t.output_tokens)::bigint output_tokens, sum(t.total_tokens)::bigint total_tokens,
      sum(t.cost_amount) cost_usd
    from public.ai_tasks t where t.tenant_binding_id = b.id and t.created_at >= _from) u on true
  left join lateral (
    select sum(t.cost_amount) month_usd, sum(t.total_tokens)::bigint month_tokens
    from public.ai_tasks t where t.tenant_binding_id = b.id and t.created_at >= date_trunc('month', now())
      and t.status in ('COMPLETED','FAILED','TIMEOUT','CANCELLED')) m on true
  left join lateral (
    select sum(r.reserved_usd) held_usd, sum(r.reserved_tokens)::bigint held_tokens, count(*) open_holds
    from public.tenant_budget_reservations r where r.tenant_binding_id = b.id and r.status = 'HELD'
      and r.period_start = date_trunc('month', now())) h on true
  where b.organization_id = _org and (_app is null or b.application_id = _app)
  order by coalesce(u.cost_usd, 0) desc, b.tenant_ref
$$;
REVOKE EXECUTE ON FUNCTION public.tenant_usage_summary(uuid, timestamptz, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.tenant_usage_summary(uuid, timestamptz, uuid) TO authenticated, service_role;
-- Tools registry
create table public.tools (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  risk_class text not null default 'R0' check (risk_class in ('R0','R1','R2','R3')),
  input_schema jsonb not null default '{}',
  status text not null default 'ACTIVE' check (status in ('ACTIVE','DISABLED')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, slug)
);
grant select, insert, update on public.tools to authenticated;
grant all on public.tools to service_role;
alter table public.tools enable row level security;
create policy "Tools read by members" on public.tools for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Tools insert by admins" on public.tools for insert to authenticated with check (public.has_org_role(organization_id,'ADMIN') and created_by = auth.uid());
create policy "Tools update by admins" on public.tools for update to authenticated using (public.has_org_role(organization_id,'ADMIN')) with check (public.has_org_role(organization_id,'ADMIN'));
create trigger tools_touch before update on public.tools for each row execute function public.touch_updated_at();
create trigger tools_audit after insert or update on public.tools for each row execute function public.audit_row('tool');

create table public.tool_executions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  tool_id uuid not null references public.tools(id) on delete cascade,
  task_id uuid references public.ai_tasks(id) on delete set null,
  application_id uuid references public.applications(id) on delete set null,
  agent_id uuid references public.agents(id) on delete set null,
  api_key_id uuid references public.api_keys(id) on delete set null,
  risk_class text not null,
  decision text not null check (decision in ('ALLOWED','DENIED','PENDING_APPROVAL','APPROVED','REJECTED')),
  reason text not null,
  input jsonb not null default '{}',
  output jsonb,
  latency_ms integer,
  trace_id text not null,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.tool_executions(organization_id, created_at desc);
grant select on public.tool_executions to authenticated;
grant all on public.tool_executions to service_role;
alter table public.tool_executions enable row level security;
create policy "Tool executions read by members" on public.tool_executions for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));

create or replace function public.decide_tool_execution(_id uuid, _approve boolean, _note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.tool_executions;
begin
  select * into e from public.tool_executions where id = _id;
  if e.id is null then raise exception 'Tool call not found'; end if;
  if not public.has_org_role(e.organization_id,'ADMIN') then raise exception 'You need admin rights to decide tool calls'; end if;
  if e.decision <> 'PENDING_APPROVAL' then raise exception 'This tool call was already decided'; end if;
  update public.tool_executions set decision = case when _approve then 'APPROVED' else 'REJECTED' end,
    reason = coalesce(nullif(trim(_note),''), case when _approve then 'Approved by a human.' else 'Rejected by a human.' end),
    decided_by = auth.uid(), decided_at = now() where id = _id;
  perform public.write_audit(e.organization_id, case when _approve then 'tool_call.approved' else 'tool_call.rejected' end, 'tool_execution', _id, null, jsonb_build_object('note', _note), '{}'::jsonb);
end $$;
revoke execute on function public.decide_tool_execution(uuid, boolean, text) from public, anon;
grant execute on function public.decide_tool_execution(uuid, boolean, text) to authenticated;

-- Response cache (service role only)
create table public.response_cache (
  organization_id uuid not null references public.organisations(id) on delete cascade,
  cache_key text not null,
  task_id uuid references public.ai_tasks(id) on delete set null,
  model_id uuid references public.models(id) on delete cascade,
  output jsonb not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_amount numeric not null default 0,
  latency_ms integer,
  hit_count integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, cache_key)
);
grant all on public.response_cache to service_role;
alter table public.response_cache enable row level security;

-- Alerts
create table public.alert_settings (
  organization_id uuid primary key references public.organisations(id) on delete cascade,
  daily_spend_limit numeric,
  failure_rate_threshold numeric not null default 0.10,
  p95_latency_ms integer not null default 20000,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.alert_settings to authenticated;
grant all on public.alert_settings to service_role;
alter table public.alert_settings enable row level security;
create policy "Alert settings read by members" on public.alert_settings for select to authenticated using (public.is_org_member(organization_id));
create policy "Alert settings insert by admins" on public.alert_settings for insert to authenticated with check (public.has_org_role(organization_id,'ADMIN'));
create policy "Alert settings update by admins" on public.alert_settings for update to authenticated using (public.has_org_role(organization_id,'ADMIN')) with check (public.has_org_role(organization_id,'ADMIN'));
create trigger alert_settings_touch before update on public.alert_settings for each row execute function public.touch_updated_at();
create trigger alert_settings_audit after insert or update on public.alert_settings for each row execute function public.audit_row('alert_settings');

create table public.runtime_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  rule text not null,
  severity text not null default 'WARNING' check (severity in ('INFO','WARNING','CRITICAL')),
  status text not null default 'OPEN' check (status in ('OPEN','ACKNOWLEDGED','RESOLVED')),
  message text not null,
  details jsonb not null default '{}',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  resolved_at timestamptz,
  updated_by uuid
);
create unique index runtime_alerts_one_active on public.runtime_alerts(organization_id, rule) where status <> 'RESOLVED';
grant select on public.runtime_alerts to authenticated;
grant all on public.runtime_alerts to service_role;
alter table public.runtime_alerts enable row level security;
create policy "Alerts read by members" on public.runtime_alerts for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));

create or replace function public.set_alert_status(_id uuid, _status text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.runtime_alerts;
begin
  select * into a from public.runtime_alerts where id = _id;
  if a.id is null then raise exception 'Alert not found'; end if;
  if not public.has_org_role(a.organization_id,'OPERATOR') then raise exception 'You need operator rights to change alerts'; end if;
  if _status not in ('ACKNOWLEDGED','RESOLVED') then raise exception 'Invalid status'; end if;
  update public.runtime_alerts set status = _status, updated_by = auth.uid(), resolved_at = case when _status = 'RESOLVED' then now() else null end where id = _id;
  perform public.write_audit(a.organization_id, 'alert.' || lower(_status), 'runtime_alert', _id, null, null, '{}'::jsonb);
end $$;
revoke execute on function public.set_alert_status(uuid, text) from public, anon;
grant execute on function public.set_alert_status(uuid, text) to authenticated;

-- Deterministic alert rules. Service role only; auto-resolves when a condition clears.
create or replace function public.evaluate_runtime_alerts(_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.alert_settings; n int; failed int; p95 numeric; spend numeric; down text[];
  procedure_rule text;
begin
  select * into s from public.alert_settings where organization_id = _org;
  if s.organization_id is null then s.failure_rate_threshold := 0.10; s.p95_latency_ms := 20000; end if;

  with recent as (select status, latency_ms from public.ai_tasks where organization_id = _org and status in ('COMPLETED','FAILED','TIMEOUT') order by created_at desc limit 50)
  select count(*), count(*) filter (where status <> 'COMPLETED'),
         percentile_disc(0.95) within group (order by latency_ms) filter (where status = 'COMPLETED')
    into n, failed, p95 from recent;
  select coalesce(sum(cost_amount),0) into spend from public.ai_tasks where organization_id = _org and created_at >= date_trunc('day', now());
  select array_agg(coalesce(name, provider_type::text)) into down from public.providers where organisation_id = _org and health_status = 'DOWN' and status <> 'DISABLED';

  perform public._alert(_org, 'FAILURE_RATE', n >= 10 and failed::numeric / n > s.failure_rate_threshold, 'CRITICAL',
    format('%s of the last %s runs failed.', failed, n), jsonb_build_object('failed', failed, 'runs', n, 'threshold', s.failure_rate_threshold));
  perform public._alert(_org, 'LATENCY_P95', n >= 10 and coalesce(p95,0) > s.p95_latency_ms, 'WARNING',
    format('p95 latency is %sms (limit %sms).', p95, s.p95_latency_ms), jsonb_build_object('p95_ms', p95, 'threshold_ms', s.p95_latency_ms));
  perform public._alert(_org, 'PROVIDER_DOWN', down is not null, 'CRITICAL',
    format('Provider health check failed: %s.', array_to_string(down, ', ')), jsonb_build_object('providers', down));
  perform public._alert(_org, 'DAILY_SPEND', s.daily_spend_limit is not null and spend > s.daily_spend_limit, 'WARNING',
    format('Today''s spend $%s is over the $%s limit.', round(spend, 4), s.daily_spend_limit), jsonb_build_object('spend', spend, 'limit', s.daily_spend_limit));
end $$;

create or replace function public._alert(_org uuid, _rule text, _active boolean, _sev text, _msg text, _details jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(_active, false) then
    insert into public.runtime_alerts (organization_id, rule, severity, message, details)
      values (_org, _rule, _sev, _msg, _details)
      on conflict (organization_id, rule) where status <> 'RESOLVED'
      do update set last_seen = now(), message = excluded.message, details = excluded.details;
  else
    update public.runtime_alerts set status = 'RESOLVED', resolved_at = now()
      where organization_id = _org and rule = _rule and status <> 'RESOLVED';
  end if;
end $$;
revoke execute on function public._alert(uuid, text, boolean, text, text, jsonb) from public, anon, authenticated;
grant execute on function public._alert(uuid, text, boolean, text, text, jsonb) to service_role;
revoke execute on function public.evaluate_runtime_alerts(uuid) from public, anon, authenticated;
grant execute on function public.evaluate_runtime_alerts(uuid) to service_role;

-- Metering
insert into public.billing_meters (key, name, unit) values
  ('tool_calls', 'Tool calls', 'call'), ('tokens', 'Tokens', 'token'), ('cache_hits', 'Cache hits', 'hit')
on conflict (key) do nothing;

create or replace function public.record_usage(_org uuid, _meter text, _qty numeric, _idem text, _provider_cost_usd numeric default 0)
returns void language plpgsql security definer set search_path = public as $$
declare m uuid; o public.organisations; ps timestamptz := date_trunc('month', now()); inserted int; inc numeric; price numeric; q numeric;
begin
  select id into m from public.billing_meters where key = _meter;
  if m is null or coalesce(_qty,0) <= 0 then return; end if;
  insert into public.billing_meter_events (organization_id, meter_id, quantity, idempotency_key)
    values (_org, m, _qty, _idem) on conflict (idempotency_key) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then return; end if;
  select * into o from public.organisations where id = _org;
  select coalesce(included_quantity,0), coalesce(unit_price_cents,0) into inc, price from public.billing_price_rules where plan_code = upper(o.plan) and meter_id = m;
  insert into public.billing_usage_records (organization_id, meter_id, period_start, period_end, quantity, provider_cost_cents)
    values (_org, m, ps, ps + interval '1 month', _qty, round(coalesce(_provider_cost_usd,0) * 100))
    on conflict (organization_id, meter_id, period_start) do update
      set quantity = billing_usage_records.quantity + excluded.quantity,
          provider_cost_cents = billing_usage_records.provider_cost_cents + excluded.provider_cost_cents
    returning quantity into q;
  -- Internal tenants (and 0% fee orgs) never accrue platform charges; provider cost is still recorded.
  update public.billing_usage_records set platform_amount_cents =
    case when o.organization_type = 'INTERNAL' or o.billing_mode = 'INTERNAL' or o.platform_fee_rate = 0 then 0
         else round(greatest(q - coalesce(inc,0), 0) * coalesce(price,0)) end
    where organization_id = _org and meter_id = m and period_start = ps;
end $$;
revoke execute on function public.record_usage(uuid, text, numeric, text, numeric) from public, anon, authenticated;
grant execute on function public.record_usage(uuid, text, numeric, text, numeric) to service_role;
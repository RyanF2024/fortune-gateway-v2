ALTER TABLE public.billing_plans
  ADD COLUMN IF NOT EXISTS default_reasoning_effort text NOT NULL DEFAULT 'low',
  ADD COLUMN IF NOT EXISTS required_capabilities text[] NOT NULL DEFAULT '{text}';

UPDATE public.billing_plans SET default_reasoning_effort = v.e, required_capabilities = v.c
FROM (VALUES
  ('FREE','low','{text}'::text[]),
  ('BUILD','medium','{text}'::text[]),
  ('PRO','high','{text,reasoning}'::text[]),
  ('ASSURE','xhigh','{text,reasoning}'::text[]),
  ('ENTERPRISE','max','{text,reasoning}'::text[]),
  ('FOUNDER','max','{text,reasoning}'::text[])
) AS v(code,e,c) WHERE billing_plans.code = v.code;

CREATE OR REPLACE FUNCTION public.organisations_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r numeric; self_serve boolean := coalesce(current_setting('app.plan_change', true),'') = 'on';
begin
  if tg_op = 'INSERT' then
    if not public.has_role(auth.uid(),'admin') or auth.uid() is null then
      if auth.uid() is not null then
        new.organization_type := 'CUSTOMER'; new.billing_mode := 'FREE'; new.plan := 'FREE';
        new.status := 'ACTIVE';
        select platform_fee_rate into r from public.billing_plans where code = 'FREE';
        new.platform_fee_rate := coalesce(r, 0.20);
      end if;
    end if;
  else
    if auth.uid() is not null and not public.has_role(auth.uid(),'admin') and not self_serve then
      new.organization_type := old.organization_type; new.billing_mode := old.billing_mode;
      new.plan := old.plan; new.status := old.status; new.platform_fee_rate := old.platform_fee_rate;
      new.user_id := old.user_id;
    elsif new.plan is distinct from old.plan and new.organization_type = 'CUSTOMER' and upper(new.plan) <> 'ENTERPRISE'
          and new.platform_fee_rate is not distinct from old.platform_fee_rate then
      select platform_fee_rate into r from public.billing_plans where code = upper(new.plan);
      if r is not null then new.platform_fee_rate := r; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $function$;

-- Self-serve tier choice (record only, no payment). ORG_OWNER/ADMIN of a CUSTOMER org.
CREATE OR REPLACE FUNCTION public.choose_plan(_org uuid, _plan text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare o public.organisations; p text := upper(_plan);
begin
  if auth.uid() is null or not public.has_org_role(_org, 'ADMIN') then raise exception 'Only organisation admins can change the plan'; end if;
  select * into o from public.organisations where id = _org;
  if o.organization_type <> 'CUSTOMER' then raise exception 'Internal organisations cannot change plan'; end if;
  if p not in ('FREE','BUILD','PRO','ASSURE') then raise exception 'Plan % is not self-serve', p; end if;
  if upper(o.plan) = p then return; end if;
  perform set_config('app.plan_change','on', true);
  update public.organisations set plan = p,
    billing_mode = (case when p = 'FREE' then 'FREE' else 'SUBSCRIPTION' end)::public.billing_mode
  where id = _org;
  perform set_config('app.plan_change','off', true);
  update public.billing_subscriptions set plan_code = p, updated_at = now()
    where organization_id = _org and status in ('ACTIVE','TRIALING');
  if not found then
    insert into public.billing_subscriptions (organization_id, plan_code, status, current_period_start)
    values (_org, p, 'ACTIVE', date_trunc('month', now()));
  end if;
  perform public.write_audit(_org, 'billing.plan_chosen', 'organization', _org,
    jsonb_build_object('plan', o.plan), jsonb_build_object('plan', p), '{}'::jsonb);
end $function$;

REVOKE ALL ON FUNCTION public.choose_plan(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.choose_plan(uuid, text) TO authenticated;
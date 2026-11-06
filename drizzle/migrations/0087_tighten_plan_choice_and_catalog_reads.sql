CREATE OR REPLACE FUNCTION public.choose_plan(_org uuid, _plan text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare o public.organisations; p text := upper(_plan);
begin
  if auth.uid() is null or not public.has_org_role(_org, 'ADMIN') then raise exception 'Only organisation admins can change the plan'; end if;
  select * into o from public.organisations where id = _org;
  if o.organization_type <> 'CUSTOMER' then raise exception 'Internal organisations cannot change plan'; end if;
  if p not in ('FREE','BUILD','PRO','ASSURE') then raise exception 'Plan % is not self-serve', p; end if;
  -- Paid tiers require verified payment or a platform admin; self-serve may only move to FREE.
  if p <> 'FREE' and not public.has_role(auth.uid(), 'admin') then
    raise exception 'Paid plans are activated after payment is confirmed by the platform team';
  end if;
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

DROP POLICY IF EXISTS "Price rules" ON public.billing_price_rules;
CREATE POLICY "Price rules" ON public.billing_price_rules FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.organisations o WHERE upper(o.plan) = billing_price_rules.plan_code AND public.is_org_member(o.id)));

DROP POLICY IF EXISTS "Plan features" ON public.billing_plan_features;
CREATE POLICY "Plan features" ON public.billing_plan_features FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.organisations o WHERE upper(o.plan) = billing_plan_features.plan_code AND public.is_org_member(o.id)));
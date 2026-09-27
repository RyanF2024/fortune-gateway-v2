-- Plan-based platform fee rates
ALTER TABLE public.billing_plans ADD COLUMN IF NOT EXISTS platform_fee_rate numeric NOT NULL DEFAULT 0;
UPDATE public.billing_plans SET platform_fee_rate = CASE code WHEN 'FREE' THEN 0.20 WHEN 'BUILD' THEN 0.15 WHEN 'PRO' THEN 0.10 WHEN 'ASSURE' THEN 0.075 WHEN 'ENTERPRISE' THEN 0.075 ELSE 0 END;
UPDATE public.organisations o SET platform_fee_rate = p.platform_fee_rate
  FROM public.billing_plans p WHERE o.organization_type = 'CUSTOMER' AND upper(o.plan) = p.code AND o.plan <> 'ENTERPRISE';

CREATE OR REPLACE FUNCTION public.organisations_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r numeric;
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
    if auth.uid() is not null and not public.has_role(auth.uid(),'admin') then
      new.organization_type := old.organization_type; new.billing_mode := old.billing_mode;
      new.plan := old.plan; new.status := old.status; new.platform_fee_rate := old.platform_fee_rate;
      new.user_id := old.user_id;
    elsif new.plan is distinct from old.plan and new.organization_type = 'CUSTOMER' and upper(new.plan) <> 'ENTERPRISE'
          and new.platform_fee_rate is not distinct from old.platform_fee_rate then
      -- plan change resyncs the fee; Enterprise keeps its negotiated rate
      select platform_fee_rate into r from public.billing_plans where code = upper(new.plan);
      if r is not null then new.platform_fee_rate := r; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $function$;

-- Precise invoice amounts (USD) alongside existing cents columns
ALTER TABLE public.billing_invoices
  ADD COLUMN IF NOT EXISTS managed_ai_cost_usd numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS byok_ai_cost_usd numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS platform_fee_usd numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS subscription_usd numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fee_rate numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_usd numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS billing_invoices_one_draft ON public.billing_invoices (organization_id, period_start) WHERE status = 'DRAFT';

CREATE TABLE public.billing_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.billing_invoices(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('SUBSCRIPTION','MANAGED_AI','BYOK_AI','PLATFORM_FEE')),
  description text NOT NULL,
  quantity numeric NOT NULL DEFAULT 0,
  amount_usd numeric NOT NULL DEFAULT 0,
  charged boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (invoice_id, kind)
);
GRANT SELECT ON public.billing_invoice_lines TO authenticated;
GRANT ALL ON public.billing_invoice_lines TO service_role;
ALTER TABLE public.billing_invoice_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read invoice lines" ON public.billing_invoice_lines FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

-- Close past-month drafts: DRAFT -> OPEN with a number
CREATE OR REPLACE FUNCTION public.close_due_invoices(_org uuid DEFAULT NULL)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare n int;
begin
  update public.billing_invoices i set status = 'OPEN', closed_at = now(),
    number = coalesce(number, 'FG-' || to_char(period_start,'YYYYMM') || '-' || upper(substr(replace(id::text,'-',''),1,6)))
  where status = 'DRAFT' and period_end <= now() and (_org is null or organization_id = _org);
  get diagnostics n = row_count;
  return n;
end $function$;

-- Accrue one run's AI cost onto the org's current-month draft invoice
CREATE OR REPLACE FUNCTION public.accrue_invoice(_org uuid, _cost_usd numeric, _byok boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare o public.organisations; ps timestamptz := date_trunc('month', now()); inv uuid; sub_usd numeric; fee numeric;
begin
  select * into o from public.organisations where id = _org;
  if o.id is null or o.organization_type = 'INTERNAL' or o.billing_mode = 'INTERNAL' then return; end if;
  perform public.close_due_invoices(_org);
  select id into inv from public.billing_invoices where organization_id = _org and status = 'DRAFT' and period_start = ps;
  if inv is null then
    select coalesce(price_cents,0) / 100.0 into sub_usd from public.billing_plans where code = upper(o.plan);
    insert into public.billing_invoices (organization_id, status, currency, period_start, period_end, fee_rate, subscription_usd, total_usd, platform_amount_cents)
      values (_org, 'DRAFT', 'usd', ps, ps + interval '1 month', o.platform_fee_rate, coalesce(sub_usd,0), coalesce(sub_usd,0), round(coalesce(sub_usd,0)*100))
      on conflict (organization_id, period_start) where status = 'DRAFT' do nothing
      returning id into inv;
    if inv is null then
      select id into inv from public.billing_invoices where organization_id = _org and status = 'DRAFT' and period_start = ps;
    else
      insert into public.billing_invoice_lines (invoice_id, organization_id, kind, description, quantity, amount_usd)
        values (inv, _org, 'SUBSCRIPTION', upper(o.plan) || ' plan', 1, coalesce(sub_usd,0));
    end if;
  end if;
  if coalesce(_cost_usd,0) <= 0 then return; end if;
  fee := _cost_usd * o.platform_fee_rate;
  insert into public.billing_invoice_lines (invoice_id, organization_id, kind, description, quantity, amount_usd, charged)
    values (inv, _org, case when _byok then 'BYOK_AI' else 'MANAGED_AI' end,
            case when _byok then 'AI usage on your own provider keys (paid to provider, shown for reference)' else 'Built-in AI usage (provider cost)' end,
            1, _cost_usd, not _byok)
    on conflict (invoice_id, kind) do update set quantity = billing_invoice_lines.quantity + 1, amount_usd = billing_invoice_lines.amount_usd + excluded.amount_usd, updated_at = now();
  if fee > 0 then
    insert into public.billing_invoice_lines (invoice_id, organization_id, kind, description, quantity, amount_usd)
      values (inv, _org, 'PLATFORM_FEE', 'Platform fee (' || round(o.platform_fee_rate*100, 1) || '% of AI usage)', 1, fee)
      on conflict (invoice_id, kind) do update set quantity = billing_invoice_lines.quantity + 1, amount_usd = billing_invoice_lines.amount_usd + excluded.amount_usd, updated_at = now();
  end if;
  update public.billing_invoices set
    managed_ai_cost_usd = managed_ai_cost_usd + case when _byok then 0 else _cost_usd end,
    byok_ai_cost_usd = byok_ai_cost_usd + case when _byok then _cost_usd else 0 end,
    platform_fee_usd = platform_fee_usd + fee,
    fee_rate = o.platform_fee_rate,
    total_usd = subscription_usd + managed_ai_cost_usd + (case when _byok then 0 else _cost_usd end) + platform_fee_usd + fee,
    provider_amount_cents = round((managed_ai_cost_usd + case when _byok then 0 else _cost_usd end) * 100),
    platform_amount_cents = round((subscription_usd + platform_fee_usd + fee) * 100)
  where id = inv;
end $function$;

REVOKE ALL ON FUNCTION public.accrue_invoice(uuid, numeric, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.close_due_invoices(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accrue_invoice(uuid, numeric, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_due_invoices(uuid) TO service_role;
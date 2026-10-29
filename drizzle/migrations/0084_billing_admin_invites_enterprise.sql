
-- Invoice payment tracking (admin-recorded until a payment provider is connected)
alter table public.billing_invoices
  add column if not exists due_at timestamptz,
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by uuid,
  add column if not exists payment_reference text,
  add column if not exists invoice_kind text not null default 'MONTHLY';

-- Enterprise agreements
create table public.enterprise_agreements (
  organization_id uuid primary key references public.organisations(id) on delete cascade,
  annual_contract_usd numeric not null check (annual_contract_usd >= 0),
  platform_fee_rate numeric not null default 0.05 check (platform_fee_rate >= 0 and platform_fee_rate <= 1),
  payment_terms_days integer not null default 30 check (payment_terms_days between 0 and 120),
  term_start date not null,
  term_end date not null,
  slo_availability_pct numeric not null default 99.5 check (slo_availability_pct > 0 and slo_availability_pct <= 100),
  slo_p95_latency_ms integer not null default 10000 check (slo_p95_latency_ms > 0),
  slo_max_error_rate_pct numeric not null default 2 check (slo_max_error_rate_pct >= 0 and slo_max_error_rate_pct <= 100),
  dedicated_rate_limit_per_minute integer not null default 600 check (dedicated_rate_limit_per_minute between 1 and 100000),
  data_region text not null default 'eu-west',
  notes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (term_end > term_start)
);
grant select on public.enterprise_agreements to authenticated;
grant all on public.enterprise_agreements to service_role;
alter table public.enterprise_agreements enable row level security;
create policy "members and admins read agreement" on public.enterprise_agreements for select to authenticated
  using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));

insert into public.billing_plans (code, name, price_cents, interval, is_public, sort, platform_fee_rate)
values ('ENTERPRISE','Enterprise',0,'year',false,90,0.05)
on conflict (code) do nothing;

-- Invitations
create table public.tenant_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  organization_id uuid references public.organisations(id) on delete cascade,
  new_org_name text,
  role public.member_role not null default 'ORG_OWNER',
  invited_by uuid not null default auth.uid(),
  status text not null default 'PENDING' check (status in ('PENDING','ACCEPTED','REVOKED')),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_by uuid,
  accepted_at timestamptz,
  accepted_org uuid,
  note text,
  created_at timestamptz not null default now(),
  check (organization_id is not null or new_org_name is not null),
  check (role <> 'PLATFORM_OWNER')
);
grant select on public.tenant_invitations to authenticated;
grant all on public.tenant_invitations to service_role;
alter table public.tenant_invitations enable row level security;
create policy "admins or invitee read invitations" on public.tenant_invitations for select to authenticated
  using (public.has_role(auth.uid(),'admin') or lower(email) = lower(coalesce(auth.jwt()->>'email','')));

create or replace function public.admin_create_invitation(_email text, _org uuid, _new_org_name text, _role public.member_role, _note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare iid uuid;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  if _email is null or position('@' in _email) = 0 or length(_email) > 255 then raise exception 'Enter a valid email'; end if;
  if _org is null and coalesce(trim(_new_org_name),'') = '' then raise exception 'Choose a workspace or name a new one'; end if;
  if _role = 'PLATFORM_OWNER' then raise exception 'Platform owner cannot be invited'; end if;
  update public.tenant_invitations set status = 'REVOKED' where lower(email) = lower(trim(_email)) and status = 'PENDING';
  insert into public.tenant_invitations (email, organization_id, new_org_name, role, note)
    values (lower(trim(_email)), _org, nullif(trim(_new_org_name),''), coalesce(_role,'ORG_OWNER'), _note) returning id into iid;
  if _org is not null then
    perform public.write_audit(_org, 'tenant.invited', 'invitation', iid, null, jsonb_build_object('email', lower(trim(_email)), 'role', _role), '{}'::jsonb);
  end if;
  return iid;
end $$;

create or replace function public.admin_revoke_invitation(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  update public.tenant_invitations set status = 'REVOKED' where id = _id and status = 'PENDING';
end $$;

create or replace function public.accept_invitation(_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.tenant_invitations; org uuid; em text := lower(coalesce(auth.jwt()->>'email',''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into inv from public.tenant_invitations where id = _id for update;
  if inv.id is null or inv.status <> 'PENDING' then raise exception 'This invitation is no longer valid'; end if;
  if inv.expires_at < now() then raise exception 'This invitation has expired'; end if;
  if lower(inv.email) <> em then raise exception 'This invitation was sent to a different email'; end if;
  if inv.organization_id is null then
    insert into public.organisations (name, user_id, slug)
      values (inv.new_org_name, auth.uid(), lower(regexp_replace(inv.new_org_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(inv.id::text,1,6))
      returning id into org;
    if inv.role <> 'ORG_OWNER' then
      update public.organization_members set role = inv.role where organization_id = org and user_id = auth.uid();
    end if;
  else
    org := inv.organization_id;
    insert into public.organization_members (organization_id, user_id, role) values (org, auth.uid(), inv.role)
      on conflict do nothing;
  end if;
  update public.tenant_invitations set status = 'ACCEPTED', accepted_by = auth.uid(), accepted_at = now(), accepted_org = org where id = _id;
  perform public.write_audit(org, 'tenant.invitation_accepted', 'invitation', _id, null, jsonb_build_object('role', inv.role), '{}'::jsonb);
  return org;
end $$;

-- Design partner walkthrough progress (admin only)
create or replace function public.admin_partner_progress()
returns table(invitation_id uuid, email text, status text, organization_id uuid, organization_name text, expires_at timestamptz,
  agent_versions bigint, assure_approved bigint, accept_approved bigint, runs bigint, completed_runs bigint, cost_usd numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  return query select i.id, i.email, i.status, coalesce(i.accepted_org, i.organization_id), o.name, i.expires_at,
    (select count(*) from public.agent_versions v where v.organization_id = o.id),
    (select count(*) from public.assure_decisions d where d.organization_id = o.id and d.verdict = 'APPROVE'),
    (select count(*) from public.accept_requests r where r.organization_id = o.id and r.status = 'APPROVED'),
    (select count(*) from public.ai_tasks t where t.organization_id = o.id),
    (select count(*) from public.ai_tasks t where t.organization_id = o.id and t.status = 'COMPLETED'),
    (select coalesce(sum(t.cost_amount),0) from public.ai_tasks t where t.organization_id = o.id)
  from public.tenant_invitations i
  left join public.organisations o on o.id = coalesce(i.accepted_org, i.organization_id)
  order by i.created_at desc;
end $$;

-- Billing admin overview
create or replace function public.admin_billing_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'organisations', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'type', o.organization_type, 'plan', o.plan, 'billing_mode', o.billing_mode,
        'fee_rate', o.platform_fee_rate, 'org_status', o.status,
        'subscription_status', s.status, 'period_end', s.current_period_end,
        'last_paid_at', (select max(paid_at) from public.billing_invoices b where b.organization_id = o.id),
        'outstanding_usd', (select coalesce(sum(total_usd),0) from public.billing_invoices b where b.organization_id = o.id and b.status = 'OPEN'),
        'overdue_usd', (select coalesce(sum(total_usd),0) from public.billing_invoices b where b.organization_id = o.id and b.status = 'OPEN' and b.due_at < now()),
        'has_agreement', exists(select 1 from public.enterprise_agreements e where e.organization_id = o.id)
      ) order by o.name) from public.organisations o
      left join lateral (select * from public.billing_subscriptions bs where bs.organization_id = o.id order by bs.created_at desc limit 1) s on true), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'organization_id', b.organization_id, 'organization_name', o.name, 'kind', b.invoice_kind,
        'status', b.status, 'overdue', (b.status = 'OPEN' and b.due_at < now()),
        'total_usd', b.total_usd, 'period_start', b.period_start, 'period_end', b.period_end,
        'due_at', b.due_at, 'paid_at', b.paid_at, 'payment_reference', b.payment_reference, 'created_at', b.created_at
      ) order by b.created_at desc) from public.billing_invoices b join public.organisations o on o.id = b.organization_id), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_set_invoice_status(_id uuid, _status public.invoice_status, _reference text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.billing_invoices; terms int;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  select * into b from public.billing_invoices where id = _id for update;
  if b.id is null then raise exception 'Invoice not found'; end if;
  if _status = 'DRAFT' then raise exception 'Invoices cannot be moved back to draft'; end if;
  if b.status in ('PAID','VOID') then raise exception 'Invoice is already %', b.status; end if;
  if _status = 'PAID' and coalesce(trim(_reference),'') = '' then raise exception 'Enter a payment reference'; end if;
  select coalesce((select payment_terms_days from public.enterprise_agreements where organization_id = b.organization_id), 30) into terms;
  update public.billing_invoices set
    status = _status,
    closed_at = coalesce(closed_at, now()),
    due_at = case when _status = 'OPEN' then coalesce(due_at, now() + make_interval(days => terms)) else due_at end,
    paid_at = case when _status = 'PAID' then now() else paid_at end,
    paid_by = case when _status = 'PAID' then auth.uid() else paid_by end,
    payment_reference = case when _status = 'PAID' then trim(_reference) else payment_reference end
  where id = _id;
  update public.billing_subscriptions set status = 'ACTIVE', updated_at = now()
    where organization_id = b.organization_id and status = 'PAST_DUE' and _status = 'PAID'
      and not exists (select 1 from public.billing_invoices x where x.organization_id = b.organization_id and x.status = 'OPEN' and x.due_at < now() and x.id <> _id);
  perform public.write_audit(b.organization_id, 'billing.invoice_status', 'invoice', _id,
    jsonb_build_object('status', b.status), jsonb_build_object('status', _status, 'reference', _reference), '{}'::jsonb);
end $$;

-- Enterprise agreement management
create or replace function public.admin_upsert_enterprise_agreement(_org uuid, _annual numeric, _fee numeric, _terms int,
  _start date, _end date, _availability numeric, _p95 int, _error_rate numeric, _rate_limit int, _region text, _notes text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.organisations;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  select * into o from public.organisations where id = _org;
  if o.id is null or o.organization_type <> 'CUSTOMER' then raise exception 'Enterprise applies to customer workspaces only'; end if;
  insert into public.enterprise_agreements (organization_id, annual_contract_usd, platform_fee_rate, payment_terms_days, term_start, term_end,
    slo_availability_pct, slo_p95_latency_ms, slo_max_error_rate_pct, dedicated_rate_limit_per_minute, data_region, notes, created_by)
  values (_org, _annual, _fee, _terms, _start, _end, _availability, _p95, _error_rate, _rate_limit, _region, _notes, auth.uid())
  on conflict (organization_id) do update set annual_contract_usd = excluded.annual_contract_usd, platform_fee_rate = excluded.platform_fee_rate,
    payment_terms_days = excluded.payment_terms_days, term_start = excluded.term_start, term_end = excluded.term_end,
    slo_availability_pct = excluded.slo_availability_pct, slo_p95_latency_ms = excluded.slo_p95_latency_ms,
    slo_max_error_rate_pct = excluded.slo_max_error_rate_pct, dedicated_rate_limit_per_minute = excluded.dedicated_rate_limit_per_minute,
    data_region = excluded.data_region, notes = excluded.notes, updated_at = now();
  update public.organisations set plan = 'ENTERPRISE', billing_mode = 'ENTERPRISE', platform_fee_rate = _fee, region = _region where id = _org;
  update public.billing_subscriptions set plan_code = 'ENTERPRISE', status = 'ACTIVE', current_period_start = _start, current_period_end = _end, updated_at = now()
    where organization_id = _org and status in ('ACTIVE','TRIALING','PAST_DUE');
  if not found then
    insert into public.billing_subscriptions (organization_id, plan_code, status, current_period_start, current_period_end)
      values (_org, 'ENTERPRISE', 'ACTIVE', _start, _end);
  end if;
  -- Dedicated boundary: every live key in this workspace uses the agreed rate limit
  update public.api_keys set rate_limit_per_minute = _rate_limit where organization_id = _org;
  perform public.write_audit(_org, 'billing.enterprise_agreement', 'organization', _org, jsonb_build_object('plan', o.plan),
    jsonb_build_object('plan','ENTERPRISE','annual_usd',_annual,'fee',_fee,'term_end',_end), '{}'::jsonb);
end $$;

create or replace function public.admin_issue_annual_invoice(_org uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare e public.enterprise_agreements; inv uuid;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  select * into e from public.enterprise_agreements where organization_id = _org;
  if e.organization_id is null then raise exception 'No enterprise agreement for this workspace'; end if;
  if exists (select 1 from public.billing_invoices where organization_id = _org and invoice_kind = 'ANNUAL' and period_start = e.term_start::timestamptz and status <> 'VOID') then
    raise exception 'An annual invoice already exists for this term';
  end if;
  insert into public.billing_invoices (organization_id, status, currency, period_start, period_end, fee_rate, subscription_usd, total_usd,
      platform_amount_cents, invoice_kind, closed_at, due_at)
    values (_org, 'OPEN', 'usd', e.term_start, e.term_end, e.platform_fee_rate, e.annual_contract_usd, e.annual_contract_usd,
      round(e.annual_contract_usd*100), 'ANNUAL', now(), now() + make_interval(days => e.payment_terms_days))
    returning id into inv;
  insert into public.billing_invoice_lines (invoice_id, organization_id, kind, description, quantity, amount_usd)
    values (inv, _org, 'SUBSCRIPTION', 'Enterprise annual agreement ' || e.term_start || ' – ' || e.term_end, 1, e.annual_contract_usd);
  perform public.write_audit(_org, 'billing.annual_invoice', 'invoice', inv, null, jsonb_build_object('total_usd', e.annual_contract_usd), '{}'::jsonb);
  return inv;
end $$;

revoke execute on function public.admin_create_invitation(text,uuid,text,public.member_role,text), public.admin_revoke_invitation(uuid),
  public.admin_partner_progress(), public.admin_billing_overview(), public.admin_set_invoice_status(uuid,public.invoice_status,text),
  public.admin_upsert_enterprise_agreement(uuid,numeric,numeric,int,date,date,numeric,int,numeric,int,text,text),
  public.admin_issue_annual_invoice(uuid), public.accept_invitation(uuid) from public, anon;
grant execute on function public.admin_create_invitation(text,uuid,text,public.member_role,text), public.admin_revoke_invitation(uuid),
  public.admin_partner_progress(), public.admin_billing_overview(), public.admin_set_invoice_status(uuid,public.invoice_status,text),
  public.admin_upsert_enterprise_agreement(uuid,numeric,numeric,int,date,date,numeric,int,numeric,int,text,text),
  public.admin_issue_annual_invoice(uuid), public.accept_invitation(uuid) to authenticated;

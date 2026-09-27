
create type public.subscription_status as enum ('TRIALING','ACTIVE','PAST_DUE','CANCELED','INCOMPLETE');
create type public.invoice_status as enum ('DRAFT','OPEN','PAID','VOID','UNCOLLECTIBLE');
create type public.credit_entry_type as enum ('GRANT','PURCHASE','USAGE','ADJUSTMENT','EXPIRY');

create table public.billing_plans (
  code text primary key,
  name text not null,
  price_cents integer,
  interval text not null default 'month',
  is_public boolean not null default true,
  sort integer not null default 0,
  stripe_price_id text,
  created_at timestamptz not null default now()
);
create table public.billing_plan_features (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null references public.billing_plans(code) on delete cascade,
  feature_key text not null,
  label text not null,
  limit_value numeric,
  unique (plan_code, feature_key)
);
create table public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  plan_code text not null references public.billing_plans(code),
  status public.subscription_status not null default 'ACTIVE',
  provider_billing public.connection_mode not null default 'BYOK',
  stripe_customer_id text,
  stripe_subscription_id text unique,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.billing_subscriptions(organization_id);
create table public.billing_meters (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  unit text not null,
  aggregation text not null default 'sum' check (aggregation in ('sum','max','count')),
  created_at timestamptz not null default now()
);
create table public.billing_meter_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  meter_id uuid not null references public.billing_meters(id),
  quantity numeric not null,
  occurred_at timestamptz not null default now(),
  idempotency_key text unique,
  metadata jsonb not null default '{}'
);
create index on public.billing_meter_events(organization_id, occurred_at desc);
create table public.billing_usage_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  subscription_id uuid references public.billing_subscriptions(id) on delete set null,
  meter_id uuid not null references public.billing_meters(id),
  period_start timestamptz not null,
  period_end timestamptz not null,
  quantity numeric not null default 0,
  platform_amount_cents integer not null default 0,
  provider_cost_cents integer not null default 0,
  created_at timestamptz not null default now(),
  unique (organization_id, meter_id, period_start)
);
create table public.billing_price_rules (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null references public.billing_plans(code) on delete cascade,
  meter_id uuid not null references public.billing_meters(id),
  included_quantity numeric not null default 0,
  unit_price_cents numeric not null default 0,
  unique (plan_code, meter_id)
);
create table public.billing_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  subscription_id uuid references public.billing_subscriptions(id) on delete set null,
  number text,
  status public.invoice_status not null default 'DRAFT',
  platform_amount_cents integer not null default 0,
  provider_amount_cents integer not null default 0,
  currency text not null default 'usd',
  stripe_invoice_id text unique,
  hosted_url text,
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz not null default now()
);
create index on public.billing_invoices(organization_id, created_at desc);
create table public.billing_credits (
  organization_id uuid primary key references public.organisations(id) on delete cascade,
  enabled boolean not null default false,
  balance_cents integer not null default 0,
  updated_at timestamptz not null default now()
);
create table public.billing_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  entry_type public.credit_entry_type not null,
  amount_cents integer not null,
  balance_after_cents integer not null,
  reference text,
  created_at timestamptz not null default now()
);
create index on public.billing_credit_ledger(organization_id, created_at desc);

-- Catalogue: readable by everyone. Org billing: readable by members. Writes: service role only (future Stripe webhooks).
grant select on public.billing_plans, public.billing_plan_features, public.billing_meters, public.billing_price_rules to anon, authenticated;
grant select on public.billing_subscriptions, public.billing_meter_events, public.billing_usage_records,
  public.billing_invoices, public.billing_credits, public.billing_credit_ledger to authenticated;
grant all on public.billing_plans, public.billing_plan_features, public.billing_subscriptions, public.billing_meters,
  public.billing_meter_events, public.billing_usage_records, public.billing_price_rules, public.billing_invoices,
  public.billing_credits, public.billing_credit_ledger to service_role;

alter table public.billing_plans enable row level security;
alter table public.billing_plan_features enable row level security;
alter table public.billing_meters enable row level security;
alter table public.billing_price_rules enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_meter_events enable row level security;
alter table public.billing_usage_records enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.billing_credits enable row level security;
alter table public.billing_credit_ledger enable row level security;

create policy "Public plans" on public.billing_plans for select to anon, authenticated using (is_public or public.has_role(auth.uid(),'admin'));
create policy "Plan features" on public.billing_plan_features for select to anon, authenticated using (true);
create policy "Meters" on public.billing_meters for select to anon, authenticated using (true);
create policy "Price rules" on public.billing_price_rules for select to anon, authenticated using (true);
create policy "Members read subscriptions" on public.billing_subscriptions for select to authenticated using (public.is_org_member(organization_id));
create policy "Members read meter events" on public.billing_meter_events for select to authenticated using (public.is_org_member(organization_id));
create policy "Members read usage" on public.billing_usage_records for select to authenticated using (public.is_org_member(organization_id));
create policy "Members read invoices" on public.billing_invoices for select to authenticated using (public.is_org_member(organization_id));
create policy "Members read credits" on public.billing_credits for select to authenticated using (public.is_org_member(organization_id));
create policy "Members read credit ledger" on public.billing_credit_ledger for select to authenticated using (public.is_org_member(organization_id));


create type public.app_environment as enum ('DEVELOPMENT','STAGING','PRODUCTION');
create type public.app_status as enum ('ACTIVE','PAUSED','ARCHIVED');
create type public.agent_status as enum ('DRAFT','ACTIVE','PAUSED','ARCHIVED');
create type public.autonomy_level as enum ('B0','L1','L2','L3','L4','L5');
create type public.provider_type as enum ('OPENAI','ANTHROPIC','GOOGLE','QWEN','MISTRAL','CUSTOM');
create type public.connection_mode as enum ('BYOK','GATEWAY_MANAGED');
create type public.provider_status as enum ('NOT_CONFIGURED','CONFIGURED','DISABLED');
create type public.model_status as enum ('ACTIVE','DEPRECATED','DISABLED');

-- generic audit trigger for registry tables
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb; o jsonb; org uuid;
begin
  r := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  org := coalesce(r->>'organization_id', r->>'organisation_id', o->>'organization_id', o->>'organisation_id')::uuid;
  if tg_op = 'UPDATE' and r - 'updated_at' = o - 'updated_at' then return new; end if;
  perform public.write_audit(org, tg_argv[0] || case tg_op when 'INSERT' then '.created' when 'UPDATE' then '.updated' else '.deleted' end,
    tg_argv[0], coalesce(r->>'id', o->>'id', r->>'agent_id', o->>'agent_id')::uuid, o, r);
  return coalesce(new, old);
end $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- applications
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  status public.app_status not null default 'ACTIVE',
  environment public.app_environment not null default 'DEVELOPMENT',
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, slug)
);
grant select, insert, update on public.applications to authenticated;
grant all on public.applications to service_role;
alter table public.applications enable row level security;
create policy "Apps read by members" on public.applications for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Apps insert by developers" on public.applications for insert to authenticated with check (public.has_org_role(organization_id,'DEVELOPER') and created_by = auth.uid());
create policy "Apps update by developers" on public.applications for update to authenticated using (public.has_org_role(organization_id,'DEVELOPER')) with check (public.has_org_role(organization_id,'DEVELOPER'));

-- agents
create table public.agents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  purpose text not null default '',
  status public.agent_status not null default 'DRAFT',
  operational_autonomy_level public.autonomy_level not null default 'L1',
  improvement_autonomy_level public.autonomy_level not null default 'L1',
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, slug)
);
grant select, insert, update on public.agents to authenticated;
grant all on public.agents to service_role;
alter table public.agents enable row level security;
create policy "Agents read by members" on public.agents for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Agents insert by developers" on public.agents for insert to authenticated with check (
  public.has_org_role(organization_id,'DEVELOPER') and created_by = auth.uid()
  and exists (select 1 from public.applications a where a.id = application_id and a.organization_id = agents.organization_id));
create policy "Agents update by developers" on public.agents for update to authenticated using (public.has_org_role(organization_id,'DEVELOPER')) with check (
  public.has_org_role(organization_id,'DEVELOPER')
  and exists (select 1 from public.applications a where a.id = application_id and a.organization_id = agents.organization_id));

create table public.agent_contracts (
  agent_id uuid primary key references public.agents(id) on delete cascade,
  organization_id uuid not null references public.organisations(id) on delete cascade,
  allowed_tools text[] not null default '{}',
  forbidden_tools text[] not null default '{}',
  allowed_data_domains text[] not null default '{}',
  forbidden_data_domains text[] not null default '{}',
  human_approval_requirements text[] not null default '{}',
  irreversible_actions text[] not null default '{}',
  assurance_profile text not null default 'standard',
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.agent_contracts to authenticated;
grant all on public.agent_contracts to service_role;
alter table public.agent_contracts enable row level security;
create policy "Contracts read by members" on public.agent_contracts for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Contracts insert by developers" on public.agent_contracts for insert to authenticated with check (
  public.has_org_role(organization_id,'DEVELOPER')
  and exists (select 1 from public.agents g where g.id = agent_id and g.organization_id = agent_contracts.organization_id));
create policy "Contracts update by developers" on public.agent_contracts for update to authenticated using (public.has_org_role(organization_id,'DEVELOPER')) with check (
  public.has_org_role(organization_id,'DEVELOPER')
  and exists (select 1 from public.agents g where g.id = agent_id and g.organization_id = agent_contracts.organization_id));

-- providers upgrade
alter table public.providers
  add column name text,
  add column slug text,
  add column provider_type public.provider_type not null default 'CUSTOM',
  add column status public.provider_status not null default 'NOT_CONFIGURED',
  add column connection_mode public.connection_mode not null default 'BYOK',
  add column updated_at timestamptz not null default now();
alter table public.providers alter column key_ref set default '';
update public.providers set
  name = coalesce(name, provider),
  provider_type = case upper(provider) when 'OPENAI' then 'OPENAI' when 'ANTHROPIC' then 'ANTHROPIC' when 'GOOGLE' then 'GOOGLE'
    when 'QWEN' then 'QWEN' when 'MISTRAL' then 'MISTRAL' else 'CUSTOM' end::public.provider_type;
comment on column public.providers.provider is 'DEPRECATED: replaced by provider_type + name';

create table public.provider_credentials (
  provider_id uuid primary key references public.providers(id) on delete cascade,
  secret text not null,
  last4 text not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
grant all on public.provider_credentials to service_role;
alter table public.provider_credentials enable row level security;
-- no client grants / policies: secrets never readable through the Data API

create or replace function public.set_provider_credential(_provider uuid, _secret text)
returns text language plpgsql security definer set search_path = public as $$
declare p public.providers; l4 text;
begin
  select * into p from public.providers where id = _provider;
  if p.id is null then raise exception 'Provider not found'; end if;
  if not public.has_org_role(p.organisation_id,'ADMIN') then raise exception 'You need admin rights to set credentials'; end if;
  if length(coalesce(_secret,'')) < 8 then raise exception 'That key looks too short'; end if;
  l4 := right(_secret, 4);
  insert into public.provider_credentials (provider_id, secret, last4, updated_by) values (_provider, _secret, l4, auth.uid())
    on conflict (provider_id) do update set secret = excluded.secret, last4 = excluded.last4, updated_by = excluded.updated_by, updated_at = now();
  update public.providers set status = 'CONFIGURED', connection_mode = 'BYOK', key_ref = '••••' || l4 where id = _provider;
  perform public.write_audit(p.organisation_id, 'provider.credential_set', 'provider', _provider, null, jsonb_build_object('last4', l4));
  return l4;
end $$;
revoke execute on function public.set_provider_credential(uuid,text) from public, anon;
grant execute on function public.set_provider_credential(uuid,text) to authenticated;

-- models
create table public.models (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  provider_id uuid not null references public.providers(id) on delete cascade,
  name text not null,
  model_identifier text not null,
  status public.model_status not null default 'ACTIVE',
  capabilities text[] not null default '{}',
  context_window integer not null default 128000 check (context_window > 0),
  input_cost_per_unit numeric not null default 0 check (input_cost_per_unit >= 0),
  output_cost_per_unit numeric not null default 0 check (output_cost_per_unit >= 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, model_identifier)
);
comment on column public.models.input_cost_per_unit is 'USD per 1M input tokens';
comment on column public.models.output_cost_per_unit is 'USD per 1M output tokens';
grant select, insert, update on public.models to authenticated;
grant all on public.models to service_role;
alter table public.models enable row level security;
create policy "Models read by members" on public.models for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Models insert by developers" on public.models for insert to authenticated with check (
  public.has_org_role(organization_id,'DEVELOPER')
  and exists (select 1 from public.providers p where p.id = provider_id and p.organisation_id = models.organization_id));
create policy "Models update by developers" on public.models for update to authenticated using (public.has_org_role(organization_id,'DEVELOPER')) with check (
  public.has_org_role(organization_id,'DEVELOPER')
  and exists (select 1 from public.providers p where p.id = provider_id and p.organisation_id = models.organization_id));

-- membership-based access for existing tables
drop policy "Own providers" on public.providers;
create policy "Providers read by members" on public.providers for select to authenticated using (public.is_org_member(organisation_id) or public.has_role(auth.uid(),'admin'));
create policy "Providers insert by developers" on public.providers for insert to authenticated with check (public.has_org_role(organisation_id,'DEVELOPER') and user_id = auth.uid());
create policy "Providers update by developers" on public.providers for update to authenticated using (public.has_org_role(organisation_id,'DEVELOPER')) with check (public.has_org_role(organisation_id,'DEVELOPER'));

drop policy "Own gateways" on public.gateways;
create policy "Gateways read by members" on public.gateways for select to authenticated using (public.is_org_member(organisation_id) or public.has_role(auth.uid(),'admin'));
create policy "Gateways insert by developers" on public.gateways for insert to authenticated with check (
  public.has_org_role(organisation_id,'DEVELOPER') and user_id = auth.uid()
  and (provider_id is null or exists (select 1 from public.providers p where p.id = provider_id and p.organisation_id = gateways.organisation_id)));
create policy "Gateways update by developers" on public.gateways for update to authenticated using (public.has_org_role(organisation_id,'DEVELOPER')) with check (
  public.has_org_role(organisation_id,'DEVELOPER')
  and (provider_id is null or exists (select 1 from public.providers p where p.id = provider_id and p.organisation_id = gateways.organisation_id)));

drop policy "Own deployments" on public.deployments;
create policy "Deployments read by members" on public.deployments for select to authenticated using (public.is_org_member(organisation_id) or public.has_role(auth.uid(),'admin'));
create policy "Deployments insert by operators" on public.deployments for insert to authenticated with check (
  public.has_org_role(organisation_id,'OPERATOR') and user_id = auth.uid()
  and exists (select 1 from public.gateways g where g.id = gateway_id and g.organisation_id = deployments.organisation_id)
  and exists (select 1 from public.providers p where p.id = provider_id and p.organisation_id = deployments.organisation_id));
create policy "Deployments update by operators" on public.deployments for update to authenticated using (public.has_org_role(organisation_id,'OPERATOR')) with check (
  public.has_org_role(organisation_id,'OPERATOR')
  and exists (select 1 from public.gateways g where g.id = gateway_id and g.organisation_id = deployments.organisation_id)
  and exists (select 1 from public.providers p where p.id = provider_id and p.organisation_id = deployments.organisation_id));

drop policy "Own events read" on public.deployment_events;
drop policy "Own events insert" on public.deployment_events;
create policy "Events read by members" on public.deployment_events for select to authenticated using (
  exists (select 1 from public.deployments d where d.id = deployment_id and (public.is_org_member(d.organisation_id) or public.has_role(auth.uid(),'admin'))));
create policy "Events insert by operators" on public.deployment_events for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.deployments d where d.id = deployment_id and public.has_org_role(d.organisation_id,'OPERATOR')));

create or replace function public.rerun_deployment(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.deployments; n integer;
begin
  select * into d from public.deployments where id = _id;
  if d.id is null or not public.has_org_role(d.organisation_id,'OPERATOR') then raise exception 'not found'; end if;
  update public.deployments set status = 'queued', run_count = run_count + 1, last_run_at = now(), updated_at = now()
   where id = _id returning run_count into n;
  insert into public.deployment_events (user_id, deployment_id, level, message) values (auth.uid(), _id, 'info', 'Rerun requested — run #' || n || ' queued');
end $$;

-- triggers
create trigger applications_touch before update on public.applications for each row execute function public.touch_updated_at();
create trigger agents_touch before update on public.agents for each row execute function public.touch_updated_at();
create trigger contracts_touch before update on public.agent_contracts for each row execute function public.touch_updated_at();
create trigger providers_touch before update on public.providers for each row execute function public.touch_updated_at();
create trigger models_touch before update on public.models for each row execute function public.touch_updated_at();
create trigger applications_audit after insert or update on public.applications for each row execute function public.audit_row('application');
create trigger agents_audit after insert or update on public.agents for each row execute function public.audit_row('agent');
create trigger contracts_audit after insert or update on public.agent_contracts for each row execute function public.audit_row('agent_contract');
create trigger providers_audit after insert or update on public.providers for each row execute function public.audit_row('provider');
create trigger models_audit after insert or update on public.models for each row execute function public.audit_row('model');
create trigger gateways_audit after insert or update on public.gateways for each row execute function public.audit_row('gateway');

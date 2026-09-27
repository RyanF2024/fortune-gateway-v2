
alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false,
  add column if not exists onboarding_step integer not null default 0,
  add column if not exists onboarding_intent text,
  add column if not exists onboarding_priorities text[] not null default '{}',
  add column if not exists onboarding_complexity text;

create or replace function public.admin_platform_counts()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'organizations', (select count(*) from public.organisations),
    'users', (select count(*) from auth.users),
    'applications', (select count(*) from public.applications),
    'agents', (select count(*) from public.agents),
    'providers', (select count(*) from public.providers),
    'models', (select count(*) from public.models),
    'plans', (select count(*) from public.billing_plans),
    'api_keys', (select count(*) from public.api_keys where status = 'ACTIVE'),
    'audit_events', (select count(*) from public.audit_events),
    'audit_24h', (select count(*) from public.audit_events where created_at > now() - interval '24 hours'));
end $$;

create or replace function public.admin_list_organisations()
returns table(id uuid, name text, slug text, organization_type org_type, plan text, billing_mode billing_mode, status org_status,
  member_count bigint, application_count bigint, agent_count bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  return query select o.id, o.name, o.slug, o.organization_type, o.plan, o.billing_mode, o.status,
    (select count(*) from public.organization_members m where m.organization_id = o.id),
    (select count(*) from public.applications a where a.organization_id = o.id),
    (select count(*) from public.agents g where g.organization_id = o.id),
    o.created_at
  from public.organisations o order by o.organization_type, o.created_at;
end $$;

create or replace function public.seed_sample_data(_org uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare app_id uuid; agent_id uuid; prov_id uuid;
begin
  if not public.has_org_role(_org,'DEVELOPER') then raise exception 'You need developer rights to add sample data'; end if;
  if exists (select 1 from public.applications where organization_id = _org and slug = 'sample-support-desk') then
    raise exception 'Sample data is already in this organisation'; end if;
  insert into public.applications (organization_id, name, slug, description, environment, created_by)
    values (_org, 'Sample · Support desk', 'sample-support-desk', 'Sample application — safe to archive.', 'DEVELOPMENT', auth.uid())
    returning id into app_id;
  insert into public.agents (organization_id, application_id, name, slug, description, purpose, operational_autonomy_level, improvement_autonomy_level, created_by)
    values (_org, app_id, 'Sample · Ticket triage', 'sample-ticket-triage', 'Sample agent — safe to archive.',
      'Read incoming support tickets and suggest a category and priority for a human to confirm.', 'L1', 'B0', auth.uid())
    returning id into agent_id;
  insert into public.agent_contracts (agent_id, organization_id, allowed_tools, forbidden_tools, allowed_data_domains, forbidden_data_domains, human_approval_requirements, irreversible_actions, assurance_profile)
    values (agent_id, _org, array['read_ticket','suggest_label'], array['send_email','issue_refund'], array['support_tickets'], array['payment_data'], array['Any customer-facing reply'], '{}', 'standard')
    on conflict (agent_id) do update set allowed_tools = excluded.allowed_tools, forbidden_tools = excluded.forbidden_tools,
      allowed_data_domains = excluded.allowed_data_domains, forbidden_data_domains = excluded.forbidden_data_domains,
      human_approval_requirements = excluded.human_approval_requirements;
  insert into public.providers (user_id, organisation_id, provider, name, slug, provider_type, status, connection_mode)
    values (auth.uid(), _org, 'openai', 'Sample · OpenAI', 'sample-openai', 'OPENAI', 'NOT_CONFIGURED', 'BYOK')
    returning id into prov_id;
  insert into public.models (organization_id, provider_id, name, model_identifier, capabilities, context_window, input_cost_per_unit, output_cost_per_unit)
    values (_org, prov_id, 'Sample · GPT mini', 'gpt-mini', array['text','json','tools'], 128000, 0.15, 0.60);
  return jsonb_build_object('application_id', app_id, 'agent_id', agent_id, 'provider_id', prov_id);
end $$;

revoke execute on function public.admin_platform_counts() from public, anon;
revoke execute on function public.admin_list_organisations() from public, anon;
revoke execute on function public.seed_sample_data(uuid) from public, anon;
grant execute on function public.admin_platform_counts() to authenticated;
grant execute on function public.admin_list_organisations() to authenticated;
grant execute on function public.seed_sample_data(uuid) to authenticated;

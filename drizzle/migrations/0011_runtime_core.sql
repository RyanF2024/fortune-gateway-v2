create type public.task_status as enum ('QUEUED','ROUTING','CONTEXT_BUILDING','EXECUTING','COMPLETED','FAILED','CANCELLED','TIMEOUT');
create type public.execution_status as enum ('STARTED','COMPLETED','FAILED','CANCELLED','TIMEOUT');

create table public.ai_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  api_key_id uuid references public.api_keys(id) on delete set null,
  environment public.app_environment not null,
  external_task_id text,
  task_type text not null default 'generate',
  status public.task_status not null default 'QUEUED',
  request_mode text not null default 'sync',
  input_snapshot jsonb not null default '[]'::jsonb,
  output jsonb,
  requested_model text,
  requested_provider text,
  selected_model_id uuid references public.models(id) on delete set null,
  selected_provider_id uuid references public.providers(id) on delete set null,
  idempotency_key text,
  trace_id text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  total_tokens integer not null default 0,
  cost_amount numeric not null default 0,
  latency_ms integer,
  error_code text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz
);
create index ai_tasks_org_created on public.ai_tasks(organization_id, created_at desc);

create table public.ai_executions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.ai_tasks(id) on delete cascade,
  organization_id uuid not null references public.organisations(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  attempt_number integer not null default 1,
  provider_id uuid references public.providers(id) on delete set null,
  model_id uuid references public.models(id) on delete set null,
  routing_decision_id uuid,
  status public.execution_status not null default 'STARTED',
  started_at timestamptz not null default now(),
  first_token_at timestamptz,
  completed_at timestamptz,
  latency_ms integer,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  total_tokens integer not null default 0,
  estimated_cost numeric not null default 0,
  actual_cost numeric not null default 0,
  finish_reason text,
  response_type text,
  error_code text,
  trace_id text not null,
  created_at timestamptz not null default now()
);
create index ai_executions_task on public.ai_executions(task_id);

create table public.routing_decisions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.ai_tasks(id) on delete cascade,
  organization_id uuid not null references public.organisations(id) on delete cascade,
  rule text not null,
  candidates jsonb not null default '[]'::jsonb,
  selected_model_id uuid references public.models(id) on delete set null,
  selected_provider_id uuid references public.providers(id) on delete set null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table public.execution_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organisations(id) on delete cascade,
  task_id uuid not null references public.ai_tasks(id) on delete cascade,
  execution_id uuid references public.ai_executions(id) on delete cascade,
  event_type text not null,
  sequence_number integer not null,
  payload jsonb not null default '{}'::jsonb,
  trace_id text not null,
  created_at timestamptz not null default now(),
  unique (task_id, sequence_number)
);

create table public.idempotency_keys (
  organization_id uuid not null references public.organisations(id) on delete cascade,
  idempotency_key text not null,
  request_hash text not null,
  task_id uuid not null references public.ai_tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (organization_id, idempotency_key)
);

grant select on public.ai_tasks, public.ai_executions, public.routing_decisions, public.execution_events to authenticated;
grant all on public.ai_tasks, public.ai_executions, public.routing_decisions, public.execution_events, public.idempotency_keys to service_role;
alter table public.ai_tasks enable row level security;
alter table public.ai_executions enable row level security;
alter table public.routing_decisions enable row level security;
alter table public.execution_events enable row level security;
alter table public.idempotency_keys enable row level security;
create policy "Tasks read by members" on public.ai_tasks for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Executions read by members" on public.ai_executions for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Routing read by members" on public.routing_decisions for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));
create policy "Events read by members" on public.execution_events for select to authenticated using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));

-- append-only events
create or replace function public.block_event_mutation() returns trigger language plpgsql as $$
begin raise exception 'execution_events is append-only'; end $$;
create trigger execution_events_append_only before update or delete on public.execution_events
  for each row execute function public.block_event_mutation();

-- managed provider (Lovable AI) per org, created on demand by the runtime (service role only)
create or replace function public.ensure_managed_runtime(_org uuid)
returns table(provider_id uuid, model_id uuid)
language plpgsql security definer set search_path = public as $$
declare p uuid; m uuid; owner uuid;
begin
  select id into p from public.providers where organisation_id = _org and slug = 'lovable-ai' limit 1;
  if p is null then
    select user_id into owner from public.organisations where id = _org;
    insert into public.providers(user_id, organisation_id, provider, key_ref, name, slug, provider_type, status, connection_mode)
    values (owner, _org, 'Lovable AI', 'managed', 'Lovable AI (managed)', 'lovable-ai', 'CUSTOM', 'CONFIGURED', 'GATEWAY_MANAGED')
    returning id into p;
  end if;
  select id into m from public.models where provider_id = p and model_identifier = 'openai/gpt-6-astra';
  if m is null then
    insert into public.models(organization_id, provider_id, name, model_identifier, capabilities, metadata)
    values (_org, p, 'GPT-6 Astra (managed)', 'openai/gpt-6-astra', array['text','reasoning'], '{"managed":true,"pricing":"unset"}'::jsonb)
    returning id into m;
  end if;
  return query select p, m;
end $$;
revoke execute on function public.ensure_managed_runtime(uuid) from public, anon, authenticated;
grant execute on function public.ensure_managed_runtime(uuid) to service_role;
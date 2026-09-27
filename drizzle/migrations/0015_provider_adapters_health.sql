alter table public.providers
  add column if not exists health_status text not null default 'UNKNOWN' check (health_status in ('UNKNOWN','HEALTHY','DEGRADED','DOWN')),
  add column if not exists health_checked_at timestamptz,
  add column if not exists health_latency_ms integer,
  add column if not exists health_error text;

alter table public.models
  add column if not exists availability text not null default 'UNKNOWN' check (availability in ('UNKNOWN','AVAILABLE','UNAVAILABLE')),
  add column if not exists availability_checked_at timestamptz;

-- Service-role only: runtime reads a BYOK secret to call the provider.
create or replace function public.get_provider_secret(_provider uuid)
returns text language sql stable security definer set search_path = public as $$
  select secret from public.provider_credentials where provider_id = _provider
$$;
revoke execute on function public.get_provider_secret(uuid) from public, anon, authenticated;
grant execute on function public.get_provider_secret(uuid) to service_role;
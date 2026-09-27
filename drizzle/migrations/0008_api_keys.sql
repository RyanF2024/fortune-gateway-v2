
create extension if not exists pgcrypto with schema extensions;
create type public.api_key_status as enum ('ACTIVE','REVOKED','EXPIRED');

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  application_id uuid references public.applications(id) on delete set null,
  name text not null,
  environment public.app_environment not null default 'DEVELOPMENT',
  key_prefix text not null,
  key_hash text not null unique,
  last_used_at timestamptz,
  expires_at timestamptz,
  status public.api_key_status not null default 'ACTIVE',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid
);
create index api_keys_org_idx on public.api_keys(organization_id, created_at desc);
-- key_hash is deliberately not readable by clients
grant select (id, organization_id, application_id, name, environment, key_prefix, last_used_at, expires_at, status, created_by, created_at, revoked_at, revoked_by)
  on public.api_keys to authenticated;
grant all on public.api_keys to service_role;
alter table public.api_keys enable row level security;
create policy "Keys read by developers" on public.api_keys for select to authenticated
  using (public.has_org_role(organization_id,'DEVELOPER'));

create or replace function public.create_api_key(_org uuid, _name text, _env public.app_environment, _application uuid default null, _expires_at timestamptz default null)
returns table(id uuid, api_key text, key_prefix text)
language plpgsql security definer set search_path = public, extensions as $$
declare raw text; pfx text; kid uuid; app public.applications;
begin
  if not public.has_org_role(_org,'DEVELOPER') then raise exception 'You need developer rights to create keys'; end if;
  if length(trim(coalesce(_name,''))) < 2 then raise exception 'Name needs at least 2 characters'; end if;
  if _expires_at is not null and _expires_at <= now() then raise exception 'Expiry must be in the future'; end if;
  if _env = 'PRODUCTION' and not public.has_org_role(_org,'ADMIN') then raise exception 'Only admins can create production keys'; end if;
  if _application is not null then
    select * into app from public.applications a where a.id = _application;
    if app.id is null or app.organization_id <> _org then raise exception 'Application not found in this organisation'; end if;
    if app.environment <> _env then raise exception 'Key environment (%) must match the application environment (%)', _env, app.environment; end if;
  end if;
  raw := (case when _env = 'PRODUCTION' then 'gw_live_' else 'gw_test_' end)
         || translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  pfx := left(raw, 12);
  insert into public.api_keys (organization_id, application_id, name, environment, key_prefix, key_hash, expires_at, created_by)
  values (_org, _application, trim(_name), _env, pfx, encode(extensions.digest(raw, 'sha256'), 'hex'), _expires_at, auth.uid())
  returning api_keys.id into kid;
  perform public.write_audit(_org, 'api_key.created', 'api_key', kid, null,
    jsonb_build_object('name', trim(_name), 'environment', _env, 'key_prefix', pfx, 'application_id', _application, 'expires_at', _expires_at));
  return query select kid, raw, pfx;
end $$;

create or replace function public.revoke_api_key(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare k public.api_keys;
begin
  select * into k from public.api_keys where api_keys.id = _id;
  if k.id is null or not public.has_org_role(k.organization_id,'DEVELOPER') then raise exception 'Key not found'; end if;
  if k.environment = 'PRODUCTION' and not public.has_org_role(k.organization_id,'ADMIN') then raise exception 'Only admins can revoke production keys'; end if;
  if k.status = 'REVOKED' then return; end if;
  update public.api_keys set status = 'REVOKED', revoked_at = now(), revoked_by = auth.uid() where api_keys.id = _id;
  perform public.write_audit(k.organization_id, 'api_key.revoked', 'api_key', _id,
    jsonb_build_object('status', k.status), jsonb_build_object('status', 'REVOKED', 'key_prefix', k.key_prefix));
end $$;

-- server-side verification for the Phase 2 runtime (service role only)
create or replace function public.verify_api_key(_raw text)
returns table(key_id uuid, organization_id uuid, application_id uuid, environment public.app_environment)
language plpgsql security definer set search_path = public, extensions as $$
begin
  update public.api_keys set status = 'EXPIRED' where status = 'ACTIVE' and expires_at is not null and expires_at <= now()
    and key_hash = encode(extensions.digest(_raw, 'sha256'), 'hex');
  return query update public.api_keys k set last_used_at = now()
    where k.key_hash = encode(extensions.digest(_raw, 'sha256'), 'hex') and k.status = 'ACTIVE'
    returning k.id, k.organization_id, k.application_id, k.environment;
end $$;

revoke execute on function public.create_api_key(uuid,text,public.app_environment,uuid,timestamptz) from public, anon;
revoke execute on function public.revoke_api_key(uuid) from public, anon;
revoke execute on function public.verify_api_key(text) from public, anon, authenticated;
grant execute on function public.create_api_key(uuid,text,public.app_environment,uuid,timestamptz) to authenticated;
grant execute on function public.revoke_api_key(uuid) to authenticated;
grant execute on function public.verify_api_key(text) to service_role;

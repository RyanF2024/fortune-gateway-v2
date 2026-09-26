create type public.app_role as enum ('admin', 'moderator', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create policy "Users see own roles" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

-- Bootstrap: the first signed-in user may claim admin only while no admin exists.
create or replace function public.claim_first_admin()
returns boolean language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return false; end if;
  perform pg_advisory_xact_lock(424242);
  if exists (select 1 from public.user_roles where role = 'admin') then return false; end if;
  insert into public.user_roles (user_id, role) values (auth.uid(), 'admin');
  return true;
end $$;
create or replace function public.admin_exists()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where role = 'admin') $$;
revoke execute on function public.claim_first_admin() from public, anon;
grant execute on function public.claim_first_admin() to authenticated;
revoke execute on function public.admin_exists() from public, anon;
grant execute on function public.admin_exists() to authenticated;

create table public.troubleshoot_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  prompt text not null,
  response_excerpt text,
  status text not null check (status in ('ok','error','aborted')),
  error text,
  duration_ms integer,
  created_at timestamptz not null default now()
);
grant select, insert on public.troubleshoot_logs to authenticated;
grant all on public.troubleshoot_logs to service_role;
alter table public.troubleshoot_logs enable row level security;
create policy "Users insert own logs" on public.troubleshoot_logs for insert to authenticated
  with check (user_id = auth.uid());
create policy "Admins read logs" on public.troubleshoot_logs for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
create index on public.troubleshoot_logs (created_at desc);

create or replace function public.admin_list_signups()
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean, provider text)
language plpgsql stable security definer set search_path = public, auth
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden'; end if;
  return query select u.id, u.email::text, u.created_at, u.last_sign_in_at,
    (u.email_confirmed_at is not null), coalesce(u.raw_app_meta_data->>'provider','email')
  from auth.users u order by u.created_at desc limit 500;
end $$;

create or replace function public.admin_list_sessions()
returns table (id uuid, user_id uuid, email text, created_at timestamptz, updated_at timestamptz, user_agent text, ip text)
language plpgsql stable security definer set search_path = public, auth
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden'; end if;
  return query select s.id, s.user_id, u.email::text, s.created_at, s.updated_at, s.user_agent, host(s.ip)
  from auth.sessions s join auth.users u on u.id = s.user_id
  where s.not_after is null or s.not_after > now()
  order by coalesce(s.updated_at, s.created_at) desc limit 500;
end $$;
revoke execute on function public.admin_list_signups() from public, anon;
grant execute on function public.admin_list_signups() to authenticated;
revoke execute on function public.admin_list_sessions() from public, anon;
grant execute on function public.admin_list_sessions() to authenticated;
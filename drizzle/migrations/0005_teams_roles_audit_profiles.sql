
create type public.org_type as enum ('INTERNAL','CUSTOMER');
create type public.billing_mode as enum ('INTERNAL','FREE','SUBSCRIPTION','USAGE','HYBRID','ENTERPRISE','SUSPENDED');
create type public.org_status as enum ('ACTIVE','SUSPENDED','ARCHIVED');
create type public.member_role as enum ('PLATFORM_OWNER','ORG_OWNER','ADMIN','DEVELOPER','OPERATOR','VIEWER');

alter table public.organisations
  add column slug text,
  add column organization_type public.org_type not null default 'CUSTOMER',
  add column billing_mode public.billing_mode not null default 'FREE',
  add column plan text not null default 'FREE',
  add column status public.org_status not null default 'ACTIVE',
  add column platform_fee_rate numeric not null default 0,
  add column updated_at timestamptz not null default now();
create unique index organisations_slug_key on public.organisations(slug) where slug is not null;

-- profiles
create table public.profiles (
  id uuid primary key,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

-- members
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid not null,
  role public.member_role not null default 'VIEWER',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
grant select on public.organization_members to authenticated;
grant all on public.organization_members to service_role;
alter table public.organization_members enable row level security;

-- audit
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organisations(id) on delete set null,
  actor_user_id uuid,
  actor_type text not null default 'user',
  action text not null,
  entity_type text not null,
  entity_id uuid,
  previous_state jsonb,
  new_state jsonb,
  metadata jsonb not null default '{}'::jsonb,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create index audit_events_org_idx on public.audit_events(organization_id, created_at desc);
grant select on public.audit_events to authenticated;
grant all on public.audit_events to service_role;
alter table public.audit_events enable row level security;

-- helpers
create or replace function public.role_rank(_r public.member_role) returns int language sql immutable as $$
  select case _r when 'PLATFORM_OWNER' then 6 when 'ORG_OWNER' then 5 when 'ADMIN' then 4
    when 'DEVELOPER' then 3 when 'OPERATOR' then 2 else 1 end $$;

create or replace function public.org_role(_org uuid) returns public.member_role
language sql stable security definer set search_path = public as $$
  select role from public.organization_members
  where organization_id = _org and user_id = auth.uid() and status = 'active' $$;

create or replace function public.is_org_member(_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.org_role(_org) is not null $$;

create or replace function public.has_org_role(_org uuid, _min public.member_role) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.role_rank(public.org_role(_org)) >= public.role_rank(_min), false)
      or public.has_role(auth.uid(), 'admin') $$;

create or replace function public.shares_org_with(_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organization_members a join public.organization_members b
    on a.organization_id = b.organization_id where a.user_id = auth.uid() and b.user_id = _user) $$;

create or replace function public.write_audit(_org uuid, _action text, _etype text, _eid uuid, _prev jsonb, _new jsonb, _meta jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_events (organization_id, actor_user_id, actor_type, action, entity_type, entity_id, previous_state, new_state, metadata)
  values (_org, auth.uid(), case when auth.uid() is null then 'system' else 'user' end, _action, _etype, _eid, _prev, _new, coalesce(_meta,'{}'::jsonb)) $$;
revoke execute on function public.write_audit(uuid,text,text,uuid,jsonb,jsonb,jsonb) from public, anon, authenticated;

-- policies
create policy "Profile self or teammate read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_org_with(id) or public.has_role(auth.uid(),'admin'));
create policy "Profile self insert" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "Profile self update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "Members read own orgs" on public.organization_members for select to authenticated
  using (public.is_org_member(organization_id) or public.has_role(auth.uid(),'admin'));

create policy "Audit read for org admins" on public.audit_events for select to authenticated
  using ((organization_id is not null and public.has_org_role(organization_id,'ADMIN')) or public.has_role(auth.uid(),'admin'));

drop policy "Own orgs" on public.organisations;
create policy "Orgs read by members" on public.organisations for select to authenticated
  using (user_id = auth.uid() or public.is_org_member(id) or public.has_role(auth.uid(),'admin'));
create policy "Orgs create customer" on public.organisations for insert to authenticated
  with check (user_id = auth.uid());
create policy "Orgs update by admins" on public.organisations for update to authenticated
  using (public.has_org_role(id,'ADMIN')) with check (public.has_org_role(id,'ADMIN'));

-- org guard: only platform admins may set tenant type / billing / plan / status
create or replace function public.organisations_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not public.has_role(auth.uid(),'admin') or auth.uid() is null then
      if auth.uid() is not null then
        new.organization_type := 'CUSTOMER'; new.billing_mode := 'FREE'; new.plan := 'FREE';
        new.status := 'ACTIVE'; new.platform_fee_rate := 0;
      end if;
    end if;
  else
    if auth.uid() is not null and not public.has_role(auth.uid(),'admin') then
      new.organization_type := old.organization_type; new.billing_mode := old.billing_mode;
      new.plan := old.plan; new.status := old.status; new.platform_fee_rate := old.platform_fee_rate;
      new.user_id := old.user_id;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger organisations_guard before insert or update on public.organisations
  for each row execute function public.organisations_guard();

create or replace function public.organisations_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.organization_members (organization_id, user_id, role)
    values (new.id, new.user_id, case when new.organization_type = 'INTERNAL' then 'PLATFORM_OWNER' else 'ORG_OWNER' end)
    on conflict do nothing;
    perform public.write_audit(new.id, 'organization.created', 'organization', new.id, null, to_jsonb(new));
  else
    perform public.write_audit(new.id, 'organization.updated', 'organization', new.id, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end $$;
create trigger organisations_after after insert or update on public.organisations
  for each row execute function public.organisations_after();

create or replace function public.members_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit(new.organization_id, 'membership.added', 'organization_member', new.id, null, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    new.updated_at := now();
    perform public.write_audit(new.organization_id, case when old.role <> new.role then 'membership.role_changed' else 'membership.updated' end,
      'organization_member', new.id, to_jsonb(old), to_jsonb(new));
    return new;
  else
    perform public.write_audit(old.organization_id, 'membership.removed', 'organization_member', old.id, to_jsonb(old), null);
    return old;
  end if;
end $$;
create trigger members_audit_ins after insert on public.organization_members for each row execute function public.members_audit();
create trigger members_audit_upd before update on public.organization_members for each row execute function public.members_audit();
create trigger members_audit_del after delete on public.organization_members for each row execute function public.members_audit();

-- membership management RPCs
create or replace function public.add_org_member(_org uuid, _email text, _role public.member_role)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare uid uuid; mid uuid;
begin
  if not public.has_org_role(_org,'ADMIN') then raise exception 'You need admin rights in this organisation'; end if;
  if _role = 'PLATFORM_OWNER' then raise exception 'Platform owner cannot be granted here'; end if;
  if _role = 'ORG_OWNER' and not public.has_org_role(_org,'ORG_OWNER') then raise exception 'Only owners can add owners'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(_email));
  if uid is null then raise exception 'No account with that email — ask them to sign up first'; end if;
  insert into public.organization_members (organization_id, user_id, role) values (_org, uid, _role)
    returning id into mid;
  return mid;
exception when unique_violation then raise exception 'That person is already a member';
end $$;

create or replace function public.set_member_role(_member uuid, _role public.member_role)
returns void language plpgsql security definer set search_path = public as $$
declare m public.organization_members;
begin
  select * into m from public.organization_members where id = _member;
  if m.id is null then raise exception 'Member not found'; end if;
  if not public.has_org_role(m.organization_id,'ADMIN') then raise exception 'You need admin rights in this organisation'; end if;
  if _role = 'PLATFORM_OWNER' or m.role = 'PLATFORM_OWNER' then raise exception 'Platform owner role cannot be changed here'; end if;
  if (_role = 'ORG_OWNER' or m.role = 'ORG_OWNER') and not public.has_org_role(m.organization_id,'ORG_OWNER') then
    raise exception 'Only owners can change owner roles'; end if;
  if m.role = 'ORG_OWNER' and _role <> 'ORG_OWNER' and (select count(*) from public.organization_members
      where organization_id = m.organization_id and role in ('ORG_OWNER','PLATFORM_OWNER')) <= 1 then
    raise exception 'An organisation needs at least one owner'; end if;
  update public.organization_members set role = _role where id = _member;
end $$;

create or replace function public.remove_org_member(_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m public.organization_members;
begin
  select * into m from public.organization_members where id = _member;
  if m.id is null then raise exception 'Member not found'; end if;
  if m.user_id <> auth.uid() and not public.has_org_role(m.organization_id,'ADMIN') then raise exception 'You need admin rights in this organisation'; end if;
  if m.role = 'PLATFORM_OWNER' then raise exception 'Platform owner cannot be removed here'; end if;
  if m.role = 'ORG_OWNER' and m.user_id <> auth.uid() and not public.has_org_role(m.organization_id,'ORG_OWNER') then
    raise exception 'Only owners can remove owners'; end if;
  if m.role = 'ORG_OWNER' and (select count(*) from public.organization_members
      where organization_id = m.organization_id and role in ('ORG_OWNER','PLATFORM_OWNER')) <= 1 then
    raise exception 'An organisation needs at least one owner'; end if;
  delete from public.organization_members where id = _member;
end $$;

create or replace function public.org_members_with_profiles(_org uuid)
returns table(id uuid, user_id uuid, email text, display_name text, role public.member_role, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not (public.is_org_member(_org) or public.has_role(auth.uid(),'admin')) then raise exception 'forbidden'; end if;
  return query select m.id, m.user_id, u.email::text, p.display_name, m.role, m.status, m.created_at
    from public.organization_members m join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.organization_id = _org order by public.role_rank(m.role) desc, m.created_at;
end $$;

-- new platform admins join the internal tenant
create or replace function public.admin_joins_internal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'admin' then
    insert into public.organization_members (organization_id, user_id, role)
    select o.id, new.user_id, 'PLATFORM_OWNER' from public.organisations o where o.organization_type = 'INTERNAL'
    on conflict (organization_id, user_id) do update set role = 'PLATFORM_OWNER';
  end if;
  return new;
end $$;
create trigger admin_joins_internal after insert on public.user_roles for each row execute function public.admin_joins_internal();

grant execute on function public.add_org_member(uuid,text,public.member_role) to authenticated;
grant execute on function public.set_member_role(uuid,public.member_role) to authenticated;
grant execute on function public.remove_org_member(uuid) to authenticated;
grant execute on function public.org_members_with_profiles(uuid) to authenticated;

create or replace function public.organisations_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.organization_members (organization_id, user_id, role)
    values (new.id, new.user_id, (case when new.organization_type = 'INTERNAL' then 'PLATFORM_OWNER' else 'ORG_OWNER' end)::public.member_role)
    on conflict do nothing;
    perform public.write_audit(new.id, 'organization.created', 'organization', new.id, null, to_jsonb(new));
  else
    perform public.write_audit(new.id, 'organization.updated', 'organization', new.id, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end $$;
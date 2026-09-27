create or replace function public.ensure_managed_runtime(_org uuid)
returns table(provider_id uuid, model_id uuid)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare p uuid; m uuid; owner uuid;
begin
  select pr.id into p from public.providers pr where pr.organisation_id = _org and pr.slug = 'lovable-ai' limit 1;
  if p is null then
    select o.user_id into owner from public.organisations o where o.id = _org;
    insert into public.providers(user_id, organisation_id, provider, key_ref, name, slug, provider_type, status, connection_mode)
    values (owner, _org, 'Lovable AI', 'managed', 'Lovable AI (managed)', 'lovable-ai', 'CUSTOM', 'CONFIGURED', 'GATEWAY_MANAGED')
    returning id into p;
  end if;
  select md.id into m from public.models md where md.provider_id = p and md.model_identifier = 'openai/gpt-6-astra';
  if m is null then
    insert into public.models(organization_id, provider_id, name, model_identifier, capabilities, metadata)
    values (_org, p, 'GPT-6 Astra (managed)', 'openai/gpt-6-astra', array['text','reasoning'], '{"managed":true,"pricing":"unset"}'::jsonb)
    returning id into m;
  end if;
  return query select p, m;
end $$;
revoke execute on function public.ensure_managed_runtime(uuid) from public, anon, authenticated;
grant execute on function public.ensure_managed_runtime(uuid) to service_role;
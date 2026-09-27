CREATE OR REPLACE FUNCTION public.ensure_managed_runtime(_org uuid)
 RETURNS TABLE(provider_id uuid, model_id uuid)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
    insert into public.models(organization_id, provider_id, name, model_identifier, capabilities, input_cost_per_unit, output_cost_per_unit, metadata)
    values (_org, p, 'GPT-6 Astra (managed)', 'openai/gpt-6-astra', array['text','reasoning','tools','json','vision'], 2.50, 10.00, '{"managed":true,"pricing":"platform_default"}'::jsonb)
    returning id into m;
  end if;
  return query select p, m;
end $function$;

UPDATE public.models SET input_cost_per_unit = 2.50, output_cost_per_unit = 10.00, metadata = metadata || '{"pricing":"platform_default"}'::jsonb
WHERE model_identifier = 'openai/gpt-6-astra' AND input_cost_per_unit = 0 AND output_cost_per_unit = 0
  AND provider_id IN (SELECT id FROM public.providers WHERE slug = 'lovable-ai');
CREATE OR REPLACE FUNCTION public.agents_version_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.active_version_id IS DISTINCT FROM OLD.active_version_id AND coalesce(current_setting('app.version_rpc', true),'') <> 'on' THEN
    RAISE EXCEPTION 'active version changes only through activate_agent_version';
  END IF;
  IF NEW.active_version_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agent_versions v WHERE v.id = NEW.active_version_id AND v.agent_id = NEW.id) THEN
    RAISE EXCEPTION 'version belongs to another agent';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER agents_version_guard BEFORE UPDATE ON public.agents FOR EACH ROW EXECUTE FUNCTION public.agents_version_guard();

CREATE OR REPLACE FUNCTION public.activate_agent_version(_version uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid; _agent uuid; _prev uuid;
BEGIN
  SELECT organization_id, agent_id INTO _org, _agent FROM agent_versions WHERE id = _version;
  IF _org IS NULL THEN RAISE EXCEPTION 'version not found'; END IF;
  IF NOT public.has_org_role(_org, 'ADMIN') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT active_version_id INTO _prev FROM agents WHERE id = _agent;
  PERFORM set_config('app.version_rpc', 'on', true);
  UPDATE agents SET active_version_id = _version WHERE id = _agent;
  PERFORM set_config('app.version_rpc', 'off', true);
  PERFORM public.write_audit(_org, 'agent_version.activated', 'agent', _agent, jsonb_build_object('version_id', _prev), jsonb_build_object('version_id', _version), '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.create_agent_version(_agent uuid, _system_prompt text, _model text, _effort text, _cache boolean, _tools text[], _notes text, _activate boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid; _prev uuid; _n int; _id uuid;
BEGIN
  SELECT organization_id, active_version_id INTO _org, _prev FROM agents WHERE id = _agent;
  IF _org IS NULL THEN RAISE EXCEPTION 'agent not found'; END IF;
  IF NOT public.has_org_role(_org, 'DEVELOPER') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _activate AND NOT public.has_org_role(_org, 'ADMIN') THEN RAISE EXCEPTION 'only admins can make a version live'; END IF;
  IF length(coalesce(_system_prompt,'')) > 20000 THEN RAISE EXCEPTION 'prompt too long'; END IF;
  IF length(coalesce(_notes,'')) < 3 THEN RAISE EXCEPTION 'change notes required'; END IF;
  SELECT coalesce(max(version_number),0)+1 INTO _n FROM agent_versions WHERE agent_id = _agent;
  INSERT INTO agent_versions(organization_id, agent_id, version_number, parent_version_id, system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs, change_notes, source, created_by)
  VALUES (_org, _agent, _n, _prev, coalesce(_system_prompt,''), nullif(trim(_model),''), nullif(_effort,''), coalesce(_cache,false), coalesce(_tools,'{}'), _notes, 'HUMAN', auth.uid())
  RETURNING id INTO _id;
  PERFORM public.write_audit(_org, 'agent_version.created', 'agent_version', _id, NULL, jsonb_build_object('agent_id', _agent, 'version', _n), '{}'::jsonb);
  IF _activate THEN PERFORM public.activate_agent_version(_id); END IF;
  RETURN _id;
END $$;
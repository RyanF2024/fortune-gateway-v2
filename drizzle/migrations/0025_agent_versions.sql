CREATE TABLE public.agent_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  parent_version_id uuid REFERENCES public.agent_versions(id),
  system_prompt text NOT NULL DEFAULT '',
  model_identifier text,
  reasoning_effort text,
  cache_enabled boolean NOT NULL DEFAULT false,
  tool_slugs text[] NOT NULL DEFAULT '{}',
  change_notes text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'HUMAN',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, version_number),
  CHECK (reasoning_effort IS NULL OR reasoning_effort IN ('low','medium','high','xhigh','max')),
  CHECK (source IN ('HUMAN','IMPROVE','ROLLBACK'))
);
GRANT SELECT ON public.agent_versions TO authenticated;
GRANT ALL ON public.agent_versions TO service_role;
ALTER TABLE public.agent_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read agent versions" ON public.agent_versions FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER agent_versions_immutable BEFORE UPDATE OR DELETE ON public.agent_versions FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();

ALTER TABLE public.agents ADD COLUMN active_version_id uuid REFERENCES public.agent_versions(id);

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
  IF _activate THEN
    UPDATE agents SET active_version_id = _id WHERE id = _agent;
    PERFORM public.write_audit(_org, 'agent_version.activated', 'agent', _agent, jsonb_build_object('version_id', _prev), jsonb_build_object('version_id', _id), '{}'::jsonb);
  END IF;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.activate_agent_version(_version uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid; _agent uuid; _prev uuid;
BEGIN
  SELECT organization_id, agent_id INTO _org, _agent FROM agent_versions WHERE id = _version;
  IF _org IS NULL THEN RAISE EXCEPTION 'version not found'; END IF;
  IF NOT public.has_org_role(_org, 'ADMIN') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT active_version_id INTO _prev FROM agents WHERE id = _agent;
  UPDATE agents SET active_version_id = _version WHERE id = _agent;
  PERFORM public.write_audit(_org, 'agent_version.activated', 'agent', _agent, jsonb_build_object('version_id', _prev), jsonb_build_object('version_id', _version), '{}'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.create_agent_version(uuid,text,text,text,boolean,text[],text,boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.activate_agent_version(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_agent_version(uuid,text,text,text,boolean,text[],text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.activate_agent_version(uuid) TO authenticated;
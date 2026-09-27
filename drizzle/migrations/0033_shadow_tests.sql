CREATE TABLE public.shadow_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.agent_versions(id),
  baseline_version_id uuid REFERENCES public.agent_versions(id),
  sample_pct integer NOT NULL DEFAULT 20,
  max_runs integer NOT NULL DEFAULT 50,
  runs_done integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'ACTIVE',
  started_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE UNIQUE INDEX shadow_tests_one_active ON public.shadow_tests(agent_id) WHERE status = 'ACTIVE';
GRANT SELECT ON public.shadow_tests TO authenticated;
GRANT ALL ON public.shadow_tests TO service_role;
ALTER TABLE public.shadow_tests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read shadow tests" ON public.shadow_tests FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE TABLE public.shadow_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  shadow_test_id uuid NOT NULL REFERENCES public.shadow_tests(id) ON DELETE CASCADE,
  task_id uuid,
  live_output text,
  shadow_output text,
  live_cost numeric NOT NULL DEFAULT 0,
  shadow_cost numeric NOT NULL DEFAULT 0,
  live_latency_ms integer,
  shadow_latency_ms integer,
  shadow_failed boolean NOT NULL DEFAULT false,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shadow_runs_test ON public.shadow_runs(shadow_test_id, created_at DESC);
GRANT SELECT ON public.shadow_runs TO authenticated;
GRANT ALL ON public.shadow_runs TO service_role;
ALTER TABLE public.shadow_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read shadow runs" ON public.shadow_runs FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER shadow_runs_immutable BEFORE UPDATE OR DELETE ON public.shadow_runs FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();

CREATE OR REPLACE FUNCTION public.start_shadow_test(_version uuid, _sample_pct integer, _max_runs integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid; _agent uuid; _live uuid; _id uuid;
BEGIN
  SELECT organization_id, agent_id INTO _org, _agent FROM agent_versions WHERE id = _version;
  IF _org IS NULL THEN RAISE EXCEPTION 'version not found'; END IF;
  IF NOT public.has_org_role(_org, 'ADMIN') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT active_version_id INTO _live FROM agents WHERE id = _agent;
  IF _live IS NULL THEN RAISE EXCEPTION 'make a version live first'; END IF;
  IF _live = _version THEN RAISE EXCEPTION 'this version is already live'; END IF;
  IF _sample_pct < 1 OR _sample_pct > 100 THEN RAISE EXCEPTION 'share must be 1 to 100 percent'; END IF;
  IF _max_runs < 1 OR _max_runs > 500 THEN RAISE EXCEPTION 'max runs must be 1 to 500'; END IF;
  IF EXISTS (SELECT 1 FROM shadow_tests WHERE agent_id = _agent AND status = 'ACTIVE') THEN RAISE EXCEPTION 'a background test is already running for this agent'; END IF;
  INSERT INTO shadow_tests(organization_id, agent_id, version_id, baseline_version_id, sample_pct, max_runs, started_by)
  VALUES (_org, _agent, _version, _live, _sample_pct, _max_runs, auth.uid()) RETURNING id INTO _id;
  PERFORM public.write_audit(_org, 'shadow.started', 'shadow_test', _id, NULL, jsonb_build_object('version_id', _version, 'sample_pct', _sample_pct, 'max_runs', _max_runs), '{}'::jsonb);
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.stop_shadow_test(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid;
BEGIN
  SELECT organization_id INTO _org FROM shadow_tests WHERE id = _id AND status = 'ACTIVE';
  IF _org IS NULL THEN RAISE EXCEPTION 'no running background test'; END IF;
  IF NOT public.has_org_role(_org, 'ADMIN') THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE shadow_tests SET status = 'STOPPED', finished_at = now() WHERE id = _id;
  PERFORM public.write_audit(_org, 'shadow.stopped', 'shadow_test', _id, NULL, NULL, '{}'::jsonb);
END $$;

-- Service role only: reserve one shadow slot; completes the test at max_runs.
CREATE OR REPLACE FUNCTION public.claim_shadow_slot(_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _ok boolean;
BEGIN
  UPDATE shadow_tests SET runs_done = runs_done + 1,
    status = CASE WHEN runs_done + 1 >= max_runs THEN 'COMPLETED' ELSE status END,
    finished_at = CASE WHEN runs_done + 1 >= max_runs THEN now() ELSE finished_at END
  WHERE id = _id AND status = 'ACTIVE' AND runs_done < max_runs RETURNING true INTO _ok;
  RETURN coalesce(_ok, false);
END $$;

REVOKE ALL ON FUNCTION public.start_shadow_test(uuid, integer, integer) FROM public, anon;
REVOKE ALL ON FUNCTION public.stop_shadow_test(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.claim_shadow_slot(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_shadow_test(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stop_shadow_test(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_shadow_slot(uuid) TO service_role;
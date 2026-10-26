CREATE TABLE public.fabric_rollouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  agent_id uuid REFERENCES public.agents(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Canary',
  state text NOT NULL DEFAULT 'DISABLED' CHECK (state IN ('DISABLED','SHADOW','CANARY','EXPANDED','PAUSED','ROLLED_BACK')),
  allowed_target_ids uuid[] NOT NULL DEFAULT '{}',
  traffic_percent integer NOT NULL DEFAULT 5 CHECK (traffic_percent BETWEEN 0 AND 100),
  max_requests integer NOT NULL DEFAULT 50 CHECK (max_requests BETWEEN 1 AND 100000),
  max_spend_usd numeric NOT NULL DEFAULT 1 CHECK (max_spend_usd >= 0),
  requests_used integer NOT NULL DEFAULT 0,
  spend_used_usd numeric NOT NULL DEFAULT 0,
  window_hours integer NOT NULL DEFAULT 24 CHECK (window_hours BETWEEN 1 AND 720),
  min_samples integer NOT NULL DEFAULT 20 CHECK (min_samples BETWEEN 1 AND 10000),
  max_failure_rate numeric NOT NULL DEFAULT 0.05 CHECK (max_failure_rate BETWEEN 0 AND 1),
  max_fallback_rate numeric NOT NULL DEFAULT 0.2 CHECK (max_fallback_rate BETWEEN 0 AND 1),
  max_p95_latency_ms integer NOT NULL DEFAULT 20000 CHECK (max_p95_latency_ms > 0),
  max_avg_cost_usd numeric CHECK (max_avg_cost_usd IS NULL OR max_avg_cost_usd >= 0),
  version integer NOT NULL DEFAULT 1,
  state_reason text,
  state_evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  state_changed_by uuid,
  state_changed_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.fabric_rollouts TO authenticated;
GRANT ALL ON public.fabric_rollouts TO service_role;
ALTER TABLE public.fabric_rollouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read rollouts" ON public.fabric_rollouts FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE UNIQUE INDEX fabric_rollouts_scope ON public.fabric_rollouts (organization_id, application_id, COALESCE(agent_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE OR REPLACE FUNCTION public.fabric_rollout_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM applications WHERE id = NEW.application_id AND organization_id = NEW.organization_id) THEN RAISE EXCEPTION 'ROLLOUT_SCOPE_INVALID'; END IF;
  IF NEW.agent_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agents WHERE id = NEW.agent_id AND organization_id = NEW.organization_id AND application_id = NEW.application_id) THEN RAISE EXCEPTION 'ROLLOUT_SCOPE_INVALID'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.allowed_target_ids) t WHERE NOT EXISTS (SELECT 1 FROM execution_targets e WHERE e.id = t AND e.organization_id = NEW.organization_id)) THEN RAISE EXCEPTION 'ROLLOUT_TARGET_INVALID'; END IF;
  IF TG_OP = 'INSERT' THEN NEW.state := 'DISABLED'; NEW.version := 1; NEW.requests_used := 0; NEW.spend_used_usd := 0; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER fabric_rollout_guard BEFORE INSERT OR UPDATE ON public.fabric_rollouts FOR EACH ROW EXECUTE FUNCTION public.fabric_rollout_guard();
CREATE TRIGGER fabric_rollout_audit AFTER INSERT OR UPDATE OR DELETE ON public.fabric_rollouts FOR EACH ROW EXECUTE FUNCTION public.audit_row('fabric_rollout');

-- State changes: row-locked, version-checked, transition table enforced. Service role only (server checks ADMIN and evidence).
CREATE OR REPLACE FUNCTION public.fabric_rollout_transition(_id uuid, _expected_version integer, _to text, _reason text, _evidence jsonb, _actor uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r fabric_rollouts; ok boolean;
BEGIN
  SELECT * INTO r FROM fabric_rollouts WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ROLLOUT_NOT_FOUND'; END IF;
  IF r.version <> _expected_version THEN RAISE EXCEPTION 'ROLLOUT_VERSION_CONFLICT'; END IF;
  ok := (r.state, _to) IN (('DISABLED','SHADOW'),('DISABLED','CANARY'),('SHADOW','CANARY'),('SHADOW','DISABLED'),
    ('CANARY','EXPANDED'),('CANARY','PAUSED'),('CANARY','ROLLED_BACK'),('EXPANDED','PAUSED'),('EXPANDED','ROLLED_BACK'),
    ('PAUSED','CANARY'),('PAUSED','ROLLED_BACK'),('PAUSED','DISABLED'),('ROLLED_BACK','DISABLED'),('ROLLED_BACK','SHADOW'));
  IF NOT ok THEN RAISE EXCEPTION 'ROLLOUT_TRANSITION_INVALID'; END IF;
  UPDATE fabric_rollouts SET state = _to, version = version + 1, state_reason = _reason, state_evidence = COALESCE(_evidence, '{}'::jsonb),
    state_changed_by = _actor, state_changed_at = now(),
    requests_used = CASE WHEN _to = 'CANARY' AND r.state IN ('DISABLED','SHADOW') THEN 0 ELSE requests_used END,
    spend_used_usd = CASE WHEN _to = 'CANARY' AND r.state IN ('DISABLED','SHADOW') THEN 0 ELSE spend_used_usd END
  WHERE id = _id;
  PERFORM write_audit(r.organization_id, 'fabric_rollout.' || lower(_to), 'fabric_rollout', _id,
    jsonb_build_object('state', r.state, 'version', r.version), jsonb_build_object('state', _to, 'version', r.version + 1),
    jsonb_build_object('reason', _reason, 'evidence', _evidence, 'actor', _actor, 'automatic', _actor IS NULL));
  RETURN r.version + 1;
END $$;

-- Configuration edits only while the rollout carries no live traffic.
CREATE OR REPLACE FUNCTION public.fabric_rollout_configure(_id uuid, _expected_version integer, _config jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r fabric_rollouts;
BEGIN
  SELECT * INTO r FROM fabric_rollouts WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ROLLOUT_NOT_FOUND'; END IF;
  IF r.version <> _expected_version THEN RAISE EXCEPTION 'ROLLOUT_VERSION_CONFLICT'; END IF;
  IF r.state IN ('CANARY','EXPANDED') THEN RAISE EXCEPTION 'ROLLOUT_LIVE_PAUSE_FIRST'; END IF;
  UPDATE fabric_rollouts SET
    name = COALESCE(_config->>'name', name),
    allowed_target_ids = COALESCE(ARRAY(SELECT jsonb_array_elements_text(_config->'allowed_target_ids'))::uuid[], allowed_target_ids),
    traffic_percent = COALESCE((_config->>'traffic_percent')::int, traffic_percent),
    max_requests = COALESCE((_config->>'max_requests')::int, max_requests),
    max_spend_usd = COALESCE((_config->>'max_spend_usd')::numeric, max_spend_usd),
    window_hours = COALESCE((_config->>'window_hours')::int, window_hours),
    min_samples = COALESCE((_config->>'min_samples')::int, min_samples),
    max_failure_rate = COALESCE((_config->>'max_failure_rate')::numeric, max_failure_rate),
    max_fallback_rate = COALESCE((_config->>'max_fallback_rate')::numeric, max_fallback_rate),
    max_p95_latency_ms = COALESCE((_config->>'max_p95_latency_ms')::int, max_p95_latency_ms),
    max_avg_cost_usd = CASE WHEN _config ? 'max_avg_cost_usd' THEN (_config->>'max_avg_cost_usd')::numeric ELSE max_avg_cost_usd END,
    version = version + 1
  WHERE id = _id;
  RETURN r.version + 1;
END $$;

-- Atomic admission against the rollout's request and spend caps.
CREATE OR REPLACE FUNCTION public.fabric_rollout_admit(_id uuid, _version integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE fabric_rollouts SET requests_used = requests_used + 1
  WHERE id = _id AND version = _version AND state IN ('CANARY','EXPANDED') AND requests_used < max_requests AND spend_used_usd < max_spend_usd;
  RETURN FOUND;
END $$;
CREATE OR REPLACE FUNCTION public.fabric_rollout_settle(_id uuid, _cost numeric) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE fabric_rollouts SET spend_used_usd = spend_used_usd + GREATEST(COALESCE(_cost,0),0) WHERE id = _id;
$$;
REVOKE ALL ON FUNCTION public.fabric_rollout_transition(uuid,integer,text,text,jsonb,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fabric_rollout_configure(uuid,integer,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fabric_rollout_admit(uuid,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fabric_rollout_settle(uuid,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_rollout_transition(uuid,integer,text,text,jsonb,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fabric_rollout_configure(uuid,integer,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fabric_rollout_admit(uuid,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.fabric_rollout_settle(uuid,numeric) TO service_role;

ALTER TABLE public.routing_decisions ADD COLUMN rollout_id uuid REFERENCES public.fabric_rollouts(id) ON DELETE SET NULL;
ALTER TABLE public.routing_decisions ADD COLUMN rollout_version integer;
ALTER TABLE public.routing_decisions ADD COLUMN cutover_arm text CHECK (cutover_arm IS NULL OR cutover_arm IN ('V2','V3','SHADOW','REFUSED'));
CREATE INDEX routing_decisions_rollout ON public.routing_decisions (rollout_id, created_at DESC) WHERE rollout_id IS NOT NULL;
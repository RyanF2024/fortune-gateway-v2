CREATE TABLE public.governance_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  audit_event_id uuid NOT NULL UNIQUE,
  rule_kind text NOT NULL,
  rule_id uuid,
  action text NOT NULL,
  from_version integer,
  to_version integer,
  pending_request_ids uuid[] NOT NULL DEFAULT '{}',
  failed_task_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.governance_alerts TO authenticated;
GRANT ALL ON public.governance_alerts TO service_role;
ALTER TABLE public.governance_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read governance alerts" ON public.governance_alerts FOR SELECT TO authenticated
  USING (public.has_org_role(organization_id, 'ADMIN'));
CREATE INDEX governance_alerts_org_idx ON public.governance_alerts (organization_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.governance_alerts_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'governance alerts are append-only'; END $$;
CREATE TRIGGER governance_alerts_immutable BEFORE UPDATE OR DELETE ON public.governance_alerts FOR EACH ROW EXECUTE FUNCTION public.governance_alerts_immutable();

-- Runs automatically on every recorded rule change; only records linkage the canonical rows actually show.
CREATE OR REPLACE FUNCTION public.flag_rule_change_impact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pend uuid[] := '{}'; fail uuid[] := '{}';
  fv int := CASE WHEN jsonb_typeof(NEW.previous_state->'version') = 'number' THEN (NEW.previous_state->>'version')::int END;
  tv int := CASE WHEN jsonb_typeof(NEW.new_state->'version') = 'number' THEN (NEW.new_state->>'version')::int END;
BEGIN
  IF NEW.organization_id IS NULL OR NEW.entity_type NOT IN ('execution_policy','accept_policy','assure_policy','context_policy') THEN RETURN NEW; END IF;
  IF NEW.entity_type IN ('accept_policy','assure_policy') THEN
    -- Pending requests are judged against the current ACCEPT/ASSURE rules, so any org rule change can change their outcome.
    SELECT coalesce(array_agg(id), '{}') INTO pend FROM (SELECT id FROM accept_requests WHERE organization_id = NEW.organization_id
      AND status IN ('SUBMITTED','NEEDS_EVIDENCE','HUMAN_REVIEW') ORDER BY created_at DESC LIMIT 100) s;
  END IF;
  IF NEW.entity_type = 'execution_policy' AND NEW.entity_id IS NOT NULL THEN
    -- Failed runs in the last 7 days that were routed under this exact execution rule.
    SELECT coalesce(array_agg(id), '{}') INTO fail FROM (SELECT t.id FROM ai_tasks t WHERE t.organization_id = NEW.organization_id
      AND t.status IN ('FAILED','TIMEOUT') AND t.created_at >= now() - interval '7 days'
      AND (t.fabric_policy_id = NEW.entity_id OR EXISTS (SELECT 1 FROM routing_decisions r WHERE r.task_id = t.id AND r.execution_policy_id = NEW.entity_id))
      ORDER BY t.created_at DESC LIMIT 100) s;
  END IF;
  IF cardinality(pend) > 0 OR cardinality(fail) > 0 THEN
    INSERT INTO governance_alerts (organization_id, audit_event_id, rule_kind, rule_id, action, from_version, to_version, pending_request_ids, failed_task_ids)
    VALUES (NEW.organization_id, NEW.id, NEW.entity_type, NEW.entity_id, NEW.action, fv, tv, pend, fail) ON CONFLICT (audit_event_id) DO NOTHING;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'flag_rule_change_impact skipped: %', SQLERRM; RETURN NEW; -- monitoring must never block the rule change itself
END $$;
REVOKE EXECUTE ON FUNCTION public.flag_rule_change_impact() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER audit_events_rule_change_impact AFTER INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.flag_rule_change_impact();
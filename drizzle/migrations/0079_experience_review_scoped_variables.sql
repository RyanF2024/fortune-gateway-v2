CREATE OR REPLACE FUNCTION public.submit_run_accept_review(_task_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  t public.ai_tasks%ROWTYPE;
  v public.agent_versions%ROWTYPE;
  a public.assure_decisions%ROWTYPE;
  p public.accept_policies%ROWTYPE;
  r public.accept_requests%ROWTYPE;
  recorded_version_id uuid;
  review_risk text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('experience_accept:' || _task_id::text, 0));
  SELECT * INTO t FROM public.ai_tasks WHERE id = _task_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Run not found or access denied'; END IF;
  IF NOT public.has_org_role(t.organization_id, 'DEVELOPER') THEN RAISE EXCEPTION 'Developer rights are required'; END IF;
  BEGIN recorded_version_id := (t.metadata->>'agent_version_id')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'This run has no recorded agent version'; END;
  IF recorded_version_id IS NULL OR t.agent_id IS NULL THEN RAISE EXCEPTION 'This run has no recorded agent version'; END IF;
  SELECT * INTO v FROM public.agent_versions WHERE id = recorded_version_id AND agent_id = t.agent_id AND organization_id = t.organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recorded agent version is unavailable'; END IF;
  SELECT * INTO r FROM public.accept_requests WHERE source_task_id = _task_id;
  IF FOUND THEN RETURN jsonb_build_object('requestId', r.id, 'status', r.status, 'versionId', r.version_id, 'reused', true); END IF;
  SELECT * INTO a FROM public.assure_decisions WHERE version_id = v.id AND agent_id = t.agent_id AND organization_id = t.organization_id ORDER BY created_at DESC, id DESC LIMIT 1;
  IF NOT FOUND OR a.verdict <> 'APPROVE' THEN RAISE EXCEPTION 'An explicit ASSURE APPROVE for this exact version is required'; END IF;
  review_risk := CASE WHEN a.risk IN ('LOW','MEDIUM','HIGH','CRITICAL') THEN a.risk ELSE NULL END;
  IF review_risk IS NULL THEN RAISE EXCEPTION 'Assurance risk is unavailable or protected'; END IF;
  SELECT * INTO p FROM public.accept_policies WHERE organization_id = t.organization_id AND risk_class = review_risk AND status = 'ACTIVE' ORDER BY created_at DESC, id DESC LIMIT 1 FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active acceptance rule for this risk'; END IF;
  IF NOT ('SHADOW' = ANY(p.allowed_modes)) OR 'AGENT_CONFIGURATION' = ANY(p.prohibited_change_classes) THEN RAISE EXCEPTION 'The acceptance rule does not allow this shadow review'; END IF;
  IF a.assurance_level NOT IN ('A1','A2','A3','A4') OR a.assurance_level < p.minimum_assurance_level THEN RAISE EXCEPTION 'More assurance evidence is required by the acceptance rule'; END IF;
  IF a.created_at > now() OR a.created_at < now() - make_interval(hours => p.evidence_max_age_hours) THEN RAISE EXCEPTION 'Assurance evidence is stale'; END IF;
  IF EXISTS (SELECT 1 FROM public.accept_agent_limits WHERE agent_id = t.agent_id AND organization_id = t.organization_id AND (frozen OR NOT ('SHADOW' = ANY(allowed_modes)))) THEN RAISE EXCEPTION 'This agent is frozen or shadow review is not allowed'; END IF;
  INSERT INTO public.accept_requests(organization_id, agent_id, version_id, change_class, risk_class, deployment_mode, requested_traffic_percent, justification, requested_by, source_task_id, source_assure_decision_id)
  VALUES(t.organization_id, t.agent_id, v.id, 'AGENT_CONFIGURATION', review_risk, 'SHADOW', 0, 'Experience Fabric review of the exact recorded run version; submission only, no execution or approval.', auth.uid(), t.id, a.id) RETURNING * INTO r;
  RETURN jsonb_build_object('requestId', r.id, 'status', r.status, 'versionId', r.version_id, 'reused', false);
END $$;
REVOKE ALL ON FUNCTION public.submit_run_accept_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_run_accept_review(uuid) TO authenticated;
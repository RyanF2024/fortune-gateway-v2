ALTER TABLE public.acceptance_policies ADD COLUMN eli_outcome_criteria jsonb NOT NULL DEFAULT '[]'::jsonb;
COMMENT ON COLUMN public.acceptance_policies.eli_outcome_criteria IS 'Append-only ELI outcome requirements; no release authority.';
CREATE FUNCTION public.eli_criteria_history_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE old_length integer; new_length integer;
BEGIN
 IF TG_OP='UPDATE' AND NEW.eli_outcome_criteria=OLD.eli_outcome_criteria THEN RETURN NEW; END IF;
 IF jsonb_typeof(NEW.eli_outcome_criteria) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Criteria history must be an array'; END IF;
 old_length:=CASE WHEN TG_OP='INSERT' THEN 0 ELSE jsonb_array_length(OLD.eli_outcome_criteria) END; new_length:=jsonb_array_length(NEW.eli_outcome_criteria);
 IF TG_OP='INSERT' AND new_length=0 THEN RETURN NEW; END IF;
 IF new_length<>old_length+1 OR new_length>50 OR (NEW.eli_outcome_criteria->old_length->>'version')::integer<>new_length THEN RAISE EXCEPTION 'Append exactly one new criteria version'; END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM generate_series(0,old_length-1) i WHERE NEW.eli_outcome_criteria->i IS DISTINCT FROM OLD.eli_outcome_criteria->i) THEN RAISE EXCEPTION 'Previous criteria versions are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER eli_criteria_history_guard BEFORE INSERT OR UPDATE ON public.acceptance_policies FOR EACH ROW EXECUTE FUNCTION public.eli_criteria_history_guard();
REVOKE ALL ON FUNCTION public.eli_criteria_history_guard() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.eli_candidate_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE b public.agent_versions; item jsonb; criteria jsonb; v integer; minimum integer;
BEGIN
 IF TG_OP='UPDATE' AND OLD.eli_metadata IS NOT NULL AND (NEW.eli_metadata IS DISTINCT FROM OLD.eli_metadata OR NEW.proposal IS DISTINCT FROM OLD.proposal OR NEW.base_version_id IS DISTINCT FROM OLD.base_version_id OR NEW.agent_id IS DISTINCT FROM OLD.agent_id OR NEW.organization_id IS DISTINCT FROM OLD.organization_id) THEN RAISE EXCEPTION 'ELI evidence and scope are immutable'; END IF;
 IF TG_OP='UPDATE' AND OLD.eli_metadata IS NULL AND NEW.eli_metadata IS NOT NULL THEN RAISE EXCEPTION 'ELI evidence must be established on creation'; END IF;
 IF NEW.eli_metadata IS NULL THEN RETURN NEW; END IF;
 IF NEW.status NOT IN ('PROPOSED','WITHDRAWN') OR NEW.saved_version_id IS NOT NULL THEN RAISE EXCEPTION 'ELI advisory candidates cannot become executable versions'; END IF;
 v:=(NEW.eli_metadata->>'version')::integer; minimum:=CASE WHEN v=1 THEN 2 ELSE 1 END;
 IF v IS NULL OR v NOT IN (1,2) OR NOT (NEW.eli_metadata @> '{"risk":"HIGH","validation":"INCONCLUSIVE","production_application":false}'::jsonb) OR jsonb_typeof(NEW.eli_metadata->'task_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.eli_metadata->'task_ids') < minimum OR jsonb_array_length(NEW.eli_metadata->'task_ids')>100 OR length(NEW.eli_metadata->>'detection_key') IS DISTINCT FROM 64 THEN RAISE EXCEPTION 'Unsupported ELI contract'; END IF;
 IF v=1 AND NEW.eli_metadata->>'type' IS DISTINCT FROM 'DUPLICATE_WORK_ELIMINATION' THEN RAISE EXCEPTION 'Unsupported ELI type'; END IF;
 IF v=2 THEN
  IF NEW.eli_metadata->>'type' IS NULL OR NEW.eli_metadata->>'type' NOT IN ('TOKEN_SAVINGS','MODEL_SWITCH','AGENT_VERSION') THEN RAISE EXCEPTION 'Unsupported ELI recommendation type'; END IF;
  SELECT p.eli_outcome_criteria->((NEW.eli_metadata->>'criteria_version')::integer-1) INTO criteria FROM public.acceptance_policies p WHERE p.agent_id=NEW.agent_id AND p.organization_id=NEW.organization_id;
  IF criteria IS NULL OR criteria->'criteria' IS DISTINCT FROM NEW.eli_metadata->'criteria' THEN RAISE EXCEPTION 'Recommendation criteria must match an immutable policy version'; END IF;
 END IF;
 SELECT * INTO b FROM public.agent_versions WHERE id=NEW.base_version_id;
 IF NOT FOUND OR b.organization_id IS DISTINCT FROM NEW.organization_id OR b.agent_id IS DISTINCT FROM NEW.agent_id THEN RAISE EXCEPTION 'ELI base scope mismatch'; END IF;
 IF NEW.proposal IS DISTINCT FROM jsonb_build_object('system_prompt',b.system_prompt,'model_identifier',b.model_identifier,'reasoning_effort',b.reasoning_effort,'cache_enabled',b.cache_enabled) THEN RAISE EXCEPTION 'ELI executable proposal must preserve current behaviour'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(NEW.eli_metadata->'task_ids') LOOP
 IF NOT EXISTS(SELECT 1 FROM public.ai_tasks t WHERE t.id=(item#>>'{}')::uuid AND t.organization_id=NEW.organization_id AND t.agent_id=NEW.agent_id AND t.metadata->>'agent_version_id'=NEW.base_version_id::text) THEN RAISE EXCEPTION 'ELI task evidence scope mismatch'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
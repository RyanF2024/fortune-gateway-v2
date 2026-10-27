ALTER TABLE public.improvement_candidates ADD COLUMN eli_metadata jsonb;
COMMENT ON COLUMN public.improvement_candidates.eli_metadata IS 'Versioned ELI advisory evidence; no executable optimisation authority. No raw input or private Context evidence.';
ALTER TABLE public.improvement_candidates DROP CONSTRAINT improvement_candidates_status_check;
ALTER TABLE public.improvement_candidates ADD CONSTRAINT improvement_candidates_status_check CHECK (status IN ('PROPOSED','SCREEN_PASSED','SCREEN_FAILED','TESTED','ACCEPTED','REJECTED','SAVED_AS_VERSION','WITHDRAWN'));
CREATE UNIQUE INDEX improvement_candidates_eli_detection_idx ON public.improvement_candidates (organization_id, (eli_metadata->>'detection_key')) WHERE eli_metadata IS NOT NULL;
CREATE OR REPLACE FUNCTION public.eli_candidate_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE b public.agent_versions; item jsonb;
BEGIN
 IF TG_OP='UPDATE' AND OLD.eli_metadata IS NOT NULL AND (NEW.eli_metadata IS DISTINCT FROM OLD.eli_metadata OR NEW.proposal IS DISTINCT FROM OLD.proposal OR NEW.base_version_id IS DISTINCT FROM OLD.base_version_id OR NEW.agent_id IS DISTINCT FROM OLD.agent_id OR NEW.organization_id IS DISTINCT FROM OLD.organization_id) THEN RAISE EXCEPTION 'ELI evidence and scope are immutable'; END IF;
 IF TG_OP='UPDATE' AND OLD.eli_metadata IS NULL AND NEW.eli_metadata IS NOT NULL THEN RAISE EXCEPTION 'ELI evidence must be established on creation'; END IF;
 IF NEW.eli_metadata IS NULL THEN RETURN NEW; END IF;
 IF NEW.status NOT IN ('PROPOSED','WITHDRAWN') OR NEW.saved_version_id IS NOT NULL THEN RAISE EXCEPTION 'ELI advisory candidates cannot become executable versions'; END IF;
 IF NOT (NEW.eli_metadata @> '{"version":1,"type":"DUPLICATE_WORK_ELIMINATION","risk":"HIGH","validation":"INCONCLUSIVE","production_application":false}'::jsonb) OR jsonb_typeof(NEW.eli_metadata->'task_ids') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.eli_metadata->'task_ids') < 2 OR jsonb_array_length(NEW.eli_metadata->'task_ids') > 100 OR length(NEW.eli_metadata->>'detection_key') IS DISTINCT FROM 64 THEN RAISE EXCEPTION 'Unsupported ELI contract'; END IF;
 SELECT * INTO b FROM public.agent_versions WHERE id=NEW.base_version_id;
 IF NOT FOUND OR b.organization_id IS DISTINCT FROM NEW.organization_id OR b.agent_id IS DISTINCT FROM NEW.agent_id THEN RAISE EXCEPTION 'ELI base scope mismatch'; END IF;
 IF NEW.proposal IS DISTINCT FROM jsonb_build_object('system_prompt',b.system_prompt,'model_identifier',b.model_identifier,'reasoning_effort',b.reasoning_effort,'cache_enabled',b.cache_enabled) THEN RAISE EXCEPTION 'ELI proposal must preserve current behaviour'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(NEW.eli_metadata->'task_ids') LOOP
 IF NOT EXISTS(SELECT 1 FROM public.ai_tasks t WHERE t.id=(item#>>'{}')::uuid AND t.organization_id=NEW.organization_id AND t.agent_id=NEW.agent_id AND t.metadata->>'agent_version_id'=NEW.base_version_id::text) THEN RAISE EXCEPTION 'ELI task evidence scope mismatch'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER eli_candidate_boundary BEFORE INSERT OR UPDATE ON public.improvement_candidates FOR EACH ROW EXECUTE FUNCTION public.eli_candidate_boundary();
CREATE OR REPLACE FUNCTION public.eli_replay_boundary() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.improvement_candidates WHERE id=NEW.candidate_id AND eli_metadata IS NOT NULL) THEN RAISE EXCEPTION 'ELI inference experiments are unavailable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER eli_replay_boundary BEFORE INSERT OR UPDATE ON public.replay_experiments FOR EACH ROW EXECUTE FUNCTION public.eli_replay_boundary();
GRANT SELECT ON public.improvement_candidates TO authenticated;
GRANT ALL ON public.improvement_candidates TO service_role;
REVOKE INSERT,UPDATE,DELETE ON public.improvement_candidates FROM anon,authenticated;
REVOKE ALL ON FUNCTION public.eli_candidate_boundary() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.eli_replay_boundary() FROM PUBLIC,anon,authenticated;
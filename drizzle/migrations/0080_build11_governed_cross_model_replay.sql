-- Build 11: executable candidates derived from (never mutating) ELI advice; exact-version replay; pre-send reservation; single-send claims; replay-bound outcome evidence.
ALTER TABLE public.improvement_candidates ADD COLUMN eli_source_candidate_id uuid REFERENCES public.improvement_candidates(id);
ALTER TABLE public.improvement_candidates ADD COLUMN criteria_version integer;
COMMENT ON COLUMN public.improvement_candidates.eli_source_candidate_id IS 'Advisory ELI recommendation this executable candidate was derived from; the source stays immutable and non-executable.';

CREATE OR REPLACE FUNCTION public.eli_derived_candidate_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE s public.improvement_candidates; crit jsonb;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.eli_source_candidate_id IS DISTINCT FROM OLD.eli_source_candidate_id OR NEW.criteria_version IS DISTINCT FROM OLD.criteria_version) THEN RAISE EXCEPTION 'Derivation bindings are immutable'; END IF;
 IF NEW.eli_source_candidate_id IS NULL THEN RETURN NEW; END IF;
 IF NEW.eli_metadata IS NOT NULL THEN RAISE EXCEPTION 'A derived candidate cannot itself be advisory'; END IF;
 SELECT * INTO s FROM public.improvement_candidates WHERE id=NEW.eli_source_candidate_id;
 IF NOT FOUND OR s.eli_metadata IS NULL OR s.organization_id<>NEW.organization_id OR s.agent_id<>NEW.agent_id OR s.base_version_id<>NEW.base_version_id THEN RAISE EXCEPTION 'Derived candidate must match its ELI source scope'; END IF;
 IF NEW.criteria_version IS NULL THEN RAISE EXCEPTION 'Derived candidates need an exact criteria version'; END IF;
 SELECT p.eli_outcome_criteria->(NEW.criteria_version-1) INTO crit FROM public.acceptance_policies p WHERE p.agent_id=NEW.agent_id AND p.organization_id=NEW.organization_id;
 IF crit IS NULL THEN RAISE EXCEPTION 'Criteria version not found'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.eli_derived_candidate_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER eli_derived_candidate_guard BEFORE INSERT OR UPDATE ON public.improvement_candidates FOR EACH ROW EXECUTE FUNCTION public.eli_derived_candidate_guard();
CREATE UNIQUE INDEX improvement_candidates_one_derivation_idx ON public.improvement_candidates(eli_source_candidate_id) WHERE eli_source_candidate_id IS NOT NULL;

ALTER TABLE public.replay_experiments ADD COLUMN sample_scope text NOT NULL DEFAULT 'AGENT_RECENT' CHECK (sample_scope IN ('AGENT_RECENT','EXACT_BASELINE_VERSION'));
ALTER TABLE public.replay_experiments ADD COLUMN reserved_usd numeric NOT NULL DEFAULT 0 CHECK (reserved_usd >= 0);
ALTER TABLE public.replay_experiments ADD COLUMN unknown_exposure_usd numeric NOT NULL DEFAULT 0 CHECK (unknown_exposure_usd >= 0);

CREATE TABLE public.replay_send_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id),
  experiment_id uuid NOT NULL REFERENCES public.replay_experiments(id),
  source_task_id uuid NOT NULL,
  arm text NOT NULL CHECK (arm IN ('BASELINE','CANDIDATE')),
  reserved_usd numeric NOT NULL CHECK (reserved_usd > 0),
  status text NOT NULL DEFAULT 'CLAIMED' CHECK (status IN ('CLAIMED','SETTLED','UNKNOWN_COST')),
  settled_cost_usd numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  UNIQUE (experiment_id, source_task_id, arm)
);
GRANT SELECT ON public.replay_send_claims TO authenticated;
GRANT ALL ON public.replay_send_claims TO service_role;
ALTER TABLE public.replay_send_claims ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read replay claims" ON public.replay_send_claims FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

-- Reserve worst-case spend under a row lock before any provider call; one claim per experiment/task/arm.
CREATE OR REPLACE FUNCTION public.replay_claim_send(_experiment uuid, _task uuid, _arm text, _estimate numeric) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.replay_experiments; n integer;
BEGIN
 IF _estimate IS NULL OR _estimate <= 0 THEN RAISE EXCEPTION 'A positive worst-case estimate is required'; END IF;
 SELECT * INTO e FROM public.replay_experiments WHERE id=_experiment FOR UPDATE;
 IF NOT FOUND OR e.status <> 'RUNNING' OR NOT (_task = ANY(e.source_task_ids)) THEN RETURN false; END IF;
 IF e.spent_usd + e.reserved_usd + e.unknown_exposure_usd + _estimate > e.cost_cap_usd THEN RETURN false; END IF;
 INSERT INTO public.replay_send_claims(organization_id, experiment_id, source_task_id, arm, reserved_usd) VALUES (e.organization_id, e.id, _task, _arm, _estimate) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n = 0 THEN RETURN false; END IF;
 UPDATE public.replay_experiments SET reserved_usd = reserved_usd + _estimate WHERE id=e.id;
 RETURN true;
END $$;
-- Known cost replaces the reservation; unknown cost keeps the full reservation as permanent exposure.
CREATE OR REPLACE FUNCTION public.replay_settle_send(_experiment uuid, _task uuid, _arm text, _cost numeric) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.replay_send_claims;
BEGIN
 PERFORM 1 FROM public.replay_experiments WHERE id=_experiment FOR UPDATE;
 SELECT * INTO c FROM public.replay_send_claims WHERE experiment_id=_experiment AND source_task_id=_task AND arm=_arm FOR UPDATE;
 IF NOT FOUND OR c.status <> 'CLAIMED' THEN RETURN; END IF;
 IF _cost IS NULL OR _cost < 0 THEN
   UPDATE public.replay_send_claims SET status='UNKNOWN_COST', settled_at=now() WHERE id=c.id;
   UPDATE public.replay_experiments SET reserved_usd=greatest(0,reserved_usd-c.reserved_usd), unknown_exposure_usd=unknown_exposure_usd+c.reserved_usd WHERE id=_experiment;
 ELSE
   UPDATE public.replay_send_claims SET status='SETTLED', settled_cost_usd=_cost, settled_at=now() WHERE id=c.id;
   UPDATE public.replay_experiments SET reserved_usd=greatest(0,reserved_usd-c.reserved_usd), spent_usd=spent_usd+_cost WHERE id=_experiment;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.replay_claim_send(uuid,uuid,text,numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.replay_settle_send(uuid,uuid,text,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replay_claim_send(uuid,uuid,text,numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.replay_settle_send(uuid,uuid,text,numeric) TO service_role;

CREATE TABLE public.replay_outcome_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id),
  experiment_id uuid NOT NULL REFERENCES public.replay_experiments(id),
  replay_run_id uuid NOT NULL REFERENCES public.replay_runs(id),
  definition_key text NOT NULL CHECK (definition_key IN ('technical','fulfilment')),
  definition_version integer NOT NULL DEFAULT 1,
  criteria_version integer,
  method text NOT NULL CHECK (method IN ('DETERMINISTIC','HUMAN')),
  status text NOT NULL CHECK (status IN ('COMPLETED','NOT_EVALUATED')),
  conclusion text CHECK (conclusion IN ('PASS','FAIL')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status='COMPLETED') = (conclusion IS NOT NULL)),
  UNIQUE (replay_run_id, definition_key, definition_version)
);
GRANT SELECT ON public.replay_outcome_evaluations TO authenticated;
GRANT ALL ON public.replay_outcome_evaluations TO service_role;
ALTER TABLE public.replay_outcome_evaluations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read replay outcomes" ON public.replay_outcome_evaluations FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE OR REPLACE FUNCTION public.replay_outcome_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE r public.replay_runs;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Replay outcome evidence is append-only'; END IF;
 SELECT * INTO r FROM public.replay_runs WHERE id=NEW.replay_run_id;
 IF NOT FOUND OR r.experiment_id<>NEW.experiment_id OR r.organization_id<>NEW.organization_id THEN RAISE EXCEPTION 'Replay outcome scope mismatch'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.replay_outcome_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER replay_outcome_guard BEFORE INSERT OR UPDATE OR DELETE ON public.replay_outcome_evaluations FOR EACH ROW EXECUTE FUNCTION public.replay_outcome_guard();
CREATE TRIGGER replay_claims_audit AFTER INSERT OR UPDATE ON public.replay_send_claims FOR EACH ROW EXECUTE FUNCTION public.audit_row();
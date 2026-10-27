CREATE OR REPLACE FUNCTION public.replay_outcome_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE r public.replay_runs; e public.replay_experiments; c public.improvement_candidates;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Replay outcome evidence is append-only'; END IF;
 SELECT * INTO r FROM public.replay_runs WHERE id=NEW.replay_run_id;
 IF NOT FOUND OR r.experiment_id<>NEW.experiment_id OR r.organization_id<>NEW.organization_id THEN RAISE EXCEPTION 'Replay outcome scope mismatch'; END IF;
 IF NEW.definition_key='fulfilment' AND NEW.status='COMPLETED' THEN
  SELECT * INTO e FROM public.replay_experiments WHERE id=NEW.experiment_id;
  SELECT * INTO c FROM public.improvement_candidates WHERE id=e.candidate_id;
  IF NEW.method<>'HUMAN' OR NEW.created_by IS NULL OR NEW.definition_version<>2 THEN RAISE EXCEPTION 'Fulfilment conclusions need a named human reviewer'; END IF;
  IF e.status<>'COMPLETED' OR r.status<>'COMPLETED' THEN RAISE EXCEPTION 'Only completed answers of a finished replay can be reviewed'; END IF;
  IF c.criteria_version IS NULL OR NEW.criteria_version IS DISTINCT FROM c.criteria_version THEN RAISE EXCEPTION 'Review must use the candidate''s exact criteria version'; END IF;
  IF NEW.created_by = c.created_by OR NEW.created_by = e.created_by THEN RAISE EXCEPTION 'The proposer or replay starter cannot judge this replay'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.replay_outcome_guard() FROM PUBLIC, anon, authenticated;
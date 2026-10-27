CREATE TABLE public.outcome_evaluations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 task_id uuid NOT NULL REFERENCES public.ai_tasks(id) ON DELETE CASCADE,
 execution_id uuid REFERENCES public.ai_executions(id) ON DELETE CASCADE,
 definition_key text NOT NULL,
 definition_version integer NOT NULL CHECK (definition_version > 0),
 method text NOT NULL CHECK (method IN ('DETERMINISTIC','HUMAN','MODEL_ASSISTED')),
 status text NOT NULL CHECK (status IN ('COMPLETED','FAILED','SKIPPED')),
 conclusion text CHECK (conclusion IN ('PASS','FAIL','PARTIAL','INCONCLUSIVE','NOT_APPLICABLE')),
 dimensions jsonb NOT NULL DEFAULT '[]'::jsonb,
 provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
 idempotency_key text NOT NULL,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organization_id, idempotency_key),
 CHECK (status = 'COMPLETED' OR conclusion IS NULL)
);
CREATE INDEX outcome_evaluations_task_idx ON public.outcome_evaluations(task_id, created_at);
GRANT SELECT, INSERT ON public.outcome_evaluations TO authenticated;
GRANT ALL ON public.outcome_evaluations TO service_role;
ALTER TABLE public.outcome_evaluations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read outcome evaluations" ON public.outcome_evaluations FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "developers record outcome evaluations" ON public.outcome_evaluations FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id,'DEVELOPER') AND created_by = auth.uid() AND method <> 'MODEL_ASSISTED');
CREATE OR REPLACE FUNCTION public.outcome_evaluation_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ai_tasks WHERE id=NEW.task_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'OUTCOME_TASK_SCOPE'; END IF;
 IF NEW.execution_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ai_executions WHERE id=NEW.execution_id AND task_id=NEW.task_id) THEN RAISE EXCEPTION 'OUTCOME_ATTEMPT_SCOPE'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.outcome_evaluation_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.execution_events(organization_id,task_id,execution_id,event_type,sequence_number,payload,producer,schema_version)
 VALUES (NEW.organization_id,NEW.task_id,NEW.execution_id,'OUTCOME_EVALUATED',0,jsonb_build_object('status',NEW.status,'code',NEW.conclusion,'stage',NEW.definition_key||'@'||NEW.definition_version),'outcome',1);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.outcome_evaluation_guard(), public.outcome_evaluation_event() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER outcome_evaluations_guard BEFORE INSERT ON public.outcome_evaluations FOR EACH ROW EXECUTE FUNCTION public.outcome_evaluation_guard();
CREATE TRIGGER outcome_evaluations_event AFTER INSERT ON public.outcome_evaluations FOR EACH ROW EXECUTE FUNCTION public.outcome_evaluation_event();
CREATE TRIGGER outcome_evaluations_immutable BEFORE UPDATE OR DELETE ON public.outcome_evaluations FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
COMMENT ON TABLE public.outcome_evaluations IS 'Append-only evaluation evidence per task/attempt. Status (did the check run) is separate from conclusion. Never authorises routing or permissions.';
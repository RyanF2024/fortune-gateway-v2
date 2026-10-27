CREATE FUNCTION public.feedback_outcome_reporting() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.ai_tasks; attempt uuid; tech text; human text; nonempty boolean;
BEGIN
 SELECT * INTO t FROM public.ai_tasks WHERE id=NEW.task_id AND organization_id=NEW.organization_id;
 IF NOT FOUND OR NEW.agent_id IS DISTINCT FROM t.agent_id THEN RAISE EXCEPTION 'FEEDBACK_TASK_SCOPE'; END IF;
 IF NEW.agent_version_id IS NOT NULL AND NEW.agent_version_id::text IS DISTINCT FROM t.metadata->>'agent_version_id' THEN RAISE EXCEPTION 'FEEDBACK_VERSION_SCOPE'; END IF;
 IF t.status NOT IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED') THEN RETURN NEW; END IF;
 SELECT id INTO attempt FROM public.ai_executions WHERE task_id=t.id ORDER BY attempt_number DESC, id LIMIT 1;
 nonempty:=EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.output)='array' THEN t.output ELSE '[]'::jsonb END) x WHERE jsonb_typeof(x->'content')='string' AND length(trim(x->>'content'))>0);
 tech:=CASE WHEN t.status='CANCELLED' THEN 'NOT_APPLICABLE' WHEN t.status='COMPLETED' AND nonempty THEN 'PASS' ELSE 'FAIL' END;
 INSERT INTO public.outcome_evaluations(organization_id,task_id,execution_id,definition_key,definition_version,method,status,conclusion,dimensions,provenance,idempotency_key,created_by)
 VALUES(t.organization_id,t.id,attempt,'technical',1,'DETERMINISTIC','COMPLETED',tech,
 jsonb_build_array(jsonb_build_object('dimension','technical_correctness','result',tech,'critical',tech<>'NOT_APPLICABLE','note','Canonical task status and non-empty output check.')),
 jsonb_build_object('source','ai_tasks','task_status',t.status),'technical@1:'||t.id||':'||t.status,NEW.created_by)
 ON CONFLICT(organization_id,idempotency_key) DO NOTHING;
 human:=CASE WHEN NEW.rating=1 THEN 'PASS' ELSE 'FAIL' END;
 INSERT INTO public.outcome_evaluations(organization_id,task_id,execution_id,definition_key,definition_version,method,status,conclusion,dimensions,provenance,idempotency_key,created_by)
 VALUES(t.organization_id,t.id,attempt,'human_feedback',2,'HUMAN','COMPLETED',human,
 jsonb_build_array(jsonb_build_object('dimension','task_fulfilment','result',human,'critical',true,'note',CASE WHEN NEW.rating=1 THEN 'Human thumbs up.' ELSE 'Human thumbs down.' END)),
 jsonb_build_object('source','run_feedback','feedback_id',NEW.id,'scale','BINARY_UP_DOWN'),'human_feedback@2:'||NEW.id,NEW.created_by)
 ON CONFLICT(organization_id,idempotency_key) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.feedback_outcome_reporting() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER feedback_outcome_reporting AFTER INSERT ON public.run_feedback FOR EACH ROW EXECUTE FUNCTION public.feedback_outcome_reporting();
COMMENT ON FUNCTION public.feedback_outcome_reporting() IS 'Atomically records append-only canonical outcome evidence for genuine terminal-task binary feedback. Reporting only: never changes invoices, charges, refunds, reservations or execution authority.';
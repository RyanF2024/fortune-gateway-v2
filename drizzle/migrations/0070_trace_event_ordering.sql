ALTER TABLE public.execution_events ADD COLUMN IF NOT EXISTS schema_version integer NOT NULL DEFAULT 1;
ALTER TABLE public.execution_events ADD COLUMN IF NOT EXISTS producer text NOT NULL DEFAULT 'legacy';
COMMENT ON COLUMN public.execution_events.producer IS 'Trusted producer: runtime, cancel_api, context_trigger, or legacy (pre-Build 06 rows).';
CREATE OR REPLACE FUNCTION public.execution_event_sequence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record;
BEGIN
 SELECT organization_id, trace_id INTO t FROM public.ai_tasks WHERE id=NEW.task_id;
 IF NOT FOUND OR t.organization_id<>NEW.organization_id THEN RAISE EXCEPTION 'TRACE_TASK_SCOPE'; END IF;
 IF NEW.execution_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ai_executions WHERE id=NEW.execution_id AND task_id=NEW.task_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'TRACE_ATTEMPT_SCOPE'; END IF;
 IF NEW.producer='legacy' THEN NEW.producer := CASE WHEN NEW.event_type='CONTEXT_ASSEMBLY_RECORDED' THEN 'context_trigger' ELSE 'runtime' END; END IF;
 NEW.trace_id := COALESCE(NEW.trace_id, t.trace_id);
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.task_id::text,5));
 NEW.sequence_number := COALESCE((SELECT max(sequence_number) FROM public.execution_events WHERE task_id=NEW.task_id),0)+1;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.execution_event_sequence() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS execution_events_sequence ON public.execution_events;
CREATE TRIGGER execution_events_sequence BEFORE INSERT ON public.execution_events FOR EACH ROW EXECUTE FUNCTION public.execution_event_sequence();
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.execution_events FROM anon, authenticated;
REVOKE ALL ON public.execution_events FROM anon;
GRANT SELECT ON public.execution_events TO authenticated;
GRANT ALL ON public.execution_events TO service_role;
CREATE OR REPLACE FUNCTION public.fabric_invalidate_transport() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE row_old jsonb; row_new jsonb; affected uuid;
BEGIN
 IF TG_OP<>'INSERT' THEN row_old:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN row_new:=to_jsonb(NEW); END IF;
 -- Idempotent re-registration (upsert with identical values) is not a setup change.
 IF TG_OP='UPDATE' AND (row_old-'updated_at'-'created_at')=(row_new-'updated_at'-'created_at') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='compute_nodes' AND TG_OP='UPDATE' AND (row_old-'updated_at'-'last_heartbeat_at'-'status')=(row_new-'updated_at'-'last_heartbeat_at'-'status') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='execution_targets' AND TG_OP='UPDATE' AND (row_old-'updated_at'-'readiness_status'-'readiness_reasons'-'readiness_checked_at')=(row_new-'updated_at'-'readiness_status'-'readiness_reasons'-'readiness_checked_at') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='models' AND TG_OP='UPDATE' AND (row_old-'updated_at'-'availability'-'availability_checked_at')=(row_new-'updated_at'-'availability'-'availability_checked_at') THEN RETURN NEW; END IF;
 affected:=coalesce((row_new->>'id')::uuid,(row_old->>'id')::uuid);
 UPDATE public.execution_transports tr SET revoked_at=now(), validated_at=NULL, verified_capabilities='{}', validation_error='SETUP_CHANGED'
 WHERE tr.revoked_at IS NULL AND EXISTS(SELECT 1 FROM public.execution_targets t WHERE t.id=tr.target_id AND (
 (TG_TABLE_NAME='execution_targets' AND t.id=affected) OR
 (TG_TABLE_NAME='compute_nodes' AND t.compute_node_id=affected) OR
 (TG_TABLE_NAME='runtimes' AND t.runtime_id=affected) OR
 (TG_TABLE_NAME='models' AND t.model_id=affected) OR
 (TG_TABLE_NAME='node_runtimes' AND (t.compute_node_id=coalesce((row_new->>'node_id')::uuid,(row_old->>'node_id')::uuid) OR t.runtime_id=coalesce((row_new->>'runtime_id')::uuid,(row_old->>'runtime_id')::uuid))) OR
 (TG_TABLE_NAME='runtime_models' AND (t.runtime_id=coalesce((row_new->>'runtime_id')::uuid,(row_old->>'runtime_id')::uuid) OR t.model_id=coalesce((row_new->>'model_id')::uuid,(row_old->>'model_id')::uuid)))
 ));
 RETURN coalesce(NEW,OLD);
END $$;
REVOKE ALL ON FUNCTION public.fabric_invalidate_transport() FROM PUBLIC,anon,authenticated;
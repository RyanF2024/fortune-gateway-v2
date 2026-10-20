CREATE OR REPLACE FUNCTION public.fabric_secret_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE entity uuid; before_row jsonb; after_row jsonb;
BEGIN
 IF TG_TABLE_NAME='execution_transports' THEN entity:=NEW.target_id; ELSE entity:=NEW.id; END IF;
 IF TG_OP='UPDATE' THEN before_row:=to_jsonb(OLD)-'endpoint_secret'-'token_hash'; END IF;
 after_row:=to_jsonb(NEW)-'endpoint_secret'-'token_hash';
 PERFORM public.write_audit(NEW.organization_id, TG_TABLE_NAME||'.'||lower(TG_OP), TG_TABLE_NAME, entity, before_row, after_row);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fabric_secret_audit() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER fabric_transports_audit AFTER INSERT OR UPDATE ON public.execution_transports FOR EACH ROW EXECUTE FUNCTION public.fabric_secret_audit();
CREATE TRIGGER fabric_credentials_audit AFTER INSERT OR UPDATE OF revoked_at ON public.node_credentials FOR EACH ROW EXECUTE FUNCTION public.fabric_secret_audit();

CREATE OR REPLACE FUNCTION public.fabric_invalidate_transport() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE row_old jsonb; row_new jsonb; affected uuid;
BEGIN
 IF TG_OP<>'INSERT' THEN row_old:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN row_new:=to_jsonb(NEW); END IF;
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
CREATE TRIGGER fabric_target_invalidation AFTER UPDATE ON public.execution_targets FOR EACH ROW EXECUTE FUNCTION public.fabric_invalidate_transport();
CREATE TRIGGER fabric_node_invalidation AFTER UPDATE ON public.compute_nodes FOR EACH ROW EXECUTE FUNCTION public.fabric_invalidate_transport();
CREATE TRIGGER fabric_runtime_invalidation AFTER UPDATE ON public.runtimes FOR EACH ROW EXECUTE FUNCTION public.fabric_invalidate_transport();
CREATE TRIGGER fabric_model_invalidation AFTER UPDATE ON public.models FOR EACH ROW EXECUTE FUNCTION public.fabric_invalidate_transport();
CREATE TRIGGER fabric_node_link_invalidation AFTER INSERT OR UPDATE OR DELETE ON public.node_runtimes FOR EACH ROW EXECUTE FUNCTION public.fabric_invalidate_transport();
CREATE TRIGGER fabric_model_link_invalidation AFTER INSERT OR UPDATE OR DELETE ON public.runtime_models FOR EACH ROW EXECUTE FUNCTION public.fabric_invalidate_transport();

CREATE OR REPLACE FUNCTION public.fabric_valid_permit(_org uuid,_agent uuid,_version uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.accept_permits;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service only'; END IF;
 FOR p IN SELECT * FROM public.accept_permits WHERE organization_id=_org AND agent_id=_agent AND version_id=_version AND revoked_at IS NULL AND expires_at>now() AND used_at IS NOT NULL AND used_for='FULL' AND deployment_mode='FULL' AND max_traffic_percent=100 LOOP
 IF p.manifest_hash IS NOT NULL AND p.signature=public.accept_sign(public.accept_permit_payload(p)) AND EXISTS(SELECT 1 FROM public.accept_requests r WHERE r.id=p.request_id AND r.status='APPROVED' AND r.latest_decision_id=p.decision_id) THEN RETURN p.id; END IF;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.fabric_valid_permit(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_valid_permit(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fabric_node_heartbeat(_node uuid,_hash text,_status text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.node_credentials; n public.compute_nodes; seen timestamptz:=now();
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service only'; END IF;
 IF _status NOT IN ('ONLINE','DEGRADED','OFFLINE') THEN RETURN NULL; END IF;
 SELECT * INTO c FROM public.node_credentials WHERE token_hash=_hash AND node_id=_node AND revoked_at IS NULL AND expires_at>seen FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO n FROM public.compute_nodes WHERE id=_node AND organization_id=c.organization_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO public.node_health(node_id,status,observed_at,metadata) VALUES(n.id,_status,seen,jsonb_build_object('credential_id',c.id,'identity_verified',true));
 UPDATE public.node_credentials SET last_verified_at=seen,last_status=_status WHERE id=c.id;
 UPDATE public.compute_nodes SET last_heartbeat_at=seen,status=CASE WHEN status IN ('DISABLED','MAINTENANCE') THEN status ELSE _status END WHERE id=n.id;
 RETURN jsonb_build_object('object','heartbeat','node_id',n.id,'status',CASE WHEN n.status IN ('DISABLED','MAINTENANCE') THEN n.status ELSE _status END,'observed_at',seen,'identity_verified',true);
END $$;
REVOKE ALL ON FUNCTION public.fabric_node_heartbeat(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_node_heartbeat(uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.fabric_record_validation(_target uuid,_snapshot text,_approved_at timestamptz,_ok boolean,_error text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service only'; END IF;
 UPDATE public.execution_transports SET validated_at=CASE WHEN _ok THEN now() ELSE NULL END, verified_capabilities=CASE WHEN _ok THEN ARRAY['TEXT_GENERATION'] ELSE '{}'::text[] END,validation_error=CASE WHEN _ok THEN NULL ELSE _error END
 WHERE target_id=_target AND target_snapshot=_snapshot AND approved_at=_approved_at AND revoked_at IS NULL;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.fabric_record_validation(uuid,text,timestamptz,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_record_validation(uuid,text,timestamptz,boolean,text) TO service_role;
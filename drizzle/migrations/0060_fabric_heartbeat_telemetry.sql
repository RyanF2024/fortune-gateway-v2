CREATE OR REPLACE FUNCTION public.fabric_node_heartbeat(_node uuid,_hash text,_status text,_latency_ms integer DEFAULT NULL,_load numeric DEFAULT NULL,_available_memory_gb numeric DEFAULT NULL,_gpu_utilisation numeric DEFAULT NULL,_metadata jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.node_credentials; n public.compute_nodes; seen timestamptz:=now();
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service only'; END IF;
 IF _status NOT IN ('ONLINE','DEGRADED','OFFLINE') THEN RETURN NULL; END IF;
 SELECT * INTO c FROM public.node_credentials WHERE token_hash=_hash AND node_id=_node AND revoked_at IS NULL AND expires_at>seen FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO n FROM public.compute_nodes WHERE id=_node AND organization_id=c.organization_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO public.node_health(node_id,status,latency_ms,load,available_memory_gb,gpu_utilisation,observed_at,metadata)
 VALUES(n.id,_status,_latency_ms,_load,_available_memory_gb,_gpu_utilisation,seen,coalesce(_metadata,'{}'::jsonb)||jsonb_build_object('credential_id',c.id,'identity_verified',true));
 UPDATE public.node_credentials SET last_verified_at=seen,last_status=_status WHERE id=c.id;
 UPDATE public.compute_nodes SET last_heartbeat_at=seen,status=CASE WHEN status IN ('DISABLED','MAINTENANCE') THEN status ELSE _status END WHERE id=n.id;
 RETURN jsonb_build_object('object','heartbeat','node_id',n.id,'status',CASE WHEN n.status IN ('DISABLED','MAINTENANCE') THEN n.status ELSE _status END,'observed_at',seen,'identity_verified',true);
END $$;
REVOKE ALL ON FUNCTION public.fabric_node_heartbeat(uuid,text,text,integer,numeric,numeric,numeric,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_node_heartbeat(uuid,text,text,integer,numeric,numeric,numeric,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.fabric_rollout_configure(_id uuid,_expected_version integer,_config jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r fabric_rollouts; actor uuid:=(_config->>'actor')::uuid;
BEGIN
SELECT * INTO r FROM fabric_rollouts WHERE id=_id FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'ROLLOUT_NOT_FOUND'; END IF;
IF actor IS NULL OR NOT (public.has_role(actor,'admin') OR EXISTS(SELECT 1 FROM organization_members WHERE organization_id=r.organization_id AND user_id=actor AND public.role_rank(role)>=public.role_rank('ADMIN'::public.member_role))) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
IF r.version<>_expected_version THEN RAISE EXCEPTION 'ROLLOUT_VERSION_CONFLICT'; END IF;
IF r.state IN ('CANARY','EXPANDED') THEN RAISE EXCEPTION 'ROLLOUT_LIVE_PAUSE_FIRST'; END IF;
UPDATE fabric_rollouts SET name=_config->>'name',allowed_target_ids=ARRAY(SELECT jsonb_array_elements_text(_config->'allowed_target_ids'))::uuid[],traffic_percent=(_config->>'traffic_percent')::int,max_requests=(_config->>'max_requests')::int,max_spend_usd=(_config->>'max_spend_usd')::numeric,window_hours=(_config->>'window_hours')::int,min_samples=(_config->>'min_samples')::int,max_failure_rate=(_config->>'max_failure_rate')::numeric,max_fallback_rate=(_config->>'max_fallback_rate')::numeric,max_p95_latency_ms=(_config->>'max_p95_latency_ms')::int,max_avg_cost_usd=(_config->>'max_avg_cost_usd')::numeric,version=version+1,state_changed_by=actor,state_reason=_config->>'reason' WHERE id=_id;
PERFORM write_audit(r.organization_id,'fabric_rollout.configure','fabric_rollout',_id,to_jsonb(r),_config,jsonb_build_object('actor',actor,'reason',_config->>'reason'));
RETURN r.version+1; END $$;
REVOKE ALL ON FUNCTION public.fabric_rollout_configure(uuid,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_rollout_configure(uuid,integer,jsonb) TO service_role;
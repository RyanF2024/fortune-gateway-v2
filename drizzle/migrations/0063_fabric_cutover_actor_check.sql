CREATE OR REPLACE FUNCTION public.fabric_cutover_transition(_id uuid,_expected_version integer,_to text,_reason text,_actor uuid,_traffic integer DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r fabric_rollouts; m jsonb; v integer;
BEGIN
SELECT * INTO r FROM fabric_rollouts WHERE id=_id FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'ROLLOUT_NOT_FOUND'; END IF;
IF _actor IS NULL OR NOT (public.has_role(_actor,'admin') OR EXISTS (SELECT 1 FROM organization_members WHERE organization_id=r.organization_id AND user_id=_actor AND public.role_rank(role)>=public.role_rank('ADMIN'::public.member_role))) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
IF r.version<>_expected_version THEN RAISE EXCEPTION 'ROLLOUT_VERSION_CONFLICT'; END IF;
IF length(trim(COALESCE(_reason,'')))<3 THEN RAISE EXCEPTION 'REVIEW_REASON_REQUIRED'; END IF;
m:=fabric_cutover_metrics(_id);
IF _to IN ('CANARY','EXPANDED') AND cardinality(r.allowed_target_ids)=0 THEN RAISE EXCEPTION 'TARGETS_REQUIRED'; END IF;
IF _to='EXPANDED' THEN
IF _traffic IS NULL OR _traffic<=r.traffic_percent OR _traffic>100 OR r.observation_started_at IS NULL OR now()<r.observation_started_at+make_interval(hours=>r.window_hours) OR COALESCE((m->>'samples')::int,0)<r.min_samples OR COALESCE((m->>'baseline_samples')::int,0)<r.min_samples OR COALESCE((m->>'comparable_samples')::int,0)<r.min_samples OR COALESCE((m->>'pending')::int,0)>0 OR m->>'p95_latency_ms' IS NULL OR m->>'avg_cost_usd' IS NULL OR m->>'last_sample_at' IS NULL OR (m->>'last_sample_at')::timestamptz<now()-make_interval(hours=>r.window_hours) OR cardinality(fabric_cutover_breaches(r,m))>0 THEN RAISE EXCEPTION 'INSUFFICIENT_OR_UNSAFE_EVIDENCE'; END IF;
END IF;
v:=fabric_rollout_transition(_id,_expected_version,_to,_reason,m,_actor);
IF _to='CANARY' THEN UPDATE fabric_rollouts SET observation_started_at=now() WHERE id=_id; END IF;
IF _to='EXPANDED' THEN UPDATE fabric_rollouts SET traffic_percent=_traffic WHERE id=_id; END IF;
RETURN v; END $$;
REVOKE ALL ON FUNCTION public.fabric_cutover_transition(uuid,integer,text,text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_cutover_transition(uuid,integer,text,text,uuid,integer) TO service_role;
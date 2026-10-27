ALTER TABLE public.fabric_rollouts ADD COLUMN observation_started_at timestamptz;
ALTER TABLE public.ai_tasks ADD COLUMN fabric_rollout_snapshot jsonb;
COMMENT ON COLUMN public.fabric_rollouts.spend_used_usd IS 'Conservative cumulative worst-case reserved exposure; not actual billed spend. Reservations are not refunded.';
COMMENT ON FUNCTION public.fabric_rollout_admit(uuid,integer) IS 'DEPRECATED: use fabric_cutover_reserve with per-attempt spend reservation';
REVOKE EXECUTE ON FUNCTION public.fabric_rollout_admit(uuid,integer) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.fabric_rollout_settle(uuid,numeric) FROM service_role;
CREATE OR REPLACE FUNCTION public.fabric_cutover_metrics(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
WITH r AS (SELECT * FROM fabric_rollouts WHERE id=_id),
d AS (SELECT rd.*, t.request_mode, t.input_snapshot, t.fabric_rollout_snapshot, t.status task_status, t.error_code task_error, t.created_at task_created FROM routing_decisions rd JOIN ai_tasks t ON t.id=rd.task_id JOIN r ON r.id=rd.rollout_id WHERE rd.created_at >= COALESCE(r.observation_started_at,r.created_at)),
e AS (SELECT x.* FROM ai_executions x JOIN d ON d.task_id=x.task_id WHERE d.cutover_arm='V3'),
c AS (SELECT count(*) FILTER (WHERE status IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED')) n, count(*) FILTER (WHERE status='COMPLETED') ok, count(*) FILTER (WHERE status IN ('FAILED','TIMEOUT','CANCELLED')) bad, count(*) FILTER (WHERE status='TIMEOUT') timeout, count(*) FILTER (WHERE status NOT IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED')) pending, count(*) FILTER (WHERE status IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED') AND NOT COALESCE((dispatch_evidence->>'cost_known')::boolean,false)) unknown, sum(actual_cost) FILTER (WHERE COALESCE((dispatch_evidence->>'cost_known')::boolean,false)) actual, sum(estimated_cost) estimated, percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) FILTER (WHERE status IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED')) p95, avg(actual_cost) FILTER (WHERE COALESCE((dispatch_evidence->>'cost_known')::boolean,false)) avgcost FROM e),
b AS (SELECT count(*) n FROM d WHERE cutover_arm IN ('V2','SHADOW') AND task_status='COMPLETED' AND request_mode='sync' AND EXISTS (SELECT 1 FROM ai_executions x WHERE x.task_id=d.task_id)),
matched AS (SELECT count(*) n FROM d v WHERE v.cutover_arm='V3' AND v.task_status='COMPLETED' AND EXISTS (SELECT 1 FROM d base WHERE base.cutover_arm IN ('V2','SHADOW') AND base.task_status='COMPLETED' AND base.fabric_rollout_snapshot->>'comparison_key'=v.fabric_rollout_snapshot->>'comparison_key' AND EXISTS (SELECT 1 FROM ai_executions x WHERE x.task_id=base.task_id))),
f AS (SELECT count(DISTINCT task_id) FILTER (WHERE attempt_number>1 AND parent_execution_id IS NOT NULL AND execution_target_id IS DISTINCT FROM (SELECT p.execution_target_id FROM ai_executions p WHERE p.id=e.parent_execution_id)) fallback, count(DISTINCT task_id) total FROM e)
SELECT jsonb_build_object('attempted',(SELECT count(*) FROM e),'samples',c.n,'succeeded',c.ok,'failed',c.bad,'timed_out',c.timeout,'pending',c.pending,'rejected',(SELECT count(*) FROM d WHERE cutover_arm='REFUSED' OR (cutover_arm='V3' AND task_status='FAILED' AND NOT EXISTS(SELECT 1 FROM e WHERE e.task_id=d.task_id))), 'failure_rate',CASE WHEN c.n>0 THEN c.bad::numeric/c.n ELSE 0 END,'fallback_rate',CASE WHEN f.total>0 THEN f.fallback::numeric/f.total ELSE 0 END,'p95_latency_ms',c.p95,'avg_cost_usd',c.avgcost,'actual_cost_usd',COALESCE(c.actual,0),'estimated_cost_usd',COALESCE(c.estimated,0),'unknown_cost',c.unknown,'baseline_samples',b.n,'comparable_samples',matched.n,'last_sample_at',(SELECT max(completed_at) FROM e)) FROM c,b,matched,f;
$$;
CREATE OR REPLACE FUNCTION public.fabric_cutover_breaches(_r public.fabric_rollouts,_m jsonb) RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE reasons text[]:='{}';
BEGIN
IF COALESCE((_m->>'rejected')::int,0)>0 THEN reasons:=array_append(reasons,'POLICY_OR_ADMISSION_REJECTION'); END IF;
IF COALESCE((_m->>'unknown_cost')::int,0)>0 THEN reasons:=array_append(reasons,'UNKNOWN_COST'); END IF;
IF COALESCE((_m->>'samples')::int,0)>=_r.min_samples THEN
IF (_m->>'failure_rate')::numeric>_r.max_failure_rate THEN reasons:=array_append(reasons,'FAILURE_RATE'); END IF;
IF (_m->>'fallback_rate')::numeric>_r.max_fallback_rate THEN reasons:=array_append(reasons,'FALLBACK_RATE'); END IF;
IF (_m->>'p95_latency_ms')::numeric>_r.max_p95_latency_ms THEN reasons:=array_append(reasons,'LATENCY'); END IF;
IF _r.max_avg_cost_usd IS NOT NULL AND (_m->>'avg_cost_usd')::numeric>_r.max_avg_cost_usd THEN reasons:=array_append(reasons,'COST'); END IF;
END IF;
RETURN reasons; END $$;
CREATE OR REPLACE FUNCTION public.fabric_rollout_evaluate(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r fabric_rollouts; m jsonb; reasons text[];
BEGIN
SELECT * INTO r FROM fabric_rollouts WHERE id=_id FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'ROLLOUT_NOT_FOUND'; END IF;
m:=fabric_cutover_metrics(_id); reasons:=fabric_cutover_breaches(r,m);
IF r.state IN ('CANARY','EXPANDED') AND cardinality(reasons)>0 THEN
PERFORM fabric_rollout_transition(_id,r.version,'PAUSED',array_to_string(reasons,', '),m,NULL);
END IF;
RETURN m; END $$;
CREATE OR REPLACE FUNCTION public.fabric_cutover_reserve(_id uuid,_version integer,_task uuid,_target uuid,_estimate numeric) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r fabric_rollouts; t ai_tasks;
BEGIN
IF _estimate IS NULL OR _estimate<0 OR _estimate::text IN ('NaN','Infinity','-Infinity') THEN RETURN false; END IF;
SELECT * INTO r FROM fabric_rollouts WHERE id=_id FOR UPDATE;
SELECT * INTO t FROM ai_tasks WHERE id=_task;
IF r.id IS NULL OR t.id IS NULL OR r.version<>_version OR r.state NOT IN ('CANARY','EXPANDED') OR t.organization_id<>r.organization_id OR t.application_id<>r.application_id OR (r.agent_id IS NOT NULL AND t.agent_id IS DISTINCT FROM r.agent_id) OR NOT (_target=ANY(r.allowed_target_ids)) OR t.fabric_rollout_snapshot->>'id' IS DISTINCT FROM _id::text OR (t.fabric_rollout_snapshot->>'version')::int IS DISTINCT FROM _version THEN RETURN false; END IF;
IF cardinality(fabric_cutover_breaches(r,fabric_cutover_metrics(_id)))>0 THEN PERFORM fabric_rollout_evaluate(_id); RETURN false; END IF;
IF r.requests_used>=r.max_requests OR r.spend_used_usd+_estimate>r.max_spend_usd THEN
PERFORM fabric_rollout_transition(_id,r.version,'PAUSED','EXPOSURE_CAP',jsonb_build_object('attempts',r.requests_used,'reserved_usd',r.spend_used_usd,'next_estimate',_estimate),NULL); RETURN false; END IF;
UPDATE fabric_rollouts SET requests_used=requests_used+1,spend_used_usd=spend_used_usd+_estimate WHERE id=_id;
RETURN true; END $$;
CREATE OR REPLACE FUNCTION public.fabric_cutover_transition(_id uuid,_expected_version integer,_to text,_reason text,_actor uuid,_traffic integer DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r fabric_rollouts; m jsonb; v integer;
BEGIN
IF _actor IS NULL OR NOT public.has_org_role((SELECT organization_id FROM fabric_rollouts WHERE id=_id),'ADMIN',_actor) THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
SELECT * INTO r FROM fabric_rollouts WHERE id=_id FOR UPDATE;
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
REVOKE ALL ON FUNCTION public.fabric_cutover_metrics(uuid), public.fabric_cutover_breaches(public.fabric_rollouts,jsonb), public.fabric_rollout_evaluate(uuid), public.fabric_cutover_reserve(uuid,integer,uuid,uuid,numeric), public.fabric_cutover_transition(uuid,integer,text,text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabric_cutover_metrics(uuid), public.fabric_cutover_breaches(public.fabric_rollouts,jsonb), public.fabric_rollout_evaluate(uuid), public.fabric_cutover_reserve(uuid,integer,uuid,uuid,numeric), public.fabric_cutover_transition(uuid,integer,text,text,uuid,integer) TO service_role;
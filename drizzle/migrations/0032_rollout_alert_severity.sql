-- Deterministic stage check. Called by the runtime (service role) after each run of an agent in rollout.
CREATE OR REPLACE FUNCTION public.evaluate_rollout(_agent uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r version_rollouts; p acceptance_policies;
  min_runs int := 3; max_extra int := 0; max_cost numeric := 10; max_lat numeric := 25;
  c_n int; c_fail int; c_cost numeric; c_lat numeric; b_n int; b_fail int; b_cost numeric; b_lat numeric;
  neg int; rated int; extra numeric; cost_pct numeric; lat_pct numeric; why text := NULL; chk jsonb; share int;
BEGIN
  SELECT * INTO r FROM version_rollouts WHERE agent_id = _agent AND status = 'ACTIVE' FOR UPDATE;
  IF r.id IS NULL THEN RETURN 'none'; END IF;
  SELECT * INTO p FROM acceptance_policies WHERE agent_id = _agent;
  IF p.agent_id IS NOT NULL THEN min_runs := p.min_runs; max_extra := p.max_extra_failures; max_cost := p.max_cost_increase_pct; max_lat := p.max_latency_increase_pct; END IF;
  share := r.stages[r.stage_index + 1];

  SELECT count(*), count(*) FILTER (WHERE status <> 'COMPLETED'), avg(cost_amount), avg(latency_ms) FILTER (WHERE status = 'COMPLETED')
    INTO c_n, c_fail, c_cost, c_lat FROM ai_tasks
    WHERE agent_id = _agent AND metadata->>'rollout_id' = r.id::text AND metadata->>'rollout_arm' = 'canary'
      AND created_at >= r.stage_started_at AND status IN ('COMPLETED','FAILED','TIMEOUT');
  SELECT count(*), count(*) FILTER (WHERE status <> 'COMPLETED'), avg(cost_amount), avg(latency_ms) FILTER (WHERE status = 'COMPLETED')
    INTO b_n, b_fail, b_cost, b_lat FROM ai_tasks
    WHERE agent_id = _agent AND metadata->>'rollout_id' = r.id::text AND metadata->>'rollout_arm' = 'baseline'
      AND created_at >= r.created_at AND status IN ('COMPLETED','FAILED','TIMEOUT');
  SELECT count(*) FILTER (WHERE f.rating < 0), count(*) INTO neg, rated FROM run_feedback f JOIN ai_tasks t ON t.id = f.task_id
    WHERE t.agent_id = _agent AND t.metadata->>'rollout_id' = r.id::text AND t.metadata->>'rollout_arm' = 'canary';

  extra := c_fail - CASE WHEN b_n > 0 THEN round(b_fail::numeric / b_n * c_n) ELSE 0 END;
  cost_pct := CASE WHEN coalesce(b_cost,0) > 0 AND c_cost IS NOT NULL THEN (c_cost - b_cost) / b_cost * 100 END;
  lat_pct := CASE WHEN coalesce(b_lat,0) > 0 AND c_lat IS NOT NULL THEN (c_lat - b_lat) / b_lat * 100 END;
  chk := jsonb_build_object('share', share, 'canary_runs', c_n, 'canary_failures', c_fail, 'baseline_runs', b_n, 'baseline_failures', b_fail,
    'extra_failures', extra, 'cost_change_pct', round(cost_pct,1), 'latency_change_pct', round(lat_pct,1), 'negative_feedback', neg, 'rated', rated,
    'min_runs', min_runs, 'checked_at', now());

  IF extra > max_extra THEN why := format('%s extra failed runs at %s%% (allowed %s)', extra, share, max_extra);
  ELSIF rated >= 3 AND neg::numeric / rated > 0.5 THEN why := format('%s of %s ratings negative', neg, rated);
  ELSIF c_n >= min_runs AND b_n >= 1 AND cost_pct > max_cost THEN why := format('cost per run up %s%% (allowed %s%%)', round(cost_pct,1), max_cost);
  ELSIF c_n >= min_runs AND b_n >= 1 AND lat_pct > max_lat THEN why := format('%s%% slower (allowed %s%%)', round(lat_pct,1), max_lat);
  END IF;

  IF why IS NOT NULL THEN
    UPDATE version_rollouts SET status = 'ROLLED_BACK', reason = why, last_check = chk, finished_at = now(), updated_at = now(),
      history = history || jsonb_build_array(chk || jsonb_build_object('event', 'ROLLED_BACK', 'reason', why)) WHERE id = r.id;
    PERFORM public.write_audit(r.organization_id, 'rollout.rolled_back', 'version_rollout', r.id, NULL, chk, jsonb_build_object('reason', why));
    PERFORM public._alert(r.organization_id, 'ROLLOUT_ROLLBACK:' || r.id, true, 'CRITICAL', 'New agent version rolled back automatically: ' || why, chk);
    RETURN 'rolled_back';
  END IF;

  IF c_n >= min_runs AND b_n >= 1 THEN
    IF r.stage_index + 1 >= array_length(r.stages, 1) THEN
      PERFORM set_config('app.version_rpc', 'on', true);
      UPDATE agents SET active_version_id = r.version_id WHERE id = _agent;
      PERFORM set_config('app.version_rpc', 'off', true);
      UPDATE version_rollouts SET status = 'PROMOTED', reason = 'Passed every stage — now live for 100% of requests', last_check = chk, finished_at = now(), updated_at = now(),
        history = history || jsonb_build_array(chk || jsonb_build_object('event', 'PROMOTED')) WHERE id = r.id;
      PERFORM public.write_audit(r.organization_id, 'agent_version.activated', 'agent', _agent, jsonb_build_object('version_id', r.baseline_version_id), jsonb_build_object('version_id', r.version_id), jsonb_build_object('rollout_id', r.id));
      RETURN 'promoted';
    END IF;
    UPDATE version_rollouts SET stage_index = stage_index + 1, stage_started_at = now(), last_check = chk, updated_at = now(),
      history = history || jsonb_build_array(chk || jsonb_build_object('event', 'ADVANCED')) WHERE id = r.id;
    PERFORM public.write_audit(r.organization_id, 'rollout.advanced', 'version_rollout', r.id, NULL, chk, '{}'::jsonb);
    RETURN 'advanced';
  END IF;
  UPDATE version_rollouts SET last_check = chk, updated_at = now() WHERE id = r.id;
  RETURN 'waiting';
END $$;
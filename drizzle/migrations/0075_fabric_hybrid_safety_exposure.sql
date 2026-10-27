ALTER TABLE public.execution_policies ADD COLUMN hybrid_safety jsonb;
COMMENT ON COLUMN public.execution_policies.hybrid_safety IS 'Explicit ADMIN-authored v1 supplied-message destination authority and bounded sync-text execution contract. NULL is not authorised for hybrid dispatch; no Context delivery authority.';
CREATE OR REPLACE FUNCTION public.reserve_fabric_spend(_task uuid,_amount numeric) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.ai_tasks; b record; used numeric; pol public.execution_policies;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service only'; END IF;
 IF _amount IS NULL OR _amount<0 OR _amount::text IN ('NaN','Infinity','-Infinity') THEN RETURN false; END IF;
 SELECT * INTO t FROM public.ai_tasks WHERE id=_task;
 IF NOT FOUND OR t.fabric_policy_id IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM public.organisations WHERE id=t.organization_id FOR UPDATE;
 SELECT * INTO t FROM public.ai_tasks WHERE id=_task FOR UPDATE;
 IF t.status IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED') OR t.fabric_reservation_closed THEN RETURN false; END IF;
 SELECT * INTO pol FROM public.execution_policies WHERE id=t.fabric_policy_id AND organization_id=t.organization_id AND active;
 IF NOT FOUND OR pol.hybrid_safety IS NULL OR pol.max_task_cost_usd IS NULL OR t.fabric_reserved_usd+_amount>pol.max_task_cost_usd THEN RETURN false; END IF;
 FOR b IN SELECT * FROM public.budgets WHERE organization_id=t.organization_id AND (scope='ORG' OR (scope='APP' AND application_id=t.application_id) OR (scope='AGENT' AND agent_id=t.agent_id)) LOOP
  SELECT coalesce(sum(greatest(coalesce(cost_amount,0),fabric_reserved_usd)),0) INTO used FROM public.ai_tasks WHERE organization_id=t.organization_id AND started_at>=date_trunc('month',now()) AND (b.scope='ORG' OR (b.scope='APP' AND application_id=b.application_id) OR (b.scope='AGENT' AND agent_id=b.agent_id));
  IF used+_amount>b.monthly_limit_usd THEN RETURN false; END IF;
 END LOOP;
 UPDATE public.ai_tasks SET fabric_reserved_usd=fabric_reserved_usd+_amount WHERE id=_task;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reserve_fabric_spend(uuid,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_fabric_spend(uuid,numeric) TO service_role;
COMMENT ON COLUMN public.ai_tasks.fabric_reserved_usd IS 'Conservative cumulative exposure for all Fabric attempts; retained for monthly budget checks even after terminal status or reservation closure. Not a verified invoice charge.';
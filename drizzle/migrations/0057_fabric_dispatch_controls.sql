CREATE TABLE public.execution_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organisations(id), application_id uuid REFERENCES public.applications(id), agent_id uuid REFERENCES public.agents(id), mode text NOT NULL CHECK(mode IN ('MANAGED_ONLY','LOCAL_PREFERRED','LOCAL_ONLY','EXPLICIT_TARGET')), allowed_target_ids uuid[] NOT NULL DEFAULT '{}', explicit_target_id uuid REFERENCES public.execution_targets(id), allow_managed_fallback boolean NOT NULL DEFAULT false, constraints jsonb NOT NULL DEFAULT '{}', max_output_tokens integer NOT NULL DEFAULT 512 CHECK(max_output_tokens BETWEEN 1 AND 4096), max_task_cost_usd numeric CHECK(max_task_cost_usd >= 0), version integer NOT NULL DEFAULT 1, active boolean NOT NULL DEFAULT true, created_by uuid DEFAULT auth.uid(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(agent_id IS NULL OR application_id IS NOT NULL), CHECK(mode <> 'LOCAL_ONLY' OR NOT allow_managed_fallback), CHECK((mode = 'EXPLICIT_TARGET') = (explicit_target_id IS NOT NULL)), CHECK(cardinality(allowed_target_ids) > 0)
);
GRANT SELECT ON public.execution_policies TO authenticated; GRANT ALL ON public.execution_policies TO service_role;
ALTER TABLE public.execution_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY policies_read ON public.execution_policies FOR SELECT TO authenticated USING(public.is_org_member(organization_id));
CREATE UNIQUE INDEX execution_policy_scope ON public.execution_policies(organization_id, coalesce(application_id,'00000000-0000-0000-0000-000000000000'::uuid), coalesce(agent_id,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE active;
CREATE FUNCTION public.execution_policy_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.application_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.applications WHERE id=NEW.application_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'invalid policy scope'; END IF;
 IF NEW.agent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.agents WHERE id=NEW.agent_id AND application_id=NEW.application_id) THEN RAISE EXCEPTION 'invalid agent scope'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(NEW.allowed_target_ids) x WHERE NOT EXISTS(SELECT 1 FROM public.execution_targets WHERE id=x AND organization_id=NEW.organization_id)) OR (NEW.explicit_target_id IS NOT NULL AND NOT NEW.explicit_target_id=ANY(NEW.allowed_target_ids)) THEN RAISE EXCEPTION 'invalid target scope'; END IF;
 IF TG_OP='UPDATE' THEN NEW.organization_id:=OLD.organization_id; NEW.version:=OLD.version+1; END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.execution_policy_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER execution_policy_guard BEFORE INSERT OR UPDATE ON public.execution_policies FOR EACH ROW EXECUTE FUNCTION public.execution_policy_guard();
CREATE TRIGGER execution_policy_audit AFTER INSERT OR UPDATE OR DELETE ON public.execution_policies FOR EACH ROW EXECUTE FUNCTION public.audit_row('execution_policy');
CREATE TABLE public.node_credentials (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organisations(id), node_id uuid NOT NULL REFERENCES public.compute_nodes(id), token_hash text NOT NULL UNIQUE, token_prefix text NOT NULL, scope text NOT NULL DEFAULT 'HEARTBEAT' CHECK(scope='HEARTBEAT'), expires_at timestamptz NOT NULL, revoked_at timestamptz, last_verified_at timestamptz, last_status text CHECK(last_status IN ('ONLINE','DEGRADED','OFFLINE')), created_at timestamptz NOT NULL DEFAULT now(), created_by uuid
);
GRANT ALL ON public.node_credentials TO service_role; ALTER TABLE public.node_credentials ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.fabric_node_scope_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF public.node_org(NEW.node_id) IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'invalid node scope'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.fabric_node_scope_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER node_credential_scope BEFORE INSERT OR UPDATE ON public.node_credentials FOR EACH ROW EXECUTE FUNCTION public.fabric_node_scope_guard();
CREATE TABLE public.execution_transports (
 target_id uuid PRIMARY KEY REFERENCES public.execution_targets(id), organization_id uuid NOT NULL REFERENCES public.organisations(id), endpoint text NOT NULL, endpoint_secret text NOT NULL, adapter text NOT NULL DEFAULT 'OPENAI_CHAT' CHECK(adapter='OPENAI_CHAT'), target_snapshot text NOT NULL, verified_capabilities text[] NOT NULL DEFAULT '{}', validated_at timestamptz, validation_error text, revoked_at timestamptz, approved_by uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT now(), input_rate_usd numeric CHECK(input_rate_usd>=0), output_rate_usd numeric CHECK(output_rate_usd>=0), pricing_source text, CHECK((input_rate_usd IS NULL AND output_rate_usd IS NULL) OR (input_rate_usd IS NOT NULL AND output_rate_usd IS NOT NULL AND pricing_source IS NOT NULL))
);
GRANT ALL ON public.execution_transports TO service_role; ALTER TABLE public.execution_transports ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.fabric_transport_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.execution_targets WHERE id=NEW.target_id AND organization_id=NEW.organization_id AND target_kind='NODE') THEN RAISE EXCEPTION 'invalid transport scope'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.fabric_transport_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER fabric_transport_guard BEFORE INSERT OR UPDATE ON public.execution_transports FOR EACH ROW EXECUTE FUNCTION public.fabric_transport_guard();
ALTER TABLE public.routing_decisions ADD COLUMN dispatched_target_id uuid REFERENCES public.execution_targets(id), ADD COLUMN execution_policy_id uuid REFERENCES public.execution_policies(id), ADD COLUMN dispatch_evidence jsonb;
ALTER TABLE public.ai_executions ADD COLUMN execution_target_id uuid REFERENCES public.execution_targets(id), ADD COLUMN parent_execution_id uuid REFERENCES public.ai_executions(id), ADD COLUMN dispatch_evidence jsonb;
ALTER TABLE public.ai_tasks ADD COLUMN fabric_policy_id uuid REFERENCES public.execution_policies(id), ADD COLUMN fabric_reserved_usd numeric NOT NULL DEFAULT 0 CHECK(fabric_reserved_usd>=0), ADD COLUMN fabric_reservation_closed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.routing_decisions.dispatched_target_id IS 'Actual Build03 dispatch; distinct from execution_target_id shadow recommendation.';
CREATE FUNCTION public.reserve_fabric_spend(_task uuid,_amount numeric) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.ai_tasks; b record; used numeric; pol public.execution_policies;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service only'; END IF;
 IF _amount IS NULL OR _amount<0 THEN RETURN false; END IF;
 SELECT * INTO t FROM public.ai_tasks WHERE id=_task;
 IF NOT FOUND OR t.fabric_policy_id IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM public.organisations WHERE id=t.organization_id FOR UPDATE;
 SELECT * INTO t FROM public.ai_tasks WHERE id=_task FOR UPDATE;
 IF t.status IN ('COMPLETED','FAILED','TIMEOUT','CANCELLED') OR t.fabric_reservation_closed THEN RETURN false; END IF;
 SELECT * INTO pol FROM public.execution_policies WHERE id=t.fabric_policy_id AND organization_id=t.organization_id AND active;
 IF NOT FOUND OR (pol.max_task_cost_usd IS NOT NULL AND t.fabric_reserved_usd+_amount>pol.max_task_cost_usd) THEN RETURN false; END IF;
 FOR b IN SELECT * FROM public.budgets WHERE organization_id=t.organization_id AND (scope='ORG' OR (scope='APP' AND application_id=t.application_id) OR (scope='AGENT' AND agent_id=t.agent_id)) LOOP
 SELECT coalesce(sum(CASE WHEN fabric_policy_id IS NOT NULL AND NOT fabric_reservation_closed THEN greatest(coalesce(cost_amount,0),fabric_reserved_usd) ELSE coalesce(cost_amount,0) END),0) INTO used FROM public.ai_tasks WHERE organization_id=t.organization_id AND started_at>=date_trunc('month',now()) AND (b.scope='ORG' OR (b.scope='APP' AND application_id=b.application_id) OR (b.scope='AGENT' AND agent_id=b.agent_id));
 IF used+_amount>b.monthly_limit_usd THEN RETURN false; END IF;
 END LOOP;
 UPDATE public.ai_tasks SET fabric_reserved_usd=fabric_reserved_usd+_amount WHERE id=_task; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reserve_fabric_spend(uuid,numeric) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.reserve_fabric_spend(uuid,numeric) TO service_role;
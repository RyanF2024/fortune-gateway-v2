-- A version is assurance-approved when: it has its own APPROVE/GRANDFATHERED decision whose latest verdict is APPROVE,
-- or it was saved from a candidate whose latest assurance decision is APPROVE.
CREATE OR REPLACE FUNCTION public.assure_version_approved(_version uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT d.verdict = 'APPROVE' FROM assure_decisions d WHERE d.version_id = _version ORDER BY d.created_at DESC LIMIT 1),
    (SELECT d.verdict = 'APPROVE' FROM improvement_candidates c JOIN assure_decisions d ON d.candidate_id = c.id
       WHERE c.saved_version_id = _version ORDER BY d.created_at DESC LIMIT 1),
    false)
$$;
REVOKE ALL ON FUNCTION public.assure_version_approved(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.assure_version_approved(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.agents_version_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.active_version_id IS DISTINCT FROM OLD.active_version_id AND coalesce(current_setting('app.version_rpc', true),'') <> 'on' THEN
    RAISE EXCEPTION 'active version changes only through activate_agent_version';
  END IF;
  IF NEW.active_version_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agent_versions v WHERE v.id = NEW.active_version_id AND v.agent_id = NEW.id) THEN
    RAISE EXCEPTION 'version belongs to another agent';
  END IF;
  IF NEW.active_version_id IS NOT NULL AND NEW.active_version_id IS DISTINCT FROM OLD.active_version_id
     AND NOT public.assure_version_approved(NEW.active_version_id) THEN
    RAISE EXCEPTION 'ASSURE: this version has no assurance approval, so it cannot go live';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.assure_deploy_gate() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.assure_version_approved(NEW.version_id) THEN
    RAISE EXCEPTION 'ASSURE: this version has no assurance approval, so it cannot be % tested on real traffic', TG_ARGV[0];
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER version_rollouts_assure_gate BEFORE INSERT ON public.version_rollouts FOR EACH ROW EXECUTE FUNCTION public.assure_deploy_gate('canary');
CREATE TRIGGER shadow_tests_assure_gate BEFORE INSERT ON public.shadow_tests FOR EACH ROW EXECUTE FUNCTION public.assure_deploy_gate('shadow');

-- Per-stage deployment gate record (offline / shadow / canary / full), written by the triggers above for traceability.
CREATE TABLE public.assure_deployment_gates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.agent_versions(id) ON DELETE CASCADE,
  stage text NOT NULL CHECK (stage IN ('OFFLINE','SHADOW','CANARY','FULL')),
  passed boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.assure_deployment_gates TO authenticated;
GRANT ALL ON public.assure_deployment_gates TO service_role;
ALTER TABLE public.assure_deployment_gates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read gates" ON public.assure_deployment_gates FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER assure_deployment_gates_immutable BEFORE UPDATE OR DELETE ON public.assure_deployment_gates FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();

CREATE OR REPLACE FUNCTION public.assure_log_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_TABLE_NAME = 'agents' THEN
    IF NEW.active_version_id IS NOT NULL AND NEW.active_version_id IS DISTINCT FROM OLD.active_version_id THEN
      INSERT INTO assure_deployment_gates(organization_id, agent_id, version_id, stage, passed) VALUES (NEW.organization_id, NEW.id, NEW.active_version_id, 'FULL', true);
    END IF;
  ELSE
    INSERT INTO assure_deployment_gates(organization_id, agent_id, version_id, stage, passed)
    VALUES (NEW.organization_id, NEW.agent_id, NEW.version_id, TG_ARGV[0], true);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER agents_assure_gate_log AFTER UPDATE OF active_version_id ON public.agents FOR EACH ROW EXECUTE FUNCTION public.assure_log_gate();
CREATE TRIGGER version_rollouts_assure_gate_log AFTER INSERT ON public.version_rollouts FOR EACH ROW EXECUTE FUNCTION public.assure_log_gate('CANARY');
CREATE TRIGGER shadow_tests_assure_gate_log AFTER INSERT ON public.shadow_tests FOR EACH ROW EXECUTE FUNCTION public.assure_log_gate('SHADOW');

-- Backfill: every version that existed before ASSURE is grandfathered, so current live versions and rollbacks keep working.
INSERT INTO public.assure_decisions (organization_id, agent_id, version_id, kind, verdict, assurance_level, risk, reason)
SELECT v.organization_id, v.agent_id, v.id, 'GRANDFATHERED', 'APPROVE', 'A0', 'LOW', 'Created before ASSURE was enabled'
FROM public.agent_versions v
WHERE NOT EXISTS (SELECT 1 FROM public.assure_decisions d WHERE d.version_id = v.id);
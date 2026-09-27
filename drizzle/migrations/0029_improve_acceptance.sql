CREATE TABLE public.acceptance_policies (
  agent_id uuid PRIMARY KEY REFERENCES public.agents(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  min_runs integer NOT NULL DEFAULT 3 CHECK (min_runs BETWEEN 1 AND 20),
  max_extra_failures integer NOT NULL DEFAULT 0 CHECK (max_extra_failures >= 0),
  min_agreement numeric NOT NULL DEFAULT 0.35 CHECK (min_agreement BETWEEN 0 AND 1),
  max_cost_increase_pct numeric NOT NULL DEFAULT 10,
  max_latency_increase_pct numeric NOT NULL DEFAULT 25,
  max_length_change_pct numeric NOT NULL DEFAULT 60,
  require_json_if_baseline_json boolean NOT NULL DEFAULT true,
  require_improvement boolean NOT NULL DEFAULT true,
  require_human_approval boolean NOT NULL DEFAULT true,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.acceptance_policies TO authenticated;
GRANT ALL ON public.acceptance_policies TO service_role;
ALTER TABLE public.acceptance_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read policies" ON public.acceptance_policies FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "admins insert policies" ON public.acceptance_policies FOR INSERT TO authenticated
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_id AND a.organization_id = acceptance_policies.organization_id));
CREATE POLICY "admins update policies" ON public.acceptance_policies FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, 'ADMIN'))
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_id AND a.organization_id = acceptance_policies.organization_id));
CREATE TRIGGER acceptance_policies_touch BEFORE UPDATE ON public.acceptance_policies FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER acceptance_policies_audit AFTER INSERT OR UPDATE ON public.acceptance_policies FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE TABLE public.acceptance_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES public.improvement_candidates(id) ON DELETE CASCADE,
  experiment_id uuid NOT NULL REFERENCES public.replay_experiments(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('EVALUATION','HUMAN')),
  verdict text NOT NULL CHECK (verdict IN ('ACCEPT','REJECT','INCONCLUSIVE','APPROVED','DECLINED')),
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  gates jsonb NOT NULL DEFAULT '[]'::jsonb,
  policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text,
  version_id uuid REFERENCES public.agent_versions(id),
  decided_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX acceptance_decisions_candidate_idx ON public.acceptance_decisions(candidate_id, created_at DESC);
GRANT SELECT ON public.acceptance_decisions TO authenticated;
GRANT ALL ON public.acceptance_decisions TO service_role;
ALTER TABLE public.acceptance_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read decisions" ON public.acceptance_decisions FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER acceptance_decisions_immutable BEFORE UPDATE OR DELETE ON public.acceptance_decisions FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
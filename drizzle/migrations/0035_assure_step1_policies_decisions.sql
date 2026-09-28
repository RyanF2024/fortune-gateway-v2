CREATE TABLE public.assure_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  policy_key text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('AUTHORITY','SECURITY','PRIVACY','SAFETY','LEGAL','FINANCIAL','OPERATIONAL','AUDIT','DEPLOYMENT')),
  mode text NOT NULL DEFAULT 'BLOCK' CHECK (mode IN ('OBSERVE','WARN','BLOCK')),
  rule_type text NOT NULL CHECK (rule_type IN ('FORBID_MODEL','MAX_REASONING_EFFORT','PROMPT_MUST_CONTAIN','PROMPT_MUST_NOT_CONTAIN','REQUIRE_CACHE_OFF')),
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, policy_key, version)
);
GRANT SELECT, INSERT ON public.assure_policies TO authenticated;
GRANT ALL ON public.assure_policies TO service_role;
ALTER TABLE public.assure_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read assure policies" ON public.assure_policies FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "admins add assure policies" ON public.assure_policies FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND created_by = auth.uid());
CREATE TRIGGER assure_policies_audit AFTER INSERT OR UPDATE ON public.assure_policies FOR EACH ROW EXECUTE FUNCTION public.audit_row('assure_policy');

-- Status is the only mutable field, and only via this RPC (retiring a version keeps its content intact).
CREATE OR REPLACE FUNCTION public.set_assure_policy_status(_id uuid, _status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid; _key text;
BEGIN
  SELECT organization_id, policy_key INTO _org, _key FROM assure_policies WHERE id = _id;
  IF _org IS NULL THEN RAISE EXCEPTION 'Policy not found'; END IF;
  IF NOT has_org_role(_org, 'ADMIN') THEN RAISE EXCEPTION 'Admin rights required'; END IF;
  IF _status NOT IN ('DRAFT','ACTIVE','RETIRED') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  IF _status = 'ACTIVE' THEN
    UPDATE assure_policies SET status = 'RETIRED' WHERE organization_id = _org AND policy_key = _key AND status = 'ACTIVE' AND id <> _id;
  END IF;
  UPDATE assure_policies SET status = _status WHERE id = _id;
END $$;
REVOKE ALL ON FUNCTION public.set_assure_policy_status(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_assure_policy_status(uuid, text) TO authenticated;

CREATE TABLE public.assure_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  candidate_id uuid REFERENCES public.improvement_candidates(id) ON DELETE CASCADE,
  version_id uuid REFERENCES public.agent_versions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('AUTOMATED','HUMAN','GRANDFATHERED')),
  verdict text NOT NULL CHECK (verdict IN ('APPROVE','REJECT','BLOCK','MANUAL_REVIEW','INCONCLUSIVE')),
  assurance_level text NOT NULL DEFAULT 'A1',
  risk text NOT NULL DEFAULT 'LOW' CHECK (risk IN ('LOW','MEDIUM','HIGH','PROTECTED')),
  checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  authority_diff jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL DEFAULT '',
  decided_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assure_decisions_candidate_idx ON public.assure_decisions(candidate_id, created_at DESC);
GRANT SELECT ON public.assure_decisions TO authenticated;
GRANT ALL ON public.assure_decisions TO service_role;
ALTER TABLE public.assure_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read assure decisions" ON public.assure_decisions FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER assure_decisions_immutable BEFORE UPDATE OR DELETE ON public.assure_decisions FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE TRIGGER assure_decisions_audit AFTER INSERT ON public.assure_decisions FOR EACH ROW EXECUTE FUNCTION public.audit_row('assure_decision');
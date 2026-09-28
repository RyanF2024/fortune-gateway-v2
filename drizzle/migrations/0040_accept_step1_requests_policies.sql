CREATE TABLE public.accept_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  policy_key text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  risk_class text NOT NULL CHECK (risk_class IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  required_performance boolean NOT NULL DEFAULT true,
  required_assurance boolean NOT NULL DEFAULT true,
  minimum_assurance_level text NOT NULL DEFAULT 'A1' CHECK (minimum_assurance_level IN ('A1','A2','A3','A4')),
  human_approval boolean NOT NULL DEFAULT false,
  dual_approval boolean NOT NULL DEFAULT false,
  required_roles text[] NOT NULL DEFAULT ARRAY['ADMIN'],
  allowed_modes text[] NOT NULL DEFAULT ARRAY['SHADOW','CANARY'],
  max_traffic_percent integer NOT NULL DEFAULT 25 CHECK (max_traffic_percent BETWEEN 0 AND 100),
  prohibited_change_classes text[] NOT NULL DEFAULT ARRAY[]::text[],
  evidence_max_age_hours integer NOT NULL DEFAULT 168 CHECK (evidence_max_age_hours > 0),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RETIRED')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, policy_key, version)
);
GRANT SELECT, INSERT, UPDATE ON public.accept_policies TO authenticated;
GRANT ALL ON public.accept_policies TO service_role;
ALTER TABLE public.accept_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read accept policies" ON public.accept_policies FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "admins add accept policies" ON public.accept_policies FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND created_by = auth.uid());
CREATE POLICY "admins retire accept policies" ON public.accept_policies FOR UPDATE TO authenticated USING (public.has_org_role(organization_id, 'ADMIN')) WITH CHECK (public.has_org_role(organization_id, 'ADMIN'));

-- policies are versioned: only status may change (ACTIVE -> RETIRED)
CREATE OR REPLACE FUNCTION public.accept_policy_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status <> 'RETIRED' OR OLD.status <> 'ACTIVE'
       OR (to_jsonb(NEW) - 'status') <> (to_jsonb(OLD) - 'status') THEN
      RAISE EXCEPTION 'Acceptance rules are versioned: add a new version instead of editing';
    END IF;
  ELSE
    SELECT coalesce(max(version),0)+1 INTO NEW.version FROM public.accept_policies
      WHERE organization_id = NEW.organization_id AND policy_key = NEW.policy_key;
    NEW.status := 'ACTIVE';
    UPDATE public.accept_policies SET status='RETIRED'
      WHERE organization_id = NEW.organization_id AND policy_key = NEW.policy_key AND status='ACTIVE';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accept_policy_guard BEFORE INSERT OR UPDATE ON public.accept_policies FOR EACH ROW EXECUTE FUNCTION public.accept_policy_guard();
CREATE TRIGGER accept_policies_audit AFTER INSERT OR UPDATE ON public.accept_policies FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE TABLE public.accept_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.agent_versions(id) ON DELETE CASCADE,
  candidate_id uuid REFERENCES public.improvement_candidates(id) ON DELETE SET NULL,
  change_class text NOT NULL CHECK (change_class IN ('PROMPT','CONTEXT','RETRIEVAL','CACHE','MODEL','ROUTING','TOOL_POLICY','WORKFLOW','AGENT_CONFIGURATION','AUTHORITY_EXPANSION','EXTERNAL_SIDE_EFFECT','FINANCIAL','SECURITY','PROTECTED')),
  risk_class text NOT NULL CHECK (risk_class IN ('LOW','MEDIUM','HIGH','CRITICAL','PROTECTED')),
  deployment_mode text NOT NULL DEFAULT 'CANARY' CHECK (deployment_mode IN ('SHADOW','CANARY','FULL')),
  requested_traffic_percent integer NOT NULL DEFAULT 5 CHECK (requested_traffic_percent BETWEEN 0 AND 100),
  justification text,
  status text NOT NULL DEFAULT 'SUBMITTED',
  status_reason text,
  requested_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.accept_requests TO authenticated;
GRANT ALL ON public.accept_requests TO service_role;
ALTER TABLE public.accept_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read accept requests" ON public.accept_requests FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "developers submit accept requests" ON public.accept_requests FOR INSERT TO authenticated WITH CHECK (
  public.has_org_role(organization_id, 'DEVELOPER') AND requested_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_id AND a.organization_id = accept_requests.organization_id)
  AND EXISTS (SELECT 1 FROM public.agent_versions v WHERE v.id = version_id AND v.agent_id = accept_requests.agent_id)
  AND (candidate_id IS NULL OR EXISTS (SELECT 1 FROM public.improvement_candidates c WHERE c.id = candidate_id AND c.organization_id = accept_requests.organization_id))
);

-- structural rules at submission: protected changes are refused outright
CREATE OR REPLACE FUNCTION public.accept_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.status := 'SUBMITTED'; NEW.status_reason := NULL;
  IF NEW.change_class IN ('PROTECTED','SECURITY') THEN NEW.risk_class := 'PROTECTED'; END IF;
  IF NEW.change_class IN ('FINANCIAL','EXTERNAL_SIDE_EFFECT') AND NEW.risk_class IN ('LOW','MEDIUM','HIGH') THEN NEW.risk_class := 'CRITICAL'; END IF;
  IF NEW.change_class = 'AUTHORITY_EXPANSION' AND NEW.risk_class IN ('LOW','MEDIUM') THEN NEW.risk_class := 'HIGH'; END IF;
  IF NEW.risk_class = 'PROTECTED' THEN
    NEW.status := 'REJECTED';
    NEW.status_reason := 'Protected changes (auth, permissions, tenant isolation, billing, audit, rollback, security) are never acceptance candidates.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accept_request_guard BEFORE INSERT ON public.accept_requests FOR EACH ROW EXECUTE FUNCTION public.accept_request_guard();
CREATE TRIGGER accept_requests_audit AFTER INSERT OR UPDATE ON public.accept_requests FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE INDEX accept_requests_org_idx ON public.accept_requests (organization_id, created_at DESC);
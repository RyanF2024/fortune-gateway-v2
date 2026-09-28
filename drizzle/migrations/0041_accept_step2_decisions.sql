CREATE TABLE public.accept_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.accept_requests(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('APPROVE','REJECT','REQUEST_EVIDENCE','MANUAL_REVIEW','EXPIRED','SUPERSEDED','CANCELLED')),
  kind text NOT NULL DEFAULT 'ENGINE' CHECK (kind IN ('ENGINE','SYSTEM','REQUESTER')),
  policy_id uuid REFERENCES public.accept_policies(id),
  policy_version integer,
  artifact_hash text,
  manifest_hash text,
  checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  reason text NOT NULL DEFAULT '',
  decided_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.accept_decisions TO authenticated;
GRANT ALL ON public.accept_decisions TO service_role;
ALTER TABLE public.accept_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read accept decisions" ON public.accept_decisions FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER accept_decisions_immutable BEFORE UPDATE OR DELETE ON public.accept_decisions FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE TRIGGER accept_decisions_audit AFTER INSERT ON public.accept_decisions FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE INDEX accept_decisions_req_idx ON public.accept_decisions (request_id, created_at DESC);
ALTER TABLE public.accept_requests ADD COLUMN latest_decision_id uuid REFERENCES public.accept_decisions(id);
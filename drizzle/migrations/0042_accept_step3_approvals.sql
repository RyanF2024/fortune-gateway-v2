ALTER TABLE public.accept_decisions DROP CONSTRAINT IF EXISTS accept_decisions_outcome_check;
ALTER TABLE public.accept_decisions ADD CONSTRAINT accept_decisions_outcome_check CHECK (outcome IN ('APPROVE','REJECT','REQUEST_EVIDENCE','MANUAL_REVIEW','EXPIRED','SUPERSEDED','CANCELLED','REVOKED'));
ALTER TABLE public.accept_decisions DROP CONSTRAINT IF EXISTS accept_decisions_kind_check;
ALTER TABLE public.accept_decisions ADD CONSTRAINT accept_decisions_kind_check CHECK (kind IN ('ENGINE','SYSTEM','REQUESTER','HUMAN'));

CREATE TABLE public.accept_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.accept_requests(id) ON DELETE CASCADE,
  decision_id uuid NOT NULL REFERENCES public.accept_decisions(id),
  manifest_hash text,
  approver_id uuid NOT NULL,
  approver_role text NOT NULL,
  vote text NOT NULL CHECK (vote IN ('APPROVE','REJECT')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (decision_id, approver_id)
);
GRANT SELECT ON public.accept_approvals TO authenticated;
GRANT ALL ON public.accept_approvals TO service_role;
ALTER TABLE public.accept_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read accept approvals" ON public.accept_approvals FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER accept_approvals_immutable BEFORE UPDATE OR DELETE ON public.accept_approvals FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE TRIGGER accept_approvals_audit AFTER INSERT ON public.accept_approvals FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE INDEX accept_approvals_req_idx ON public.accept_approvals (request_id, created_at DESC);
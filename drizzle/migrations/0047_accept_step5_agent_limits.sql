CREATE TABLE public.accept_agent_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  max_traffic_percent integer NOT NULL DEFAULT 100 CHECK (max_traffic_percent BETWEEN 0 AND 100),
  allowed_modes text[] NOT NULL DEFAULT ARRAY['SHADOW','CANARY','FULL'],
  max_permits_per_day integer NOT NULL DEFAULT 10 CHECK (max_permits_per_day >= 0),
  frozen boolean NOT NULL DEFAULT false,
  note text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id)
);
GRANT SELECT, INSERT, UPDATE ON public.accept_agent_limits TO authenticated;
GRANT ALL ON public.accept_agent_limits TO service_role;
ALTER TABLE public.accept_agent_limits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read limits" ON public.accept_agent_limits FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "admins insert limits" ON public.accept_agent_limits FOR INSERT TO authenticated
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_id AND a.organization_id = accept_agent_limits.organization_id));
CREATE POLICY "admins update limits" ON public.accept_agent_limits FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, 'ADMIN'))
  WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_id AND a.organization_id = accept_agent_limits.organization_id));

CREATE OR REPLACE FUNCTION public.accept_limits_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_by := auth.uid(); NEW.updated_at := now();
  -- Freezing withdraws every open go-live permit for the agent, which also stops canary/shadow traffic at once.
  IF NEW.frozen AND (TG_OP = 'INSERT' OR NOT OLD.frozen) THEN
    UPDATE accept_permits SET revoked_at = now(), revoke_reason = 'Agent frozen'
      WHERE agent_id = NEW.agent_id AND revoked_at IS NULL AND expires_at > now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accept_limits_guard BEFORE INSERT OR UPDATE ON public.accept_agent_limits FOR EACH ROW EXECUTE FUNCTION public.accept_limits_guard();
CREATE TRIGGER audit_accept_agent_limits AFTER INSERT OR UPDATE ON public.accept_agent_limits FOR EACH ROW EXECUTE FUNCTION public.audit_row('accept_agent_limit');

-- Backstop: permits are never issued outside the agent's limits, and traffic is capped at the agent limit.
CREATE OR REPLACE FUNCTION public.accept_issue_permit()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _hours int := 24; _d accept_decisions; _p accept_permits; _l accept_agent_limits; _today int;
BEGIN
  IF NEW.status = 'APPROVED' AND OLD.status IS DISTINCT FROM 'APPROVED' THEN
    SELECT * INTO _l FROM accept_agent_limits WHERE agent_id = NEW.agent_id;
    IF FOUND THEN
      SELECT count(*) INTO _today FROM accept_permits WHERE agent_id = NEW.agent_id AND issued_at > now() - interval '24 hours';
      IF _l.frozen OR NOT (NEW.deployment_mode = ANY(_l.allowed_modes)) OR _today >= _l.max_permits_per_day THEN
        RETURN NEW; -- no permit: nothing can go live
      END IF;
    END IF;
    SELECT * INTO _d FROM accept_decisions WHERE id = NEW.latest_decision_id;
    SELECT least(coalesce(ap.evidence_max_age_hours, 24), 72) INTO _hours FROM accept_policies ap WHERE ap.id = _d.policy_id;
    _p.id := gen_random_uuid(); _p.organization_id := NEW.organization_id; _p.request_id := NEW.id; _p.decision_id := _d.id;
    _p.agent_id := NEW.agent_id; _p.version_id := NEW.version_id; _p.deployment_mode := NEW.deployment_mode;
    _p.max_traffic_percent := least(NEW.requested_traffic_percent, coalesce(_l.max_traffic_percent, 100)); _p.manifest_hash := _d.manifest_hash;
    _p.issued_at := date_trunc('second', now()); _p.expires_at := _p.issued_at + make_interval(hours => coalesce(_hours, 24));
    INSERT INTO accept_permits(id, organization_id, request_id, decision_id, agent_id, version_id, deployment_mode, max_traffic_percent, manifest_hash, issued_at, expires_at, signature)
    VALUES (_p.id, _p.organization_id, _p.request_id, _p.decision_id, _p.agent_id, _p.version_id, _p.deployment_mode, _p.max_traffic_percent, _p.manifest_hash, _p.issued_at, _p.expires_at, accept_sign(accept_permit_payload(_p)));
  ELSIF OLD.status = 'APPROVED' AND NEW.status <> 'APPROVED' THEN
    UPDATE accept_permits SET revoked_at = now(), revoke_reason = 'Request became ' || NEW.status
      WHERE request_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END $function$;
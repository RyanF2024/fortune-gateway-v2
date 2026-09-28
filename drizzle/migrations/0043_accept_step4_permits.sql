CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE public.accept_signing_keys (
  id serial PRIMARY KEY,
  secret bytea NOT NULL DEFAULT extensions.gen_random_bytes(32),
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.accept_signing_keys FROM anon, authenticated;
GRANT ALL ON public.accept_signing_keys TO service_role;
ALTER TABLE public.accept_signing_keys ENABLE ROW LEVEL SECURITY;
INSERT INTO public.accept_signing_keys DEFAULT VALUES;

CREATE TABLE public.accept_permits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.accept_requests(id) ON DELETE CASCADE,
  decision_id uuid REFERENCES public.accept_decisions(id),
  agent_id uuid NOT NULL,
  version_id uuid NOT NULL,
  deployment_mode text NOT NULL,
  max_traffic_percent integer NOT NULL,
  manifest_hash text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  signature text NOT NULL,
  used_at timestamptz,
  used_for text,
  revoked_at timestamptz,
  revoke_reason text
);
GRANT SELECT ON public.accept_permits TO authenticated;
GRANT ALL ON public.accept_permits TO service_role;
ALTER TABLE public.accept_permits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read accept permits" ON public.accept_permits FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE INDEX accept_permits_version_idx ON public.accept_permits (version_id, expires_at DESC);

CREATE OR REPLACE FUNCTION public.accept_permit_payload(p public.accept_permits) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT concat_ws('|', p.id, p.organization_id, p.request_id, p.agent_id, p.version_id, p.deployment_mode, p.max_traffic_percent, coalesce(p.manifest_hash,''), extract(epoch from p.issued_at)::bigint, extract(epoch from p.expires_at)::bigint)
$$;

CREATE OR REPLACE FUNCTION public.accept_sign(_payload text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
  SELECT encode(extensions.hmac(convert_to(_payload,'UTF8'), (SELECT secret FROM public.accept_signing_keys ORDER BY id DESC LIMIT 1), 'sha256'), 'hex')
$$;
REVOKE ALL ON FUNCTION public.accept_sign(text) FROM PUBLIC, anon, authenticated;

-- permits: only used_at/used_for and revoked_at/revoke_reason may be set once; never deleted
CREATE OR REPLACE FUNCTION public.accept_permit_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'go-live permits are permanent'; END IF;
  IF (to_jsonb(NEW) - 'used_at' - 'used_for' - 'revoked_at' - 'revoke_reason') <> (to_jsonb(OLD) - 'used_at' - 'used_for' - 'revoked_at' - 'revoke_reason')
     OR (OLD.used_at IS NOT NULL AND NEW.used_at IS DISTINCT FROM OLD.used_at)
     OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
    RAISE EXCEPTION 'go-live permits cannot be edited';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accept_permits_guard BEFORE UPDATE OR DELETE ON public.accept_permits FOR EACH ROW EXECUTE FUNCTION public.accept_permit_guard();
CREATE TRIGGER accept_permits_audit AFTER INSERT OR UPDATE ON public.accept_permits FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- issue on APPROVED, revoke when the request leaves APPROVED
CREATE OR REPLACE FUNCTION public.accept_issue_permit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _hours int := 24; _d accept_decisions; _p accept_permits;
BEGIN
  IF NEW.status = 'APPROVED' AND OLD.status IS DISTINCT FROM 'APPROVED' THEN
    SELECT * INTO _d FROM accept_decisions WHERE id = NEW.latest_decision_id;
    SELECT least(coalesce(ap.evidence_max_age_hours, 24), 72) INTO _hours FROM accept_policies ap WHERE ap.id = _d.policy_id;
    _p.id := gen_random_uuid(); _p.organization_id := NEW.organization_id; _p.request_id := NEW.id; _p.decision_id := _d.id;
    _p.agent_id := NEW.agent_id; _p.version_id := NEW.version_id; _p.deployment_mode := NEW.deployment_mode;
    _p.max_traffic_percent := NEW.requested_traffic_percent; _p.manifest_hash := _d.manifest_hash;
    _p.issued_at := date_trunc('second', now()); _p.expires_at := _p.issued_at + make_interval(hours => coalesce(_hours, 24));
    INSERT INTO accept_permits(id, organization_id, request_id, decision_id, agent_id, version_id, deployment_mode, max_traffic_percent, manifest_hash, issued_at, expires_at, signature)
    VALUES (_p.id, _p.organization_id, _p.request_id, _p.decision_id, _p.agent_id, _p.version_id, _p.deployment_mode, _p.max_traffic_percent, _p.manifest_hash, _p.issued_at, _p.expires_at, accept_sign(accept_permit_payload(_p)));
  ELSIF OLD.status = 'APPROVED' AND NEW.status <> 'APPROVED' THEN
    UPDATE accept_permits SET revoked_at = now(), revoke_reason = 'Request became ' || NEW.status
      WHERE request_id = NEW.id AND revoked_at IS NULL AND used_at IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accept_requests_permit AFTER UPDATE OF status ON public.accept_requests FOR EACH ROW EXECUTE FUNCTION public.accept_issue_permit();

-- find a valid (signed, unexpired, unrevoked, unused) permit covering this stage; mark it used
CREATE OR REPLACE FUNCTION public.accept_consume_permit(_version uuid, _stage text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p accept_permits; _rank int := CASE _stage WHEN 'SHADOW' THEN 1 WHEN 'CANARY' THEN 2 ELSE 3 END;
BEGIN
  FOR _p IN SELECT * FROM accept_permits WHERE version_id = _version AND revoked_at IS NULL AND used_at IS NULL AND expires_at > now() ORDER BY issued_at DESC LOOP
    IF (CASE _p.deployment_mode WHEN 'SHADOW' THEN 1 WHEN 'CANARY' THEN 2 ELSE 3 END) >= _rank
       AND _p.signature = accept_sign(accept_permit_payload(_p)) THEN
      UPDATE accept_permits SET used_at = now(), used_for = _stage WHERE id = _p.id;
      RETURN true;
    END IF;
  END LOOP;
  RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.accept_consume_permit(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.agents_version_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.active_version_id IS DISTINCT FROM OLD.active_version_id AND coalesce(current_setting('app.version_rpc', true),'') <> 'on' THEN
    RAISE EXCEPTION 'active version changes only through activate_agent_version';
  END IF;
  IF NEW.active_version_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agent_versions v WHERE v.id = NEW.active_version_id AND v.agent_id = NEW.id) THEN
    RAISE EXCEPTION 'version belongs to another agent';
  END IF;
  IF NEW.active_version_id IS NOT NULL AND NEW.active_version_id IS DISTINCT FROM OLD.active_version_id THEN
    IF NOT public.assure_version_approved(NEW.active_version_id) THEN
      RAISE EXCEPTION 'ASSURE: this version has no assurance approval, so it cannot go live';
    END IF;
    -- rollback to a previously live version, or promotion at the end of a permitted rollout, needs no new permit
    IF NOT EXISTS (SELECT 1 FROM assure_deployment_gates g WHERE g.version_id = NEW.active_version_id AND g.stage = 'FULL' AND g.passed)
       AND NOT EXISTS (SELECT 1 FROM version_rollouts r WHERE r.version_id = NEW.active_version_id)
       AND NOT public.accept_consume_permit(NEW.active_version_id, 'FULL') THEN
      RAISE EXCEPTION 'ACCEPT: no valid go-live permit for this version — submit an approved change request (FULL mode) first';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.assure_deploy_gate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NOT public.assure_version_approved(NEW.version_id) THEN
    RAISE EXCEPTION 'ASSURE: this version has no assurance approval, so it cannot be % tested on real traffic', TG_ARGV[0];
  END IF;
  IF NOT public.accept_consume_permit(NEW.version_id, TG_ARGV[0]) THEN
    RAISE EXCEPTION 'ACCEPT: no valid go-live permit covering % for this version — get a change request approved first', TG_ARGV[0];
  END IF;
  RETURN NEW;
END $function$;
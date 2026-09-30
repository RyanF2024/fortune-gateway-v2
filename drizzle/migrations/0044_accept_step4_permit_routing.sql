ALTER TABLE public.version_rollouts ADD COLUMN IF NOT EXISTS accept_permit_id uuid REFERENCES public.accept_permits(id);
ALTER TABLE public.shadow_tests ADD COLUMN IF NOT EXISTS accept_permit_id uuid REFERENCES public.accept_permits(id);

CREATE OR REPLACE FUNCTION public.accept_take_permit(_version uuid, _stage text, _pct integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p accept_permits; _s text := upper(_stage); _rank int; _over boolean := false;
BEGIN
  _rank := CASE _s WHEN 'SHADOW' THEN 1 WHEN 'CANARY' THEN 2 ELSE 3 END;
  FOR _p IN SELECT * FROM accept_permits WHERE version_id = _version AND revoked_at IS NULL AND used_at IS NULL AND expires_at > now() ORDER BY issued_at DESC LOOP
    IF (CASE _p.deployment_mode WHEN 'SHADOW' THEN 1 WHEN 'CANARY' THEN 2 ELSE 3 END) >= _rank
       AND _p.signature = accept_sign(accept_permit_payload(_p)) THEN
      IF _pct IS NOT NULL AND _p.deployment_mode <> 'FULL' AND _pct > _p.max_traffic_percent THEN _over := true; CONTINUE; END IF;
      UPDATE accept_permits SET used_at = now(), used_for = _s WHERE id = _p.id;
      RETURN _p.id;
    END IF;
  END LOOP;
  IF _over THEN RAISE EXCEPTION 'ACCEPT: requested traffic (% percent) is above what the go-live permit allows', _pct; END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.accept_take_permit(uuid, text, integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.accept_consume_permit(_version uuid, _stage text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.accept_take_permit(_version, _stage, NULL) IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.accept_consume_permit(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.assure_deploy_gate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _pct int; _permit uuid;
BEGIN
  IF NOT public.assure_version_approved(NEW.version_id) THEN
    RAISE EXCEPTION 'ASSURE: this version has no assurance approval, so it cannot be % tested on real traffic', TG_ARGV[0];
  END IF;
  IF TG_TABLE_NAME = 'version_rollouts' THEN
    SELECT max(x) INTO _pct FROM unnest(NEW.stages) x;
  ELSE
    _pct := NEW.sample_pct;
  END IF;
  _permit := public.accept_take_permit(NEW.version_id, TG_ARGV[0], _pct);
  IF _permit IS NULL THEN
    RAISE EXCEPTION 'ACCEPT: no valid go-live permit covering % for this version — get a change request approved first', upper(TG_ARGV[0]);
  END IF;
  NEW.accept_permit_id := _permit;
  RETURN NEW;
END $function$;

-- revoke every permit (used or not) when the request leaves APPROVED; live traffic stops using it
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
      WHERE request_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END $$;
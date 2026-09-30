ALTER TABLE public.playbooks
  ADD COLUMN run_min_role public.member_role NOT NULL DEFAULT 'DEVELOPER',
  ADD COLUMN edit_min_role public.member_role NOT NULL DEFAULT 'DEVELOPER',
  ADD COLUMN publish_min_role public.member_role NOT NULL DEFAULT 'DEVELOPER',
  ADD COLUMN template_key text;

ALTER TABLE public.playbook_runs ADD COLUMN agent_id uuid REFERENCES public.agents(id) ON DELETE SET NULL;
CREATE INDEX playbook_runs_agent_idx ON public.playbook_runs(agent_id, created_at DESC);

CREATE TABLE public.playbook_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  playbook_id uuid NOT NULL REFERENCES public.playbooks(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (playbook_id, agent_id)
);
GRANT SELECT, INSERT, DELETE ON public.playbook_agents TO authenticated;
GRANT ALL ON public.playbook_agents TO service_role;
ALTER TABLE public.playbook_agents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read playbook agents" ON public.playbook_agents FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "editors link playbook agents" ON public.playbook_agents FOR INSERT TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM public.playbooks p WHERE p.id = playbook_id AND p.organization_id = playbook_agents.organization_id AND public.has_org_role(p.organization_id, p.edit_min_role))
  AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_id AND a.organization_id = playbook_agents.organization_id));
CREATE POLICY "editors unlink playbook agents" ON public.playbook_agents FOR DELETE TO authenticated USING (
  EXISTS (SELECT 1 FROM public.playbooks p WHERE p.id = playbook_id AND public.has_org_role(p.organization_id, p.edit_min_role)));
CREATE TRIGGER playbook_agents_audit AFTER INSERT ON public.playbook_agents FOR EACH ROW EXECUTE FUNCTION public.audit_row('playbook_agent');

-- Only admins may change who can run/edit/publish a playbook.
CREATE OR REPLACE FUNCTION public.playbook_roles_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.run_min_role, NEW.edit_min_role, NEW.publish_min_role) IS DISTINCT FROM (OLD.run_min_role, OLD.edit_min_role, OLD.publish_min_role)
     AND auth.uid() IS NOT NULL AND NOT has_org_role(NEW.organization_id, 'ADMIN') THEN
    RAISE EXCEPTION 'Only admins can change playbook roles';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER playbook_roles_guard BEFORE UPDATE ON public.playbooks FOR EACH ROW EXECUTE FUNCTION public.playbook_roles_guard();

DROP POLICY "developers edit draft versions" ON public.playbook_versions;
CREATE POLICY "editors edit draft versions" ON public.playbook_versions FOR UPDATE TO authenticated
  USING (status = 'DRAFT' AND EXISTS (SELECT 1 FROM public.playbooks p WHERE p.id = playbook_id AND public.has_org_role(p.organization_id, p.edit_min_role)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.playbooks p WHERE p.id = playbook_id AND public.has_org_role(p.organization_id, p.edit_min_role)));

CREATE OR REPLACE FUNCTION public.publish_playbook_version(_version uuid, _note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v playbook_versions; _min member_role;
BEGIN
  SELECT * INTO _v FROM playbook_versions WHERE id = _version;
  IF NOT FOUND THEN RAISE EXCEPTION 'Version not found'; END IF;
  SELECT publish_min_role INTO _min FROM playbooks WHERE id = _v.playbook_id;
  IF NOT has_org_role(_v.organization_id, greatest_role(_min)) THEN RAISE EXCEPTION 'Your role cannot publish this playbook (needs %)', _min; END IF;
  IF _v.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only drafts can be published'; END IF;
  IF jsonb_array_length(coalesce(_v.configuration->'steps', '[]'::jsonb)) = 0 THEN RAISE EXCEPTION 'Add at least one step before publishing'; END IF;
  PERFORM set_config('app.playbook_rpc', 'on', true);
  UPDATE playbook_versions SET status = 'PUBLISHED', published_at = now(), published_by = auth.uid(), change_note = coalesce(nullif(_note, ''), change_note) WHERE id = _version;
  UPDATE playbooks SET current_version_id = _version, status = 'PUBLISHED', purpose = _v.purpose WHERE id = _v.playbook_id;
  PERFORM set_config('app.playbook_rpc', 'off', true);
END $$;

CREATE OR REPLACE FUNCTION public.rollback_playbook(_version uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v playbook_versions; _min member_role;
BEGIN
  SELECT * INTO _v FROM playbook_versions WHERE id = _version;
  IF NOT FOUND THEN RAISE EXCEPTION 'Version not found'; END IF;
  SELECT publish_min_role INTO _min FROM playbooks WHERE id = _v.playbook_id;
  IF NOT has_org_role(_v.organization_id, greatest_role(_min)) THEN RAISE EXCEPTION 'Your role cannot roll back this playbook (needs %)', _min; END IF;
  IF _v.status <> 'PUBLISHED' THEN RAISE EXCEPTION 'Only published versions can be made current'; END IF;
  PERFORM set_config('app.playbook_rpc', 'on', true);
  UPDATE playbooks SET current_version_id = _version, purpose = _v.purpose WHERE id = _v.playbook_id;
  PERFORM set_config('app.playbook_rpc', 'off', true);
END $$;

-- Floor: publishing always needs at least DEVELOPER, whatever the playbook says.
CREATE OR REPLACE FUNCTION public.greatest_role(_r member_role) RETURNS member_role LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN role_rank(_r) < role_rank('DEVELOPER') THEN 'DEVELOPER'::member_role ELSE _r END
$$;
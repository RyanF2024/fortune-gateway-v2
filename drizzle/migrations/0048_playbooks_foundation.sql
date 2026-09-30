CREATE TABLE public.playbooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  slug text NOT NULL,
  description text NOT NULL DEFAULT '',
  purpose text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'General',
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  current_version_id uuid,
  source_objective_id uuid REFERENCES public.work_objectives(id) ON DELETE SET NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (organization_id, slug)
);
CREATE TABLE public.playbook_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  playbook_id uuid NOT NULL REFERENCES public.playbooks(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED')),
  purpose text NOT NULL DEFAULT '',
  configuration jsonb NOT NULL DEFAULT '{"inputs":[],"steps":[],"output":{},"evaluations":[]}'::jsonb,
  parent_version_id uuid REFERENCES public.playbook_versions(id) ON DELETE SET NULL,
  change_note text NOT NULL DEFAULT '',
  published_at timestamptz,
  published_by uuid,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (playbook_id, version_number)
);
CREATE UNIQUE INDEX playbook_one_draft ON public.playbook_versions (playbook_id) WHERE status = 'DRAFT';
ALTER TABLE public.playbooks ADD CONSTRAINT playbooks_current_version_fk FOREIGN KEY (current_version_id) REFERENCES public.playbook_versions(id) ON DELETE SET NULL;

CREATE TABLE public.playbook_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  playbook_id uuid NOT NULL REFERENCES public.playbooks(id) ON DELETE CASCADE,
  playbook_version_id uuid NOT NULL REFERENCES public.playbook_versions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING','COMPLETED','FAILED','CANCELLED')),
  input_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  step_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  output_snapshot jsonb,
  evaluation_summary jsonb,
  cost numeric NOT NULL DEFAULT 0,
  latency_ms integer NOT NULL DEFAULT 0,
  tokens_input integer NOT NULL DEFAULT 0,
  tokens_output integer NOT NULL DEFAULT 0,
  created_by uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX playbook_runs_pb_idx ON public.playbook_runs (playbook_id, created_at DESC);
CREATE INDEX playbooks_org_idx ON public.playbooks (organization_id, updated_at DESC);

GRANT SELECT, INSERT, UPDATE ON public.playbooks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.playbook_versions TO authenticated;
GRANT SELECT ON public.playbook_runs TO authenticated;
GRANT ALL ON public.playbooks, public.playbook_versions, public.playbook_runs TO service_role;

ALTER TABLE public.playbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playbook_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playbook_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read playbooks" ON public.playbooks FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "developers create playbooks" ON public.playbooks FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id, 'DEVELOPER') AND created_by = auth.uid());
CREATE POLICY "developers edit playbooks" ON public.playbooks FOR UPDATE TO authenticated USING (public.has_org_role(organization_id, 'DEVELOPER')) WITH CHECK (public.has_org_role(organization_id, 'DEVELOPER'));

CREATE POLICY "members read playbook versions" ON public.playbook_versions FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "developers create playbook versions" ON public.playbook_versions FOR INSERT TO authenticated
  WITH CHECK (public.has_org_role(organization_id, 'DEVELOPER') AND created_by = auth.uid() AND EXISTS (SELECT 1 FROM public.playbooks p WHERE p.id = playbook_id AND p.organization_id = playbook_versions.organization_id));
CREATE POLICY "developers edit draft versions" ON public.playbook_versions FOR UPDATE TO authenticated USING (public.has_org_role(organization_id, 'DEVELOPER') AND status = 'DRAFT') WITH CHECK (public.has_org_role(organization_id, 'DEVELOPER'));
CREATE POLICY "developers discard drafts" ON public.playbook_versions FOR DELETE TO authenticated USING (public.has_org_role(organization_id, 'DEVELOPER') AND status = 'DRAFT');

CREATE POLICY "members read playbook runs" ON public.playbook_runs FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

-- Published versions are immutable; publishing and changing the current version happen only through the RPCs below.
CREATE OR REPLACE FUNCTION public.playbook_version_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'PUBLISHED' THEN RAISE EXCEPTION 'Published playbook versions cannot be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'New playbook versions start as drafts'; END IF;
    NEW.published_at := NULL; NEW.published_by := NULL;
    RETURN NEW;
  END IF;
  IF OLD.status = 'PUBLISHED' THEN RAISE EXCEPTION 'Published playbook versions cannot be changed; create a new version'; END IF;
  IF NEW.status = 'PUBLISHED' AND coalesce(current_setting('app.playbook_rpc', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Use publish to publish a playbook version';
  END IF;
  NEW.playbook_id := OLD.playbook_id; NEW.organization_id := OLD.organization_id; NEW.version_number := OLD.version_number;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER playbook_version_guard BEFORE INSERT OR UPDATE OR DELETE ON public.playbook_versions FOR EACH ROW EXECUTE FUNCTION public.playbook_version_guard();

CREATE OR REPLACE FUNCTION public.playbook_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.current_version_id := NULL; NEW.status := 'DRAFT'; NEW.archived_at := NULL;
    RETURN NEW;
  END IF;
  NEW.organization_id := OLD.organization_id;
  IF coalesce(current_setting('app.playbook_rpc', true), '') <> 'on' THEN
    NEW.current_version_id := OLD.current_version_id;
    IF NEW.status = 'PUBLISHED' AND OLD.status <> 'PUBLISHED' THEN NEW.status := OLD.status; END IF;
    IF NEW.status = 'ARCHIVED' AND OLD.status <> 'ARCHIVED' THEN NEW.archived_at := now(); END IF;
    IF OLD.status = 'ARCHIVED' AND NEW.status <> 'ARCHIVED' THEN
      NEW.status := CASE WHEN OLD.current_version_id IS NULL THEN 'DRAFT' ELSE 'PUBLISHED' END; NEW.archived_at := NULL;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER playbook_guard BEFORE INSERT OR UPDATE ON public.playbooks FOR EACH ROW EXECUTE FUNCTION public.playbook_guard();

CREATE OR REPLACE FUNCTION public.publish_playbook_version(_version uuid, _note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v playbook_versions;
BEGIN
  SELECT * INTO _v FROM playbook_versions WHERE id = _version;
  IF NOT FOUND THEN RAISE EXCEPTION 'Version not found'; END IF;
  IF NOT has_org_role(_v.organization_id, 'DEVELOPER') THEN RAISE EXCEPTION 'You need developer rights to publish'; END IF;
  IF _v.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only drafts can be published'; END IF;
  IF jsonb_array_length(coalesce(_v.configuration->'steps', '[]'::jsonb)) = 0 THEN RAISE EXCEPTION 'Add at least one step before publishing'; END IF;
  PERFORM set_config('app.playbook_rpc', 'on', true);
  UPDATE playbook_versions SET status = 'PUBLISHED', published_at = now(), published_by = auth.uid(), change_note = coalesce(nullif(_note, ''), change_note) WHERE id = _version;
  UPDATE playbooks SET current_version_id = _version, status = 'PUBLISHED', purpose = _v.purpose WHERE id = _v.playbook_id;
  PERFORM set_config('app.playbook_rpc', 'off', true);
END $$;

CREATE OR REPLACE FUNCTION public.rollback_playbook(_version uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v playbook_versions;
BEGIN
  SELECT * INTO _v FROM playbook_versions WHERE id = _version;
  IF NOT FOUND THEN RAISE EXCEPTION 'Version not found'; END IF;
  IF NOT has_org_role(_v.organization_id, 'DEVELOPER') THEN RAISE EXCEPTION 'You need developer rights to roll back'; END IF;
  IF _v.status <> 'PUBLISHED' THEN RAISE EXCEPTION 'Only published versions can be made current'; END IF;
  PERFORM set_config('app.playbook_rpc', 'on', true);
  UPDATE playbooks SET current_version_id = _version, purpose = _v.purpose WHERE id = _v.playbook_id;
  PERFORM set_config('app.playbook_rpc', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.publish_playbook_version(uuid, text), public.rollback_playbook(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.publish_playbook_version(uuid, text), public.rollback_playbook(uuid) TO authenticated;

CREATE TRIGGER playbooks_audit AFTER INSERT OR UPDATE ON public.playbooks FOR EACH ROW EXECUTE FUNCTION public.audit_row('playbook');
CREATE TRIGGER playbook_versions_audit AFTER INSERT OR UPDATE ON public.playbook_versions FOR EACH ROW EXECUTE FUNCTION public.audit_row('playbook_version');
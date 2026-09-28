CREATE TABLE public.assure_incident_resolutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('VIOLATION','ROLLOUT')),
  source_id uuid NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  resolved_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id)
);
GRANT SELECT, INSERT ON public.assure_incident_resolutions TO authenticated;
GRANT ALL ON public.assure_incident_resolutions TO service_role;
ALTER TABLE public.assure_incident_resolutions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read incident resolutions" ON public.assure_incident_resolutions FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "operators resolve incidents" ON public.assure_incident_resolutions FOR INSERT TO authenticated WITH CHECK (
  public.has_org_role(organization_id, 'OPERATOR') AND resolved_by = auth.uid() AND (
    (source_type = 'VIOLATION' AND EXISTS (SELECT 1 FROM public.assure_violations v WHERE v.id = source_id AND v.organization_id = assure_incident_resolutions.organization_id))
    OR (source_type = 'ROLLOUT' AND EXISTS (SELECT 1 FROM public.version_rollouts r WHERE r.id = source_id AND r.organization_id = assure_incident_resolutions.organization_id))));
CREATE TRIGGER assure_incident_resolutions_immutable BEFORE UPDATE OR DELETE ON public.assure_incident_resolutions FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE TRIGGER assure_incident_resolutions_audit AFTER INSERT ON public.assure_incident_resolutions FOR EACH ROW EXECUTE FUNCTION public.audit_row('assure_incident');
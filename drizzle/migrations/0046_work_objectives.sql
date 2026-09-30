CREATE TABLE public.work_objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  objective text NOT NULL CHECK (length(objective) BETWEEN 3 AND 4000),
  inputs jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_pref text NOT NULL DEFAULT '',
  advanced jsonb NOT NULL DEFAULT '{}'::jsonb,
  plan jsonb NOT NULL DEFAULT '[]'::jsonb,
  estimate jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PLANNED','RUNNING','COMPLETED','FAILED')),
  last_task_id uuid REFERENCES public.ai_tasks(id) ON DELETE SET NULL,
  last_result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.work_objectives TO authenticated;
GRANT ALL ON public.work_objectives TO service_role;
ALTER TABLE public.work_objectives ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read objectives" ON public.work_objectives FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "developers create objectives" ON public.work_objectives FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id, 'DEVELOPER') AND created_by = auth.uid());
CREATE POLICY "creator or developer edits objectives" ON public.work_objectives FOR UPDATE TO authenticated USING (public.is_org_member(organization_id) AND (created_by = auth.uid() OR public.has_org_role(organization_id, 'DEVELOPER'))) WITH CHECK (public.is_org_member(organization_id));
CREATE INDEX work_objectives_org_idx ON public.work_objectives (organization_id, updated_at DESC);
CREATE TRIGGER work_objectives_touch BEFORE UPDATE ON public.work_objectives FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER work_objectives_audit AFTER INSERT OR UPDATE ON public.work_objectives FOR EACH ROW EXECUTE FUNCTION public.audit_row('work_objective');
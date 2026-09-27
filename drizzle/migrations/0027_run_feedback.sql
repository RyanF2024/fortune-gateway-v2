CREATE TABLE public.run_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.ai_tasks(id) ON DELETE CASCADE,
  agent_id uuid REFERENCES public.agents(id) ON DELETE SET NULL,
  agent_version_id uuid REFERENCES public.agent_versions(id) ON DELETE SET NULL,
  rating smallint NOT NULL CHECK (rating IN (-1, 1)),
  correction text CHECK (correction IS NULL OR length(correction) <= 20000),
  comment text CHECK (comment IS NULL OR length(comment) <= 2000),
  source text NOT NULL DEFAULT 'USER' CHECK (source IN ('USER','API')),
  created_by uuid,
  api_key_id uuid REFERENCES public.api_keys(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX run_feedback_org_idx ON public.run_feedback(organization_id, created_at DESC);
CREATE INDEX run_feedback_task_idx ON public.run_feedback(task_id);
GRANT SELECT, INSERT ON public.run_feedback TO authenticated;
GRANT ALL ON public.run_feedback TO service_role;
ALTER TABLE public.run_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read feedback" ON public.run_feedback FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "members add own feedback" ON public.run_feedback FOR INSERT TO authenticated WITH CHECK (
  public.is_org_member(organization_id) AND created_by = auth.uid() AND source = 'USER' AND api_key_id IS NULL
  AND EXISTS (SELECT 1 FROM public.ai_tasks t WHERE t.id = task_id AND t.organization_id = run_feedback.organization_id)
);
CREATE TRIGGER run_feedback_immutable BEFORE UPDATE OR DELETE ON public.run_feedback FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
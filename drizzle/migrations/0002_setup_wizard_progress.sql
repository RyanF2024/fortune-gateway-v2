CREATE TABLE public.setup_wizard_progress (
  user_id uuid PRIMARY KEY,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  step integer NOT NULL DEFAULT 0,
  launched boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.setup_wizard_progress TO authenticated;
GRANT ALL ON public.setup_wizard_progress TO service_role;
ALTER TABLE public.setup_wizard_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own progress select" ON public.setup_wizard_progress FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own progress insert" ON public.setup_wizard_progress FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own progress update" ON public.setup_wizard_progress FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own progress delete" ON public.setup_wizard_progress FOR DELETE TO authenticated USING (user_id = auth.uid());
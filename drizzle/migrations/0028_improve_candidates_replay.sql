CREATE TABLE public.improvement_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  base_version_id uuid NOT NULL REFERENCES public.agent_versions(id),
  title text NOT NULL,
  rationale text NOT NULL DEFAULT '',
  diagnosis_rule text,
  origin text NOT NULL CHECK (origin IN ('TEMPLATE','HUMAN','AI')),
  proposal jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED','SCREEN_PASSED','SCREEN_FAILED','TESTED','SAVED_AS_VERSION','WITHDRAWN')),
  screening jsonb NOT NULL DEFAULT '{}'::jsonb,
  saved_version_id uuid REFERENCES public.agent_versions(id),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX improvement_candidates_org_idx ON public.improvement_candidates(organization_id, created_at DESC);
GRANT SELECT ON public.improvement_candidates TO authenticated;
GRANT ALL ON public.improvement_candidates TO service_role;
ALTER TABLE public.improvement_candidates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read candidates" ON public.improvement_candidates FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER improvement_candidates_touch BEFORE UPDATE ON public.improvement_candidates FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.replay_experiments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES public.improvement_candidates(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  base_version_id uuid NOT NULL REFERENCES public.agent_versions(id),
  source_task_ids uuid[] NOT NULL,
  cursor integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING','COMPLETED','STOPPED_COST_CAP','FAILED','CANCELLED')),
  cost_cap_usd numeric NOT NULL DEFAULT 1 CHECK (cost_cap_usd > 0 AND cost_cap_usd <= 25),
  spent_usd numeric NOT NULL DEFAULT 0,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX replay_experiments_org_idx ON public.replay_experiments(organization_id, created_at DESC);
GRANT SELECT ON public.replay_experiments TO authenticated;
GRANT ALL ON public.replay_experiments TO service_role;
ALTER TABLE public.replay_experiments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read experiments" ON public.replay_experiments FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE TABLE public.replay_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  experiment_id uuid NOT NULL REFERENCES public.replay_experiments(id) ON DELETE CASCADE,
  source_task_id uuid NOT NULL REFERENCES public.ai_tasks(id) ON DELETE CASCADE,
  arm text NOT NULL CHECK (arm IN ('BASELINE','CANDIDATE')),
  model_identifier text NOT NULL,
  reasoning_effort text NOT NULL,
  status text NOT NULL CHECK (status IN ('COMPLETED','FAILED')),
  output text,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_usd numeric NOT NULL DEFAULT 0,
  latency_ms integer,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (experiment_id, source_task_id, arm)
);
GRANT SELECT ON public.replay_runs TO authenticated;
GRANT ALL ON public.replay_runs TO service_role;
ALTER TABLE public.replay_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read replay runs" ON public.replay_runs FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER replay_runs_immutable BEFORE UPDATE ON public.replay_runs FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
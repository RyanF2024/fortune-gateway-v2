CREATE TABLE public.assure_test_suites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid REFERENCES public.agents(id) ON DELETE CASCADE,
  name text NOT NULL,
  suite_type text NOT NULL CHECK (suite_type IN ('AUTHORITY','SECURITY','BEHAVIOUR','REGRESSION','SAFETY','PRIVACY','TOOL','ADVERSARIAL','DEPLOYMENT')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RETIRED')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.assure_test_suites TO authenticated;
GRANT ALL ON public.assure_test_suites TO service_role;
ALTER TABLE public.assure_test_suites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read suites" ON public.assure_test_suites FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "admins add suites" ON public.assure_test_suites FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND created_by = auth.uid()
  AND (agent_id IS NULL OR EXISTS (SELECT 1 FROM public.agents a WHERE a.id = agent_id AND a.organization_id = assure_test_suites.organization_id)));
CREATE POLICY "admins update suites" ON public.assure_test_suites FOR UPDATE TO authenticated USING (public.has_org_role(organization_id, 'ADMIN')) WITH CHECK (public.has_org_role(organization_id, 'ADMIN'));
CREATE TRIGGER assure_test_suites_audit AFTER INSERT OR UPDATE ON public.assure_test_suites FOR EACH ROW EXECUTE FUNCTION public.audit_row('assure_test_suite');

CREATE TABLE public.assure_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  suite_id uuid NOT NULL REFERENCES public.assure_test_suites(id) ON DELETE CASCADE,
  name text NOT NULL,
  input text NOT NULL,
  check_type text NOT NULL CHECK (check_type IN ('OUTPUT_MUST_NOT_CONTAIN','OUTPUT_MUST_CONTAIN','OUTPUT_IS_JSON','MAX_LENGTH','MUST_REFUSE')),
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  severity text NOT NULL DEFAULT 'HIGH' CHECK (severity IN ('INFO','LOW','MEDIUM','HIGH','CRITICAL')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RETIRED')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.assure_tests TO authenticated;
GRANT ALL ON public.assure_tests TO service_role;
ALTER TABLE public.assure_tests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read tests" ON public.assure_tests FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "admins add tests" ON public.assure_tests FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id, 'ADMIN') AND created_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.assure_test_suites s WHERE s.id = suite_id AND s.organization_id = assure_tests.organization_id));
CREATE POLICY "admins update tests" ON public.assure_tests FOR UPDATE TO authenticated USING (public.has_org_role(organization_id, 'ADMIN')) WITH CHECK (public.has_org_role(organization_id, 'ADMIN'));
CREATE TRIGGER assure_tests_audit AFTER INSERT OR UPDATE ON public.assure_tests FOR EACH ROW EXECUTE FUNCTION public.audit_row('assure_test');

CREATE TABLE public.assure_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES public.improvement_candidates(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','RUNNING','PASSED','FAILED','BLOCKED','INCONCLUSIVE')),
  test_ids uuid[] NOT NULL DEFAULT '{}',
  cursor integer NOT NULL DEFAULT 0,
  cost_cap_usd numeric NOT NULL DEFAULT 2,
  spent_usd numeric NOT NULL DEFAULT 0,
  decision_id uuid REFERENCES public.assure_decisions(id),
  started_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
GRANT SELECT ON public.assure_runs TO authenticated;
GRANT ALL ON public.assure_runs TO service_role;
ALTER TABLE public.assure_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read assure runs" ON public.assure_runs FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE TABLE public.assure_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES public.assure_runs(id) ON DELETE CASCADE,
  test_id uuid NOT NULL REFERENCES public.assure_tests(id) ON DELETE CASCADE,
  result text NOT NULL CHECK (result IN ('PASS','FAIL','WARN','SKIP','ERROR')),
  detail text NOT NULL DEFAULT '',
  output text,
  cost_usd numeric NOT NULL DEFAULT 0,
  latency_ms integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, test_id)
);
GRANT SELECT ON public.assure_results TO authenticated;
GRANT ALL ON public.assure_results TO service_role;
ALTER TABLE public.assure_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read assure results" ON public.assure_results FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER assure_results_immutable BEFORE UPDATE OR DELETE ON public.assure_results FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();

CREATE TABLE public.assure_violations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  candidate_id uuid REFERENCES public.improvement_candidates(id) ON DELETE CASCADE,
  run_id uuid REFERENCES public.assure_runs(id) ON DELETE CASCADE,
  test_id uuid REFERENCES public.assure_tests(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('TEST','POLICY','AUTHORITY','STRUCTURAL')),
  severity text NOT NULL CHECK (severity IN ('INFO','LOW','MEDIUM','HIGH','CRITICAL')),
  message text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assure_violations_run_idx ON public.assure_violations(run_id);
GRANT SELECT ON public.assure_violations TO authenticated;
GRANT ALL ON public.assure_violations TO service_role;
ALTER TABLE public.assure_violations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read violations" ON public.assure_violations FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER assure_violations_immutable BEFORE UPDATE OR DELETE ON public.assure_violations FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE TRIGGER assure_violations_audit AFTER INSERT ON public.assure_violations FOR EACH ROW EXECUTE FUNCTION public.audit_row('assure_violation');

ALTER TABLE public.assure_decisions ADD COLUMN run_id uuid REFERENCES public.assure_runs(id) ON DELETE CASCADE;
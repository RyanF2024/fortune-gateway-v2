ALTER TABLE public.assure_test_suites ADD COLUMN IF NOT EXISTS is_protected boolean NOT NULL DEFAULT false;
ALTER TABLE public.assure_runs ADD COLUMN IF NOT EXISTS snapshot_hash text, ADD COLUMN IF NOT EXISTS protected_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.assure_test_is_protected(_test uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT s.is_protected FROM public.assure_tests t JOIN public.assure_test_suites s ON s.id = t.suite_id WHERE t.id = _test), false)
$$;

DROP POLICY IF EXISTS "members read tests" ON public.assure_tests;
CREATE POLICY "members read open tests, admins read protected" ON public.assure_tests FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) AND (NOT public.assure_test_is_protected(id) OR public.has_org_role(organization_id, 'ADMIN')));

DROP POLICY IF EXISTS "members read assure results" ON public.assure_results;
CREATE POLICY "members read open results, admins read protected" ON public.assure_results FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) AND (NOT public.assure_test_is_protected(test_id) OR public.has_org_role(organization_id, 'ADMIN')));

-- Protected suites can't be un-protected; protected tests can only be retired, never edited.
CREATE OR REPLACE FUNCTION public.assure_protect_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'assure_test_suites' THEN
    IF OLD.is_protected AND NOT NEW.is_protected THEN RAISE EXCEPTION 'A protected suite cannot be unprotected'; END IF;
    IF OLD.is_protected AND (NEW.name IS DISTINCT FROM OLD.name OR NEW.agent_id IS DISTINCT FROM OLD.agent_id OR NEW.suite_type IS DISTINCT FROM OLD.suite_type) THEN
      RAISE EXCEPTION 'Protected suites can only be retired'; END IF;
  ELSIF public.assure_test_is_protected(OLD.id) AND (NEW.input IS DISTINCT FROM OLD.input OR NEW.params IS DISTINCT FROM OLD.params
     OR NEW.check_type IS DISTINCT FROM OLD.check_type OR NEW.severity IS DISTINCT FROM OLD.severity OR NEW.name IS DISTINCT FROM OLD.name OR NEW.suite_id IS DISTINCT FROM OLD.suite_id) THEN
    RAISE EXCEPTION 'Protected tests can only be retired, not edited';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assure_suites_protect BEFORE UPDATE ON public.assure_test_suites FOR EACH ROW EXECUTE FUNCTION public.assure_protect_guard();
CREATE TRIGGER assure_tests_protect BEFORE UPDATE ON public.assure_tests FOR EACH ROW EXECUTE FUNCTION public.assure_protect_guard();
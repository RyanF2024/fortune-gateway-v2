CREATE TABLE public.budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('ORGANIZATION','APPLICATION','AGENT')),
  application_id uuid REFERENCES public.applications(id) ON DELETE CASCADE,
  agent_id uuid REFERENCES public.agents(id) ON DELETE CASCADE,
  monthly_limit_usd numeric NOT NULL CHECK (monthly_limit_usd > 0),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((scope = 'ORGANIZATION' AND application_id IS NULL AND agent_id IS NULL)
      OR (scope = 'APPLICATION' AND application_id IS NOT NULL AND agent_id IS NULL)
      OR (scope = 'AGENT' AND agent_id IS NOT NULL AND application_id IS NULL))
);
CREATE UNIQUE INDEX budgets_target_uniq ON public.budgets (organization_id, scope, coalesce(application_id, agent_id, organization_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.budgets TO authenticated;
GRANT ALL ON public.budgets TO service_role;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read budgets" ON public.budgets FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "admins insert budgets" ON public.budgets FOR INSERT TO authenticated WITH CHECK (
  public.has_org_role(organization_id, 'ADMIN')
  AND (application_id IS NULL OR EXISTS (SELECT 1 FROM public.applications a WHERE a.id = application_id AND a.organization_id = budgets.organization_id))
  AND (agent_id IS NULL OR EXISTS (SELECT 1 FROM public.agents g WHERE g.id = agent_id AND g.organization_id = budgets.organization_id)));
CREATE POLICY "admins update budgets" ON public.budgets FOR UPDATE TO authenticated USING (public.has_org_role(organization_id, 'ADMIN')) WITH CHECK (public.has_org_role(organization_id, 'ADMIN'));
CREATE POLICY "admins delete budgets" ON public.budgets FOR DELETE TO authenticated USING (public.has_org_role(organization_id, 'ADMIN'));
CREATE TRIGGER budgets_touch BEFORE UPDATE ON public.budgets FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER budgets_audit AFTER INSERT OR UPDATE OR DELETE ON public.budgets FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Deterministic budget alerts at 70% / 85% / 100%. Measures only — never blocks execution.
CREATE OR REPLACE FUNCTION public.evaluate_budget_alerts(_org uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare b record; spent numeric; pct numeric; label text;
begin
  for b in select * from public.budgets where organization_id = _org loop
    select coalesce(sum(t.cost_amount), 0) into spent from public.ai_tasks t
      where t.organization_id = _org and t.created_at >= date_trunc('month', now())
        and (b.scope = 'ORGANIZATION' or (b.scope = 'APPLICATION' and t.application_id = b.application_id) or (b.scope = 'AGENT' and t.agent_id = b.agent_id));
    pct := spent / b.monthly_limit_usd;
    label := case b.scope when 'ORGANIZATION' then 'Organisation'
      when 'APPLICATION' then coalesce((select name from public.applications where id = b.application_id), 'Application')
      else coalesce((select name from public.agents where id = b.agent_id), 'Agent') end;
    perform public._alert(_org, 'BUDGET_THRESHOLD:' || b.id, pct >= 0.70,
      case when pct >= 1 then 'CRITICAL' when pct >= 0.85 then 'WARNING' else 'INFO' end,
      format('%s has used %s%% of its $%s monthly budget ($%s spent).', label, floor(pct * 100), b.monthly_limit_usd, round(spent, 4)),
      jsonb_build_object('budget_id', b.id, 'spent_usd', spent, 'limit_usd', b.monthly_limit_usd, 'pct', pct));
  end loop;
end $$;
REVOKE ALL ON FUNCTION public.evaluate_budget_alerts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_budget_alerts(uuid) TO service_role;
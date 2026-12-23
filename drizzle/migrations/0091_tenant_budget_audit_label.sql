DROP TRIGGER tenant_budgets_audit ON public.tenant_budgets;
CREATE TRIGGER tenant_budgets_audit AFTER INSERT OR UPDATE OR DELETE ON public.tenant_budgets
  FOR EACH ROW EXECUTE FUNCTION public.audit_row('tenant_budget');
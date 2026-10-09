DROP TRIGGER IF EXISTS compute_nodes_audit ON public.compute_nodes;
CREATE TRIGGER compute_nodes_audit AFTER INSERT OR DELETE OR UPDATE ON public.compute_nodes FOR EACH ROW EXECUTE FUNCTION public.audit_row('compute_node');
DROP TRIGGER IF EXISTS runtimes_audit ON public.runtimes;
CREATE TRIGGER runtimes_audit AFTER INSERT OR DELETE OR UPDATE ON public.runtimes FOR EACH ROW EXECUTE FUNCTION public.audit_row('runtime');
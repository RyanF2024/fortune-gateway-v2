REVOKE ALL ON public.execution_targets, public.execution_strategies, public.capabilities FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.execution_strategies, public.capabilities FROM authenticated;
REVOKE TRUNCATE ON public.execution_targets FROM authenticated;
GRANT SELECT ON public.execution_strategies, public.capabilities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.execution_targets TO authenticated;
GRANT ALL ON public.execution_targets, public.execution_strategies, public.capabilities TO service_role;
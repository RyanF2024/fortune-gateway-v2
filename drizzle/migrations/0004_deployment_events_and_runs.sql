ALTER TABLE public.deployments ADD COLUMN run_count integer NOT NULL DEFAULT 1;
ALTER TABLE public.deployments ADD COLUMN last_run_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.deployments ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE public.deployment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  deployment_id uuid NOT NULL REFERENCES public.deployments(id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'info',
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deployment_events_dep_idx ON public.deployment_events (deployment_id, created_at DESC);
GRANT SELECT, INSERT ON public.deployment_events TO authenticated;
GRANT ALL ON public.deployment_events TO service_role;
ALTER TABLE public.deployment_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own events read" ON public.deployment_events FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own events insert" ON public.deployment_events FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.deployments d WHERE d.id = deployment_id AND d.user_id = auth.uid()));
CREATE OR REPLACE FUNCTION public.log_deployment_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  insert into public.deployment_events (user_id, deployment_id, level, message)
  values (new.user_id, new.id, 'info', 'Deployment created (' || case when new.rollout = 'canary' then 'canary ' || new.canary_percent || '%' else 'full rollout' end || ') — run #1 queued');
  return new;
end $$;
CREATE TRIGGER deployment_created_log AFTER INSERT ON public.deployments FOR EACH ROW EXECUTE FUNCTION public.log_deployment_created();
CREATE OR REPLACE FUNCTION public.rerun_deployment(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
declare n integer;
begin
  update public.deployments set status = 'queued', run_count = run_count + 1, last_run_at = now(), updated_at = now()
   where id = _id and user_id = auth.uid() returning run_count into n;
  if n is null then raise exception 'not found'; end if;
  insert into public.deployment_events (user_id, deployment_id, level, message) values (auth.uid(), _id, 'info', 'Rerun requested — run #' || n || ' queued');
end $$;
GRANT EXECUTE ON FUNCTION public.rerun_deployment(uuid) TO authenticated;
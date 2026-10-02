CREATE TABLE public.assure_monitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL UNIQUE REFERENCES public.agents(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  interval_hours integer NOT NULL DEFAULT 24 CHECK (interval_hours BETWEEN 1 AND 168),
  cost_cap_usd numeric NOT NULL DEFAULT 0.5 CHECK (cost_cap_usd > 0 AND cost_cap_usd <= 5),
  last_check_at timestamptz,
  next_check_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.assure_monitors TO authenticated;
GRANT ALL ON public.assure_monitors TO service_role;
ALTER TABLE public.assure_monitors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read monitors" ON public.assure_monitors FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER assure_monitors_touch BEFORE UPDATE ON public.assure_monitors FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE INDEX assure_monitors_due ON public.assure_monitors(next_check_at) WHERE enabled;

CREATE TABLE public.assure_monitor_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  version_id uuid,
  trigger text NOT NULL DEFAULT 'SCHEDULE',
  status text NOT NULL,
  total integer NOT NULL DEFAULT 0,
  passed integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  drift_count integer NOT NULL DEFAULT 0,
  results jsonb NOT NULL DEFAULT '[]'::jsonb,
  drifted jsonb NOT NULL DEFAULT '[]'::jsonb,
  cost_usd numeric NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.assure_monitor_checks TO authenticated;
GRANT ALL ON public.assure_monitor_checks TO service_role;
ALTER TABLE public.assure_monitor_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read monitor checks" ON public.assure_monitor_checks FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE TRIGGER assure_monitor_checks_immutable BEFORE UPDATE OR DELETE ON public.assure_monitor_checks FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE INDEX assure_monitor_checks_agent ON public.assure_monitor_checks(agent_id, created_at DESC);

CREATE TABLE public.cron_tokens (
  name text PRIMARY KEY,
  token text NOT NULL DEFAULT encode(gen_random_bytes(32), 'hex'),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.cron_tokens TO service_role;
ALTER TABLE public.cron_tokens ENABLE ROW LEVEL SECURITY;
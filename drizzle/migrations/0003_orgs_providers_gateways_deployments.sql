CREATE TABLE public.organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  environment text NOT NULL DEFAULT 'development',
  region text NOT NULL DEFAULT 'eu-west',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  provider text NOT NULL,
  key_ref text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.gateways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  provider_id uuid REFERENCES public.providers(id) ON DELETE SET NULL,
  name text NOT NULL,
  strategy text NOT NULL DEFAULT 'deterministic',
  fallback boolean NOT NULL DEFAULT true,
  max_cost_per_request numeric NOT NULL DEFAULT 0.05,
  pii_redaction boolean NOT NULL DEFAULT true,
  budget_cap numeric NOT NULL DEFAULT 500,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.deployments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.providers(id) ON DELETE CASCADE,
  gateway_id uuid NOT NULL REFERENCES public.gateways(id) ON DELETE CASCADE,
  rollout text NOT NULL DEFAULT 'canary',
  canary_percent integer NOT NULL DEFAULT 5,
  eval_gate boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'queued',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organisations, public.providers, public.gateways, public.deployments TO authenticated;
GRANT ALL ON public.organisations, public.providers, public.gateways, public.deployments TO service_role;
ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gateways ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deployments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own orgs" ON public.organisations FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own providers" ON public.providers FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.organisations o WHERE o.id = organisation_id AND o.user_id = auth.uid()));
CREATE POLICY "Own gateways" ON public.gateways FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.organisations o WHERE o.id = organisation_id AND o.user_id = auth.uid()));
CREATE POLICY "Own deployments" ON public.deployments FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.gateways g WHERE g.id = gateway_id AND g.user_id = auth.uid() AND g.organisation_id = organisation_id) AND EXISTS (SELECT 1 FROM public.providers p WHERE p.id = provider_id AND p.user_id = auth.uid() AND p.organisation_id = organisation_id));
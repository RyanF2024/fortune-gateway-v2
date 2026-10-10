-- V3 Build 02: Execution Fabric Foundation (shadow-only). Additive only.
CREATE TABLE public.capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[A-Z][A-Z0-9_]{1,59}$'),
  name text NOT NULL,
  description text,
  category text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DEPRECATED')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.capabilities TO anon, authenticated;
GRANT ALL ON public.capabilities TO service_role;
ALTER TABLE public.capabilities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "capabilities readable" ON public.capabilities FOR SELECT TO anon, authenticated USING (true);

INSERT INTO public.capabilities (key, name, description, category) VALUES
 ('TEXT_GENERATION','Text generation','Produces natural-language text','generation'),
 ('REASONING','Reasoning','Supports extended multi-step reasoning','generation'),
 ('CODE_GENERATION','Code generation','Produces and edits source code','generation'),
 ('VISION','Vision','Accepts image input','input'),
 ('AUDIO_INPUT','Audio input','Accepts audio input','input'),
 ('STRUCTURED_OUTPUT','Structured output','Returns schema-constrained JSON','output'),
 ('FUNCTION_CALLING','Function calling','Emits typed function calls','tools'),
 ('TOOL_CALLING','Tool calling','Calls registered Gateway tools','tools'),
 ('EMBEDDINGS','Embeddings','Produces vector embeddings','output'),
 ('LONG_CONTEXT','Long context','Context window of at least 128k tokens','context'),
 ('MULTILINGUAL','Multilingual','Handles many natural languages','generation'),
 ('STREAMING','Streaming','Streams output incrementally','delivery'),
 ('BATCH','Batch','Accepts batched requests','delivery'),
 ('OFFLINE_EXECUTION','Offline execution','Runs without internet access','placement'),
 ('LOCAL_EXECUTION','Local execution','Runs on customer-managed hardware','placement'),
 ('LOW_LATENCY','Low latency','Typical latency under one second','performance')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE public.execution_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  target_kind text NOT NULL CHECK (target_kind IN ('MANAGED','NODE')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
  model_id uuid NOT NULL REFERENCES public.models(id) ON DELETE CASCADE,
  provider_id uuid REFERENCES public.providers(id) ON DELETE SET NULL,
  runtime_id uuid REFERENCES public.runtimes(id) ON DELETE CASCADE,
  compute_node_id uuid REFERENCES public.compute_nodes(id) ON DELETE CASCADE,
  context_window_advertised integer CHECK (context_window_advertised > 0),
  context_window_verified integer CHECK (context_window_verified > 0),
  context_window_effective integer CHECK (context_window_effective > 0),
  maximum_safe_context_window integer CHECK (maximum_safe_context_window > 0),
  privacy_classes_supported text[] NOT NULL DEFAULT '{}',
  residency_regions text[] NOT NULL DEFAULT '{}',
  sovereignty_class text,
  estimated_latency_ms integer CHECK (estimated_latency_ms >= 0),
  readiness_status text NOT NULL DEFAULT 'UNKNOWN' CHECK (readiness_status IN ('UNKNOWN','READY','DEGRADED','UNAVAILABLE','DISABLED')),
  readiness_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  readiness_checked_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug),
  CONSTRAINT execution_targets_shape CHECK (
    (target_kind = 'MANAGED' AND compute_node_id IS NULL AND provider_id IS NOT NULL)
    OR (target_kind = 'NODE' AND compute_node_id IS NOT NULL AND runtime_id IS NOT NULL)
  )
);
CREATE INDEX execution_targets_org ON public.execution_targets(organization_id);

-- Same-org checks on every reference; readiness is written only by the service role.
CREATE OR REPLACE FUNCTION public.execution_targets_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.model_org(NEW.model_id) IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'model belongs to another organisation'; END IF;
  IF NEW.runtime_id IS NOT NULL AND public.runtime_org(NEW.runtime_id) IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'runtime belongs to another organisation'; END IF;
  IF NEW.compute_node_id IS NOT NULL AND public.node_org(NEW.compute_node_id) IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'node belongs to another organisation'; END IF;
  IF NEW.provider_id IS NOT NULL AND (SELECT organisation_id FROM public.providers WHERE id = NEW.provider_id) IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'provider belongs to another organisation'; END IF;
  IF NEW.target_kind = 'NODE' AND NOT EXISTS (SELECT 1 FROM public.node_runtimes WHERE node_id = NEW.compute_node_id AND runtime_id = NEW.runtime_id) THEN
    RAISE EXCEPTION 'runtime is not installed on this node';
  END IF;
  IF NEW.runtime_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.runtime_models WHERE runtime_id = NEW.runtime_id AND model_id = NEW.model_id) THEN
    RAISE EXCEPTION 'model is not served by this runtime';
  END IF;
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' AND auth.role() IS DISTINCT FROM 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.readiness_status := 'UNKNOWN'; NEW.readiness_reasons := '[]'::jsonb; NEW.readiness_checked_at := NULL; NEW.context_window_verified := NULL;
    ELSE
      NEW.readiness_status := OLD.readiness_status; NEW.readiness_reasons := OLD.readiness_reasons; NEW.readiness_checked_at := OLD.readiness_checked_at;
      NEW.context_window_verified := OLD.context_window_verified; NEW.organization_id := OLD.organization_id;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.execution_targets_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER execution_targets_guard BEFORE INSERT OR UPDATE ON public.execution_targets FOR EACH ROW EXECUTE FUNCTION public.execution_targets_guard();
CREATE TRIGGER execution_targets_audit AFTER INSERT OR UPDATE OR DELETE ON public.execution_targets FOR EACH ROW EXECUTE FUNCTION public.audit_row();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.execution_targets TO authenticated;
GRANT ALL ON public.execution_targets TO service_role;
ALTER TABLE public.execution_targets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "targets read" ON public.execution_targets FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY "targets insert" ON public.execution_targets FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id, 'DEVELOPER'));
CREATE POLICY "targets update" ON public.execution_targets FOR UPDATE TO authenticated USING (public.has_org_role(organization_id, 'DEVELOPER')) WITH CHECK (public.has_org_role(organization_id, 'DEVELOPER'));
CREATE POLICY "targets delete" ON public.execution_targets FOR DELETE TO authenticated USING (public.has_org_role(organization_id, 'ADMIN'));

-- Shadow strategies: immutable, service-role written, never dispatchable.
CREATE TABLE public.execution_strategies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.ai_tasks(id) ON DELETE CASCADE,
  routing_decision_id uuid REFERENCES public.routing_decisions(id) ON DELETE SET NULL,
  trace_id text,
  strategy_version text NOT NULL,
  mode text NOT NULL DEFAULT 'SHADOW' CHECK (mode = 'SHADOW'),
  dispatchable boolean NOT NULL DEFAULT false CHECK (dispatchable = false),
  status text NOT NULL CHECK (status IN ('EVALUATED','NO_ELIGIBLE_TARGET','NO_TARGETS')),
  capability_requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
  context_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  policy_constraints jsonb NOT NULL DEFAULT '{}'::jsonb,
  selected_target_id uuid REFERENCES public.execution_targets(id) ON DELETE SET NULL,
  selected_model_id uuid,
  selected_runtime_id uuid,
  selected_compute_node_id uuid,
  fallback_target_ids uuid[] NOT NULL DEFAULT '{}',
  live_model_id uuid,
  live_provider_id uuid,
  routing_reason text,
  evaluation jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX execution_strategies_org_time ON public.execution_strategies(organization_id, created_at DESC);
CREATE INDEX execution_strategies_task ON public.execution_strategies(task_id);
CREATE TRIGGER execution_strategies_immutable BEFORE UPDATE OR DELETE ON public.execution_strategies FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
GRANT SELECT ON public.execution_strategies TO authenticated;
GRANT ALL ON public.execution_strategies TO service_role;
ALTER TABLE public.execution_strategies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "strategies read" ON public.execution_strategies FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

-- Extend the canonical routing decision with nullable V3 references.
ALTER TABLE public.routing_decisions
  ADD COLUMN execution_strategy_id uuid REFERENCES public.execution_strategies(id) ON DELETE SET NULL,
  ADD COLUMN execution_target_id uuid REFERENCES public.execution_targets(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.routing_decisions.execution_target_id IS 'V3 shadow observation only: the target the shadow evaluator would pick. Never the target that executed.';
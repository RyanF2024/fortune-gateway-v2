CREATE TABLE public.compute_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  name text NOT NULL, slug text NOT NULL,
  node_type text NOT NULL CHECK (node_type IN ('LOCAL_WORKSTATION','ON_PREM_SERVER','GPU_SERVER','CLOUD_GPU','PROVIDER_CLOUD','EDGE_DEVICE','OTHER')),
  status text NOT NULL DEFAULT 'OFFLINE' CHECK (status IN ('ONLINE','DEGRADED','OFFLINE','MAINTENANCE','DISABLED')),
  endpoint text, protocol text, region text, location text,
  privacy_class text NOT NULL DEFAULT 'INTERNAL' CHECK (privacy_class IN ('PUBLIC','INTERNAL','CONFIDENTIAL','RESTRICTED')),
  trust_level text NOT NULL DEFAULT 'STANDARD' CHECK (trust_level IN ('UNTRUSTED','STANDARD','TRUSTED','VERIFIED')),
  hardware jsonb NOT NULL DEFAULT '{}', capabilities jsonb NOT NULL DEFAULT '{}', metadata jsonb NOT NULL DEFAULT '{}',
  last_heartbeat_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug)
);
CREATE TABLE public.runtimes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  name text NOT NULL, slug text NOT NULL,
  runtime_type text NOT NULL CHECK (runtime_type IN ('OLLAMA','VLLM','LLAMA_CPP','LM_STUDIO','TGI','PROVIDER_API','CUSTOM')),
  version text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','DEPRECATED')),
  endpoint text, protocol text,
  capabilities jsonb NOT NULL DEFAULT '{}', configuration jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug)
);
CREATE TABLE public.node_runtimes (
  node_id uuid NOT NULL REFERENCES public.compute_nodes(id) ON DELETE CASCADE,
  runtime_id uuid NOT NULL REFERENCES public.runtimes(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ACTIVE', health jsonb NOT NULL DEFAULT '{}', metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (node_id, runtime_id)
);
CREATE TABLE public.runtime_models (
  runtime_id uuid NOT NULL REFERENCES public.runtimes(id) ON DELETE CASCADE,
  model_id uuid NOT NULL REFERENCES public.models(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ACTIVE', context_window integer,
  capabilities jsonb NOT NULL DEFAULT '{}', metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (runtime_id, model_id)
);
CREATE TABLE public.node_capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id uuid NOT NULL REFERENCES public.compute_nodes(id) ON DELETE CASCADE,
  capability text NOT NULL, value jsonb NOT NULL DEFAULT 'true',
  source text NOT NULL DEFAULT 'DECLARED' CHECK (source IN ('DECLARED','OBSERVED')),
  observed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (node_id, capability, source)
);
CREATE TABLE public.node_health (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id uuid NOT NULL REFERENCES public.compute_nodes(id) ON DELETE CASCADE,
  status text NOT NULL, latency_ms integer, load numeric, available_memory_gb numeric, gpu_utilisation numeric,
  metadata jsonb NOT NULL DEFAULT '{}', observed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX node_health_node_time ON public.node_health(node_id, observed_at DESC);

CREATE OR REPLACE FUNCTION public.node_org(_node uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT organization_id FROM public.compute_nodes WHERE id=_node $$;
CREATE OR REPLACE FUNCTION public.runtime_org(_rt uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT organization_id FROM public.runtimes WHERE id=_rt $$;
CREATE OR REPLACE FUNCTION public.model_org(_m uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT organization_id FROM public.models WHERE id=_m $$;

-- Heartbeat/health is trusted telemetry: only the service-role node API writes last_heartbeat_at.
CREATE OR REPLACE FUNCTION public.compute_nodes_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' AND auth.role() IS DISTINCT FROM 'service_role' THEN
    IF TG_OP = 'INSERT' THEN NEW.last_heartbeat_at := NULL; NEW.status := CASE WHEN NEW.status IN ('MAINTENANCE','DISABLED') THEN NEW.status ELSE 'OFFLINE' END;
    ELSE NEW.last_heartbeat_at := OLD.last_heartbeat_at;
      IF NEW.status NOT IN ('MAINTENANCE','DISABLED') AND NEW.status <> OLD.status THEN NEW.status := 'OFFLINE'; END IF;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER compute_nodes_guard BEFORE INSERT OR UPDATE ON public.compute_nodes FOR EACH ROW EXECUTE FUNCTION public.compute_nodes_guard();
CREATE TRIGGER runtimes_touch BEFORE UPDATE ON public.runtimes FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER compute_nodes_audit AFTER INSERT OR UPDATE OR DELETE ON public.compute_nodes FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER runtimes_audit AFTER INSERT OR UPDATE OR DELETE ON public.runtimes FOR EACH ROW EXECUTE FUNCTION public.audit_row();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.compute_nodes, public.runtimes, public.node_runtimes, public.runtime_models TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.node_capabilities TO authenticated;
GRANT SELECT ON public.node_health TO authenticated;
GRANT ALL ON public.compute_nodes, public.runtimes, public.node_runtimes, public.runtime_models, public.node_capabilities, public.node_health TO service_role;

ALTER TABLE public.compute_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.runtimes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.node_runtimes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.runtime_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.node_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.node_health ENABLE ROW LEVEL SECURITY;

CREATE POLICY nodes_read ON public.compute_nodes FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY nodes_insert ON public.compute_nodes FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id,'DEVELOPER'));
CREATE POLICY nodes_update ON public.compute_nodes FOR UPDATE TO authenticated USING (public.has_org_role(organization_id,'OPERATOR')) WITH CHECK (public.has_org_role(organization_id,'OPERATOR'));
CREATE POLICY nodes_delete ON public.compute_nodes FOR DELETE TO authenticated USING (public.has_org_role(organization_id,'ADMIN'));

CREATE POLICY rt_read ON public.runtimes FOR SELECT TO authenticated USING (public.is_org_member(organization_id));
CREATE POLICY rt_insert ON public.runtimes FOR INSERT TO authenticated WITH CHECK (public.has_org_role(organization_id,'DEVELOPER'));
CREATE POLICY rt_update ON public.runtimes FOR UPDATE TO authenticated USING (public.has_org_role(organization_id,'DEVELOPER')) WITH CHECK (public.has_org_role(organization_id,'DEVELOPER'));
CREATE POLICY rt_delete ON public.runtimes FOR DELETE TO authenticated USING (public.has_org_role(organization_id,'ADMIN'));

CREATE POLICY nr_read ON public.node_runtimes FOR SELECT TO authenticated USING (public.is_org_member(public.node_org(node_id)));
CREATE POLICY nr_write ON public.node_runtimes FOR ALL TO authenticated
  USING (public.has_org_role(public.node_org(node_id),'DEVELOPER'))
  WITH CHECK (public.has_org_role(public.node_org(node_id),'DEVELOPER') AND public.node_org(node_id) = public.runtime_org(runtime_id));

CREATE POLICY rm_read ON public.runtime_models FOR SELECT TO authenticated USING (public.is_org_member(public.runtime_org(runtime_id)));
CREATE POLICY rm_write ON public.runtime_models FOR ALL TO authenticated
  USING (public.has_org_role(public.runtime_org(runtime_id),'DEVELOPER'))
  WITH CHECK (public.has_org_role(public.runtime_org(runtime_id),'DEVELOPER') AND public.runtime_org(runtime_id) = public.model_org(model_id));

CREATE POLICY nc_read ON public.node_capabilities FOR SELECT TO authenticated USING (public.is_org_member(public.node_org(node_id)));
CREATE POLICY nc_insert ON public.node_capabilities FOR INSERT TO authenticated WITH CHECK (source = 'DECLARED' AND public.has_org_role(public.node_org(node_id),'DEVELOPER'));
CREATE POLICY nc_delete ON public.node_capabilities FOR DELETE TO authenticated USING (source = 'DECLARED' AND public.has_org_role(public.node_org(node_id),'DEVELOPER'));

CREATE POLICY nh_read ON public.node_health FOR SELECT TO authenticated USING (public.is_org_member(public.node_org(node_id)));

REVOKE EXECUTE ON FUNCTION public.node_org(uuid), public.runtime_org(uuid), public.model_org(uuid) FROM anon;
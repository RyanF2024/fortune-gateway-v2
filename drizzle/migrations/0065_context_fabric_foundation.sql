CREATE TABLE public.context_sources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organisations(id), application_id uuid REFERENCES public.applications(id), agent_id uuid REFERENCES public.agents(id), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), category text NOT NULL DEFAULT 'EXPLICIT_INPUT' CHECK(category='EXPLICIT_INPUT'), owner_id uuid NOT NULL, allowed_user_ids uuid[] NOT NULL, privacy_class text NOT NULL CHECK(privacy_class IN ('PUBLIC','INTERNAL','CONFIDENTIAL','RESTRICTED')), trust_level text NOT NULL CHECK(trust_level IN ('UNTRUSTED','STANDARD','TRUSTED','VERIFIED')), residency_region text NOT NULL CHECK(length(residency_region) BETWEEN 1 AND 80), local_only boolean NOT NULL DEFAULT false, content_version integer NOT NULL DEFAULT 1 CHECK(content_version>0), content_digest text NOT NULL CHECK(content_digest ~ '^[a-f0-9]{64}$'), expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE ON public.context_sources TO authenticated;
GRANT ALL ON public.context_sources TO service_role;
ALTER TABLE public.context_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY context_sources_read ON public.context_sources FOR SELECT TO authenticated USING(public.is_org_member(organization_id) AND (public.has_org_role(organization_id,'ADMIN') OR auth.uid()=ANY(allowed_user_ids)));
CREATE POLICY context_sources_insert ON public.context_sources FOR INSERT TO authenticated WITH CHECK(public.has_org_role(organization_id,'ADMIN'));
CREATE POLICY context_sources_update ON public.context_sources FOR UPDATE TO authenticated USING(public.has_org_role(organization_id,'ADMIN')) WITH CHECK(public.has_org_role(organization_id,'ADMIN'));
CREATE TABLE public.context_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organisations(id), application_id uuid NOT NULL REFERENCES public.applications(id), agent_id uuid REFERENCES public.agents(id), version integer NOT NULL DEFAULT 1 CHECK(version>0), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), allowed_source_ids uuid[] NOT NULL, required_source_ids uuid[] NOT NULL DEFAULT '{}', privacy_classes text[] NOT NULL, trust_levels text[] NOT NULL, residency_region text NOT NULL, local_only boolean NOT NULL DEFAULT false, max_bytes integer NOT NULL CHECK(max_bytes BETWEEN 1 AND 65536), token_budget integer NOT NULL CHECK(token_budget BETWEEN 1 AND 65536), reserved_tokens integer NOT NULL CHECK(reserved_tokens>=0), output_tokens integer NOT NULL CHECK(output_tokens>0), allow_partial boolean NOT NULL DEFAULT false, overflow text NOT NULL CHECK(overflow IN ('BLOCK','OMIT','TRUNCATE')), redact_email boolean NOT NULL DEFAULT false, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT ON public.context_policies TO authenticated;
GRANT ALL ON public.context_policies TO service_role;
ALTER TABLE public.context_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY context_policies_read ON public.context_policies FOR SELECT TO authenticated USING(public.is_org_member(organization_id));
CREATE POLICY context_policies_insert ON public.context_policies FOR INSERT TO authenticated WITH CHECK(public.has_org_role(organization_id,'ADMIN'));
CREATE TABLE public.context_assemblies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organisations(id), application_id uuid NOT NULL REFERENCES public.applications(id), agent_id uuid REFERENCES public.agents(id), task_id uuid REFERENCES public.ai_tasks(id), policy_id uuid NOT NULL REFERENCES public.context_policies(id), actor_id uuid NOT NULL, target_id uuid NOT NULL REFERENCES public.execution_targets(id), status text NOT NULL CHECK(status IN ('ASSEMBLED','PARTIAL','FAILED','CANCELLED')), implementation_version text NOT NULL, policy_version integer NOT NULL, integrity_digest text, evidence jsonb NOT NULL, duration_ms integer NOT NULL CHECK(duration_ms>=0), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.context_assemblies TO authenticated;
GRANT ALL ON public.context_assemblies TO service_role;
ALTER TABLE public.context_assemblies ENABLE ROW LEVEL SECURITY;
CREATE POLICY context_assemblies_read ON public.context_assemblies FOR SELECT TO authenticated USING(public.is_org_member(organization_id) AND actor_id=auth.uid());
CREATE INDEX context_sources_scope_idx ON public.context_sources(organization_id,application_id);
CREATE INDEX context_assemblies_actor_idx ON public.context_assemblies(organization_id,actor_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.context_scope_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid; s public.context_sources; p public.context_policies; t public.ai_tasks; a public.agents;
BEGIN
 IF NEW.application_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.applications WHERE id=NEW.application_id AND organization_id=NEW.organization_id) THEN RAISE EXCEPTION 'CONTEXT_SCOPE'; END IF;
 IF NEW.agent_id IS NOT NULL THEN SELECT * INTO a FROM public.agents WHERE id=NEW.agent_id AND organization_id=NEW.organization_id; IF NOT FOUND OR NEW.application_id IS NULL OR a.application_id<>NEW.application_id THEN RAISE EXCEPTION 'CONTEXT_AGENT_SCOPE'; END IF; END IF;
 IF TG_TABLE_NAME='context_sources' THEN
  IF NEW.expires_at<=now() OR NEW.expires_at>now()+interval '30 days' THEN RAISE EXCEPTION 'CONTEXT_EXPIRY'; END IF;
  IF cardinality(NEW.allowed_user_ids)=0 OR NOT NEW.owner_id=ANY(NEW.allowed_user_ids) THEN RAISE EXCEPTION 'CONTEXT_ACL'; END IF;
  FOREACH sid IN ARRAY NEW.allowed_user_ids LOOP IF NOT EXISTS(SELECT 1 FROM public.organization_members WHERE organization_id=NEW.organization_id AND user_id=sid AND status='ACTIVE') THEN RAISE EXCEPTION 'CONTEXT_ACL_MEMBER'; END IF; END LOOP;
  IF TG_OP='UPDATE' THEN IF NEW.organization_id<>OLD.organization_id OR NEW.owner_id<>OLD.owner_id THEN RAISE EXCEPTION 'CONTEXT_OWNER_IMMUTABLE'; END IF; NEW.content_version:=OLD.content_version+1; END IF;
 ELSIF TG_TABLE_NAME='context_policies' THEN
  IF NOT NEW.required_source_ids<@NEW.allowed_source_ids OR cardinality(NEW.allowed_source_ids)=0 OR cardinality(NEW.privacy_classes)=0 OR NOT NEW.privacy_classes<@ARRAY['PUBLIC','INTERNAL','CONFIDENTIAL','RESTRICTED']::text[] OR cardinality(NEW.trust_levels)=0 OR NOT NEW.trust_levels<@ARRAY['UNTRUSTED','STANDARD','TRUSTED','VERIFIED']::text[] OR length(NEW.residency_region)=0 THEN RAISE EXCEPTION 'CONTEXT_POLICY'; END IF;
  FOREACH sid IN ARRAY NEW.allowed_source_ids LOOP SELECT * INTO s FROM public.context_sources WHERE id=sid AND organization_id=NEW.organization_id; IF NOT FOUND OR (s.application_id IS NOT NULL AND s.application_id<>NEW.application_id) OR (s.agent_id IS NOT NULL AND s.agent_id IS DISTINCT FROM NEW.agent_id) THEN RAISE EXCEPTION 'CONTEXT_SOURCE_SCOPE'; END IF; END LOOP;
  IF auth.uid() IS NOT NULL AND NEW.created_by<>auth.uid() THEN RAISE EXCEPTION 'CONTEXT_ACTOR'; END IF;
 ELSIF TG_TABLE_NAME='context_assemblies' THEN
  SELECT * INTO p FROM public.context_policies WHERE id=NEW.policy_id AND organization_id=NEW.organization_id; IF NOT FOUND OR p.application_id<>NEW.application_id OR p.agent_id IS DISTINCT FROM NEW.agent_id OR p.version<>NEW.policy_version THEN RAISE EXCEPTION 'CONTEXT_POLICY_SCOPE'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.execution_targets WHERE id=NEW.target_id AND organization_id=NEW.organization_id) OR NOT EXISTS(SELECT 1 FROM public.organization_members WHERE organization_id=NEW.organization_id AND user_id=NEW.actor_id AND status='ACTIVE') THEN RAISE EXCEPTION 'CONTEXT_TARGET_ACTOR'; END IF;
  IF NEW.task_id IS NOT NULL THEN SELECT * INTO t FROM public.ai_tasks WHERE id=NEW.task_id AND organization_id=NEW.organization_id; IF NOT FOUND OR t.application_id<>NEW.application_id OR t.agent_id IS DISTINCT FROM NEW.agent_id THEN RAISE EXCEPTION 'CONTEXT_TASK_SCOPE'; END IF; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER context_sources_guard BEFORE INSERT OR UPDATE ON public.context_sources FOR EACH ROW EXECUTE FUNCTION public.context_scope_guard();
CREATE TRIGGER context_policies_guard BEFORE INSERT ON public.context_policies FOR EACH ROW EXECUTE FUNCTION public.context_scope_guard();
CREATE TRIGGER context_assemblies_guard BEFORE INSERT ON public.context_assemblies FOR EACH ROW EXECUTE FUNCTION public.context_scope_guard();
CREATE TRIGGER context_policies_immutable BEFORE UPDATE OR DELETE ON public.context_policies FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE TRIGGER context_assemblies_immutable BEFORE UPDATE OR DELETE ON public.context_assemblies FOR EACH ROW EXECUTE FUNCTION public.block_event_mutation();
CREATE OR REPLACE FUNCTION public.context_metadata_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='context_assemblies' THEN
  IF NEW.task_id IS NOT NULL THEN
   PERFORM pg_advisory_xact_lock(hashtextextended(NEW.task_id::text,5));
   INSERT INTO public.execution_events(organization_id,task_id,event_type,sequence_number,payload,trace_id) SELECT NEW.organization_id,NEW.task_id,'CONTEXT_ASSEMBLY_RECORDED',COALESCE((SELECT max(sequence_number) FROM public.execution_events WHERE task_id=NEW.task_id),0)+1,jsonb_build_object('assembly_id',NEW.id,'status',NEW.status,'supplied',false),trace_id FROM public.ai_tasks WHERE id=NEW.task_id;
  END IF;
 ELSE
  PERFORM public.write_audit(NEW.organization_id,'context.metadata.'||lower(TG_OP),TG_TABLE_NAME,NEW.id,NULL,jsonb_build_object('id',NEW.id),jsonb_build_object('raw_content_retained',false));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER context_sources_audit AFTER INSERT OR UPDATE ON public.context_sources FOR EACH ROW EXECUTE FUNCTION public.context_metadata_event();
CREATE TRIGGER context_policies_audit AFTER INSERT ON public.context_policies FOR EACH ROW EXECUTE FUNCTION public.context_metadata_event();
CREATE TRIGGER context_assemblies_event AFTER INSERT ON public.context_assemblies FOR EACH ROW EXECUTE FUNCTION public.context_metadata_event();
REVOKE ALL ON FUNCTION public.context_scope_guard(),public.context_metadata_event() FROM PUBLIC,anon,authenticated;
COMMENT ON TABLE public.context_sources IS 'Metadata and explicit ACL only. Raw context never persisted; expires_at limits reuse, not deletion of metadata.';
COMMENT ON TABLE public.context_assemblies IS 'Private immutable metadata only. Not execution delivery evidence; historical payload reconstruction unavailable. No context cache.';
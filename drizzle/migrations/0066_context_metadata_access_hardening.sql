DROP POLICY context_policies_read ON public.context_policies;
CREATE POLICY context_policies_read ON public.context_policies FOR SELECT TO authenticated USING(public.is_org_member(organization_id) AND created_by=auth.uid());
CREATE OR REPLACE FUNCTION public.context_source_expiry_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF TG_OP='UPDATE' AND OLD.expires_at<=now() AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN NEW.expires_at:=now()+interval '1 second'; END IF; RETURN NEW; END $$;
CREATE TRIGGER context_source_expiry_revocation BEFORE UPDATE ON public.context_sources FOR EACH ROW EXECUTE FUNCTION public.context_source_expiry_guard();
REVOKE ALL ON FUNCTION public.context_source_expiry_guard() FROM PUBLIC,anon,authenticated;
COMMENT ON TABLE public.context_policies IS 'Immutable owner-private policy metadata; new policy ID is a new versioned authority. Source IDs never exposed to other members.';
CREATE OR REPLACE FUNCTION public.eli_candidate_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.eli_metadata IS NOT NULL THEN
  PERFORM public.write_audit(NEW.organization_id, CASE WHEN TG_OP='INSERT' THEN 'eli.candidate.created' ELSE 'eli.candidate.withdrawn' END, 'improvement_candidate', NEW.id, NULL, jsonb_build_object('contract_version',1,'validation','INCONCLUSIVE','production_application',false), '{}'::jsonb);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER eli_candidate_audit AFTER INSERT OR UPDATE ON public.improvement_candidates FOR EACH ROW EXECUTE FUNCTION public.eli_candidate_audit();
REVOKE ALL ON FUNCTION public.eli_candidate_audit() FROM PUBLIC,anon,authenticated;
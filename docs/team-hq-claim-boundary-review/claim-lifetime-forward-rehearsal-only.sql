-- Review only, after combined staff foundation. No production execution authorized by this file.
BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN IF current_user<>'postgres' OR to_regclass('public.team_hq_staff') IS NULL OR to_regclass('public.team_hq_invitations') IS NULL OR to_regprocedure('public.team_hq_claim_lifetime_fence()') IS NOT NULL OR to_regprocedure('public.team_hq_revoke_departed_claim()') IS NOT NULL THEN RAISE EXCEPTION 'Claim lifetime baseline changed'; END IF; END $guard$;
-- Serialize claim changes with invitation acceptance, creation, revocation and the moderated writer.
CREATE FUNCTION public.team_hq_claim_lifetime_fence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE club uuid;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.entity_type='team' AND OLD.team_directory='men' THEN club:=OLD.entity_id; END IF;
 ELSE
  IF NEW.entity_type='team' AND coalesce(NEW.team_directory,'men')='men' THEN club:=NEW.entity_id; END IF;
 END IF;
 IF club IS NOT NULL THEN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('team-hq:'||club::text,0));
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.team_hq_claim_lifetime_fence() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER team_hq_claim_lifetime_fence BEFORE INSERT OR UPDATE OR DELETE ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION public.team_hq_claim_lifetime_fence();
CREATE FUNCTION public.team_hq_revoke_departed_claim() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF OLD.entity_type<>'team' OR OLD.team_directory IS DISTINCT FROM 'men' OR OLD.status<>'approved' THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND NEW.status='approved' THEN RETURN NULL; END IF;
 -- A lost claim permanently ends grants/invitations from that claim's owner.
 -- Reapproval requires a new invitation, not automatic restoration.
 UPDATE public.team_hq_staff SET revoked_at=clock_timestamp()
 WHERE club_id=OLD.entity_id AND invited_by=OLD.requester_id AND revoked_at IS NULL;
 UPDATE public.team_hq_invitations SET revoked_at=clock_timestamp()
 WHERE club_id=OLD.entity_id AND invited_by=OLD.requester_id AND revoked_at IS NULL;
 RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.team_hq_revoke_departed_claim() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER team_hq_revoke_departed_claim AFTER UPDATE OF status OR DELETE ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION public.team_hq_revoke_departed_claim();
ROLLBACK;

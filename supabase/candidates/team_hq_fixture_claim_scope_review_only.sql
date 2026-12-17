-- REVIEW ONLY. Additive men-directory activation prerequisite; no legacy
-- approval is reinterpreted and no public claim policy or existing ACL is replaced.
-- Reconcile with the broader Team HQ claim/staff package before installing either.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
 IF to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid='public.teams'::regclass AND attname='basketball_type' AND NOT attisdropped)
 THEN RAISE EXCEPTION 'Team directory/session/MFA foundation unavailable'; END IF;
END $guard$;
ALTER TABLE public.profile_claim_requests ADD COLUMN team_directory text;
ALTER TABLE public.profile_claim_requests ADD CONSTRAINT fixture_team_claim_explicit_directory
 CHECK (team_directory IS NULL OR (entity_type='team' AND team_directory='men'));
CREATE FUNCTION public.guard_fixture_claim_scope() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (OLD.team_directory IS NOT NULL OR NEW.team_directory IS NOT NULL)
  AND (NEW.team_directory,NEW.entity_id,NEW.entity_type,NEW.requester_id)
     IS DISTINCT FROM (OLD.team_directory,OLD.entity_id,OLD.entity_type,OLD.requester_id)
  THEN RAISE EXCEPTION 'Claim scope is immutable; submit an explicit claim for review' USING ERRCODE='22023'; END IF;
 END IF;
 IF NEW.team_directory IS NOT NULL AND (TG_OP='INSERT' OR (NEW.status='approved' AND NEW.status IS DISTINCT FROM OLD.status))
 THEN
  IF NOT EXISTS (SELECT FROM public.teams t WHERE t.id=NEW.entity_id AND t.active AND t.basketball_type='mens')
   THEN RAISE EXCEPTION 'An active men-directory team is required' USING ERRCODE='22023'; END IF;
  IF TG_OP='INSERT' AND NEW.status IS DISTINCT FROM 'pending'
   THEN RAISE EXCEPTION 'Explicit fixture claims must enter the existing review queue' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_fixture_claim_scope() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER fixture_claim_guard_scope BEFORE INSERT OR UPDATE ON public.profile_claim_requests
 FOR EACH ROW EXECUTE FUNCTION public.guard_fixture_claim_scope();
COMMIT;

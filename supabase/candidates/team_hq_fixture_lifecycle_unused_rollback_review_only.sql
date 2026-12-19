-- REVIEW ONLY. Unused-package rollback; refuses to remove any submitted data
-- or reviewed explicit claim. Keep populated installations and migrate forward.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
LOCK TABLE public.profile_claim_requests, public.hoopdata_manager_submissions IN ACCESS EXCLUSIVE MODE;
DO $check$ BEGIN
 IF EXISTS (SELECT FROM public.hoopdata_manager_submissions)
 OR EXISTS (SELECT FROM public.profile_claim_requests WHERE team_directory IS NOT NULL)
 THEN RAISE EXCEPTION 'Fixture intake or scoped claims are in use; preserve records'; END IF;
END $check$;
DROP FUNCTION IF EXISTS public.admin_review_team_fixture_proposal(uuid,uuid,timestamptz,timestamptz,text,text);
DROP FUNCTION IF EXISTS public.admin_list_team_fixture_proposals(integer);
DROP FUNCTION IF EXISTS hoopcheck_security.require_fixture_review_owner();
DROP FUNCTION public.hoopdata_submit_manager_fixture_change(uuid,timestamptz,text,timestamptz,text,uuid);
DROP FUNCTION public.hoopdata_submit_manager_game(uuid,uuid,uuid,timestamptz,text,integer,integer,text,uuid);
DROP TABLE public.hoopdata_manager_submissions;
DROP TRIGGER fixture_claim_guard_scope ON public.profile_claim_requests;
DROP FUNCTION public.guard_fixture_claim_scope();
ALTER TABLE public.profile_claim_requests DROP COLUMN team_directory;
COMMIT;

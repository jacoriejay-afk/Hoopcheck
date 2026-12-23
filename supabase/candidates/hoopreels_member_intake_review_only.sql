-- REVIEW ONLY. Member self-service lane for the shared owner-pilot intake.
-- Keep the shared lifetime cap, opt-out switch, individual daily limits and independent review.
-- Apply only after signed-client acceptance. No grants or worker settings change.
--
-- Fix 2026-12-23 (WS12 rehearsal finding F-1): this candidate previously
-- replaced enforce_owner_pilot_intake() with a member-only body and carried
-- no baseline guard, which made the creator candidate uninstallable before
-- it and silently regressed the creator trigger body after it. It now
-- carries a baseline guard (re-application and any unexpected trigger body
-- fail closed) and installs the single converged intake body shared
-- verbatim with hoopreels_creator_intake_review_only.sql: the owner-pilot
-- lane first, then the creator lane (skipped until the creator candidate
-- installs its table), then the member lane under its original conditions
-- -- an authenticated member's own insert counts against the same shared,
-- opt-out-switched owner-pilot cap of 10. The member_intake table is this
-- candidate's installation marker; the member lane keeps its state in the
-- shared owner_pilot_intake row and reads nothing from the marker.
BEGIN;
DO $guard$ BEGIN
 IF pg_catalog.to_regclass('hoopcheck_reel_submission_private.requests') IS NULL
 OR pg_catalog.to_regclass('hoopcheck_reel_submission_private.owner_pilot_intake') IS NULL
 OR pg_catalog.to_regclass('hoopcheck_reel_submission_private.member_intake') IS NOT NULL
 OR NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_reel_submission_private.enforce_owner_pilot_intake()')
  AND pg_catalog.md5(p.prosrc) IN ('69f0bb36d95909fd2c167599db14a6d5','bd570d24a12d65a0d0c3de3444a00a0b','0a285c1be5fc4c5a3a1ac131a75a2f02'))
 THEN RAISE EXCEPTION 'Member Reel intake baseline drift'; END IF;
END $guard$;
CREATE TABLE hoopcheck_reel_submission_private.member_intake (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton)
);
INSERT INTO hoopcheck_reel_submission_private.member_intake DEFAULT VALUES;
ALTER TABLE hoopcheck_reel_submission_private.member_intake ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.member_intake FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.enforce_owner_pilot_intake()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 UPDATE hoopcheck_reel_submission_private.owner_pilot_intake i
 SET accepted_count=i.accepted_count+1
 WHERE i.singleton AND i.enabled AND i.owner_id=NEW.owner_id AND i.accepted_count<10
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=NEW.owner_id AND p.account_type='player');
 IF FOUND THEN RETURN NEW; END IF;
 IF pg_catalog.to_regclass('hoopcheck_reel_submission_private.creator_intake') IS NOT NULL THEN
  UPDATE hoopcheck_reel_submission_private.creator_intake i
  SET accepted_count=i.accepted_count+1
  WHERE i.singleton AND i.enabled AND i.accepted_count<i.intake_limit
  AND hoopcheck_reel_submission_private.creator_intake_open(NEW.owner_id);
  IF FOUND THEN RETURN NEW; END IF;
 END IF;
 UPDATE hoopcheck_reel_submission_private.owner_pilot_intake i
 SET accepted_count=i.accepted_count+1
 WHERE i.singleton AND i.enabled AND NEW.owner_id=auth.uid() AND auth.role()='authenticated' AND i.accepted_count<10;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel pilot intake unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
COMMIT;

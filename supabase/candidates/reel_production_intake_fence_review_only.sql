-- REVIEW ONLY: production owner pilot admission, not a worker or activation.
-- Apply only after review, with intake and processing disabled and no previous requests.
BEGIN;
DO $guard$
BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.requests') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config
    WHERE singleton AND NOT enabled AND NOT worker_enabled AND NOT review_enabled
       AND NOT publication_enabled AND NOT cleanup_enabled AND lifetime_budget=0 AND lifetime_used=0)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests)
 THEN RAISE EXCEPTION 'Reel pilot requires a stopped, empty production baseline'; END IF;
END $guard$;
CREATE TABLE hoopcheck_reel_submission_private.owner_pilot_intake (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 accepted_count integer NOT NULL DEFAULT 0 CHECK(accepted_count BETWEEN 0 AND 10)
);
INSERT INTO hoopcheck_reel_submission_private.owner_pilot_intake DEFAULT VALUES;
ALTER TABLE hoopcheck_reel_submission_private.owner_pilot_intake ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.owner_pilot_intake FROM PUBLIC,anon,authenticated,service_role;
-- Count successful, distinct request INSERTs in the same transaction as intake.
-- Withdrawal/deletion does not refund the cap; rollback of an INSERT does.
-- The current protected submission RPC owns the requests insert and validates
-- eligibility, consent and source. This trigger adds, never replaces, that boundary.
CREATE FUNCTION hoopcheck_reel_submission_private.enforce_owner_pilot_intake()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 UPDATE hoopcheck_reel_submission_private.owner_pilot_intake
 SET accepted_count=accepted_count+1
 WHERE singleton AND enabled AND owner_id=NEW.owner_id AND accepted_count<10;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel pilot intake unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.enforce_owner_pilot_intake() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER reel_owner_pilot_intake AFTER INSERT ON hoopcheck_reel_submission_private.requests
FOR EACH ROW EXECUTE FUNCTION hoopcheck_reel_submission_private.enforce_owner_pilot_intake();
COMMIT;

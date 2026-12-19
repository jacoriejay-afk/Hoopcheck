-- REVIEW ONLY. Minimal inline publication foundation. This is the alternative
-- to the old disabled Storage publication candidate, not an addition to it.
-- It creates no bucket, uploads no object, and never enables either transport.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF to_regclass('hoopcheck_comment_attachment_private.journal') IS NULL
 OR to_regprocedure('public.hoopfeed_exact_comment(uuid,uuid)') IS NULL
 OR to_regprocedure('public.hoopfeed_comment_attachment_target(uuid,uuid)') IS NULL
 OR to_regprocedure('public.hoopfeed_comment_attachment_ready()') IS NOT NULL
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy WHERE singleton AND enabled)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
 THEN RAISE EXCEPTION 'Fresh disabled inline comment baseline required'; END IF;
END $guard$;

-- Conserve exact common column names used by the ready, receipt and export
-- layers. The external gate cannot be turned on in a fresh inline install.
ALTER TABLE hoopcheck_comment_attachment_private.policy
 ADD COLUMN lifecycle_accepted boolean NOT NULL DEFAULT false CHECK(NOT lifecycle_accepted);
ALTER TABLE hoopcheck_comment_attachment_private.journal ADD COLUMN comment_id uuid UNIQUE,
 ADD COLUMN reviewed_text_sha text CHECK(reviewed_text_sha ~ '^[0-9a-f]{64}$');
ALTER TABLE hoopcheck_comment_attachment_private.journal DROP CONSTRAINT journal_stage_check,
 ADD CONSTRAINT journal_stage_check CHECK(stage IN ('admitted','claimed','stored','sealed','committed','abandoned','removed'));

CREATE FUNCTION public.hoopfeed_comment_attachment_close_unclaimed(p_owner uuid,p_admission uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF p_owner IS NULL OR p_admission IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='removed'
 WHERE w.owner=p_owner AND w.admission_id=p_admission AND w.stage='admitted' AND w.review_proof IS NULL AND w.inline_transport;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_close_unclaimed(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_close_unclaimed(uuid,uuid) TO service_role;
COMMIT;

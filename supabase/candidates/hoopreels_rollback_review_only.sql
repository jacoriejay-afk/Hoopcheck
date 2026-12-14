-- HoopReels rollback (review-only rehearsal artefact).
-- Drops ONLY the objects created by the seven hoopreels_*_review_only candidates.
-- hoopcheck_deletion_private is a pre-existing production schema: only the two
-- reel_erasure_* tables and three reel erasure functions added by the
-- account-erasure candidate are dropped; the schema itself is left intact.
-- The account-erasure candidate also adds a trigger named
-- guard_reel_erasure_checkpoint on the pre-existing worker_receipts table;
-- that trigger is dropped here before its function.
-- No pre-existing table, function, row or grant is altered.
-- Apply order: reverse of the candidate apply order (public entry points first,
-- then the candidate additions inside the deletion schema, then the two new
-- private schemas).
BEGIN;
DROP FUNCTION IF EXISTS public.submit_reel_with_cover(uuid, integer, boolean);
DROP FUNCTION IF EXISTS public.read_durable_reel_catalog_with_covers();
DROP FUNCTION IF EXISTS public.reel_submission_execute(text, uuid, boolean);
DROP FUNCTION IF EXISTS public.claim_reviewed_reel_work(uuid);
DROP FUNCTION IF EXISTS public.read_reviewed_reel_work(uuid);
DROP FUNCTION IF EXISTS public.advance_reviewed_reel_work(uuid, uuid, text, text, text, text);
DROP FUNCTION IF EXISTS public.review_reel_submission(text, uuid, uuid, text, text, boolean, boolean, boolean);
DROP FUNCTION IF EXISTS public.read_durable_reel_catalog();
DROP FUNCTION IF EXISTS public.claim_reel_provider_cleanup(uuid);
DROP FUNCTION IF EXISTS public.confirm_reel_provider_cleanup(uuid, uuid);
DROP FUNCTION IF EXISTS public.prepare_approved_deletion_reels(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.scrub_approved_deletion_reels(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.reserve_hoopreels_test_ingest(uuid, uuid, integer);
DROP FUNCTION IF EXISTS public.finish_hoopreels_test_ingest(uuid, uuid, text);
DROP FUNCTION IF EXISTS hoopcheck_deletion_private.reel_media_unresolved(uuid);
DROP FUNCTION IF EXISTS hoopcheck_deletion_private.reel_erasure(uuid, uuid, uuid, text);
DROP TRIGGER IF EXISTS guard_reel_erasure_checkpoint ON hoopcheck_deletion_private.worker_receipts;
DROP FUNCTION IF EXISTS hoopcheck_deletion_private.guard_reel_erasure_checkpoint();
DROP TABLE IF EXISTS hoopcheck_deletion_private.reel_erasure_approvals CASCADE;
DROP TABLE IF EXISTS hoopcheck_deletion_private.reel_erasure_receipts CASCADE;
DROP SCHEMA IF EXISTS hoopcheck_reel_ingest_private CASCADE;
DROP SCHEMA IF EXISTS hoopcheck_reel_submission_private CASCADE;
COMMIT;

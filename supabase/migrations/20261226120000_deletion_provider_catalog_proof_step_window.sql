-- Deletion provider-catalog proof: reconcile the state gate with all of
-- its call sites. The reviewed candidate
-- (supabase/candidates/appstore_deletion_provider_absence_review_only.sql)
-- gates verify_provider_catalog_erasure on next_step IN (9,10) and an
-- inner join to reel_erasure_receipts, which only the step-8 scrub can
-- write. The production scope also calls this proof from step 7
-- (remove_user_media -> removeProviderMedia), where that state cannot
-- exist yet, so step 7 could never confirm. This replacement keeps every
-- absence clause and the step-6 receipt requirement at all steps, keeps
-- the scrub receipt mandatory at steps 9 and 10, and admits step 7
-- without it. It also restores the candidate's worker_receipts alias
-- (a), which the isolated install had diverged from.
BEGIN;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $proof$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 RETURN coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
  AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
   JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=w.request_id AND f.owner_id=p_owner
   JOIN hoopcheck_deletion_private.worker_receipts a ON a.request_id=w.request_id AND a.step_number=6 AND a.receipt='apple_revocations_verified'
   LEFT JOIN hoopcheck_deletion_private.reel_erasure_receipts c ON c.request_id=w.request_id AND c.policy_version=w.policy_version
   WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step IN (7,9,10)
   AND (w.next_step=7 OR c.request_id IS NOT NULL))
  AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
  AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request)
  AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
  AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
  AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=p_owner OR revoked_by=p_owner)
  AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources a JOIN public.feed_posts p ON p.id=a.post_id WHERE p.author_id=p_owner);
END $proof$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text) TO service_role;
COMMIT;

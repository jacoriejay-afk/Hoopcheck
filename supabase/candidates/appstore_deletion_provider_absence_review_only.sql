-- REVIEW ONLY. Requires approved Apple revocation/private rows and Reel
-- erasure candidates. This reports local catalog and checkpoint evidence,
-- not physical byte erasure or an external provider introspection endpoint.
-- Step 7 proves media/provider cleanup, not relational erasure. Step 8 creates
-- the scrub receipt and removes Reel metadata; Steps 9/10 still require both.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.verify_approved_deletion_exports_absent(uuid,uuid,uuid,text)') IS NULL
 OR to_regclass('hoopcheck_deletion_private.apple_revocation_receipts') IS NULL
 OR to_regclass('hoopcheck_apple_private.authorization_vault') IS NULL
 OR to_regclass('hoopcheck_deletion_private.reel_erasure_receipts') IS NULL
 OR to_regclass('hoopcheck_deletion_private.reel_erasure_approvals') IS NULL
 OR to_regprocedure('hoopcheck_deletion_private.reel_media_unresolved(uuid)') IS NULL
 THEN RAISE EXCEPTION 'Provider proof prerequisites missing'; END IF;
END $$;
CREATE FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $proof$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 RETURN coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
  AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
   JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=w.request_id AND f.owner_id=p_owner
   JOIN hoopcheck_deletion_private.worker_receipts a ON a.request_id=w.request_id AND a.step_number=6 AND a.receipt='apple_revocations_verified'
   WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND (
     (w.next_step=7
      AND EXISTS(SELECT FROM hoopcheck_deletion_private.reel_erasure_approvals c
       WHERE c.request_id=w.request_id AND c.policy_version=w.policy_version AND c.legal_hold_cleared)
      AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.reel_erasure_receipts c WHERE c.request_id=w.request_id)
      AND NOT coalesce(hoopcheck_deletion_private.reel_media_unresolved(p_owner),true)
      AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests s
       WHERE s.owner_id=p_owner AND s.state IS DISTINCT FROM 'withdrawn'))
     OR (w.next_step IN (9,10)
      AND EXISTS(SELECT FROM hoopcheck_deletion_private.reel_erasure_receipts c
       WHERE c.request_id=w.request_id AND c.policy_version=w.policy_version)
      AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
      AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
      AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=p_owner OR revoked_by=p_owner)
      AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources a JOIN public.feed_posts p ON p.id=a.post_id WHERE p.author_id=p_owner))))
  AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
  AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request);
END $proof$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text) TO service_role;
CREATE FUNCTION public.verify_approved_deletion_provider_catalog_absent(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $proof$
 SELECT hoopcheck_deletion_private.verify_provider_catalog_erasure(p_request,p_owner,p_fence,p_policy)
$proof$;
REVOKE ALL ON FUNCTION public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text) TO service_role;
COMMIT;

-- REVIEW ONLY. Verify Arena absence at deletion step 10, not full-account erasure.
BEGIN;
CREATE FUNCTION hoopcheck_deletion_private.verify_approved_arena_absence(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $verify$
DECLARE version text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=10 FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.arena_erasure_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.arena_venue_erasure_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771));
 RETURN NOT EXISTS(SELECT 1 FROM hoopcheck_arena_personal.entries WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.native2_arena_self_checkins WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.native2_arena_self_quota WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.native2_arena_checkins WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.native2_arena_attestations WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.native2_arena_attendance_decisions WHERE reviewer_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=p_owner)
 AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $verify$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_approved_arena_absence(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_approved_arena_absence(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.verify_approved_deletion_arena_absence(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.verify_approved_arena_absence(p_request,p_owner,p_fence)
$wrapper$;
REVOKE ALL ON FUNCTION public.verify_approved_deletion_arena_absence(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.verify_approved_deletion_arena_absence(uuid,uuid,uuid) TO service_role;
COMMIT;
-- No changes to full worker checkpoints, replay reservations or production configuration.

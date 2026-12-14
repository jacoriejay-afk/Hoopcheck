-- REVIEW ONLY, after the deletion freeze and Reel account erasure candidates.
-- Enables no worker or provider. Retain separate provider authorization and legal approval.
BEGIN;
CREATE FUNCTION hoopcheck_deletion_private.reel_cleanup_bridge(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_action text,p_post uuid,p_cleanup_fence uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE version text; result jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 OR p_action IS NULL OR p_action NOT IN ('list','claim','confirm')
 OR (p_action='list' AND p_post IS NOT NULL) OR (p_action<>'list' AND p_post IS NULL)
 OR (p_action='confirm') IS DISTINCT FROM (p_cleanup_fence IS NOT NULL)
 THEN RAISE EXCEPTION 'Deletion Reel cleanup scope unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM public.account_deletion_requests r
 JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=7 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RAISE EXCEPTION 'Deletion Reel cleanup scope unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.reel_erasure_approvals a
 WHERE a.request_id=p_request AND a.policy_version=version AND a.legal_hold_cleared AND a.provider_retention_cleared FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel provider retention scope not cleared' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_reel_submission_private.config c WHERE c.singleton AND c.cleanup_enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel provider cleanup is disabled' USING ERRCODE='42501'; END IF;
 -- A freeze alone does not authorize provider deletion. The existing step-7
 -- preparation must have withdrawn any current submission before cleanup.
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests r WHERE r.owner_id=p_owner AND r.state<>'withdrawn')
 THEN RAISE EXCEPTION 'Reel withdrawal has not been verified' USING ERRCODE='42501'; END IF;
 IF p_action='list' THEN
  SELECT coalesce(jsonb_agg(x.post_id ORDER BY x.post_id),'[]'::jsonb) INTO result
  FROM (
   SELECT w.post_id FROM hoopcheck_reel_submission_private.work w
   WHERE w.owner_id=p_owner AND NOT (w.state='claimed' AND w.upload_id IS NULL AND w.asset_id IS NULL AND w.moderation_id IS NULL)
   AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.cleanup c WHERE c.post_id=w.post_id AND c.state='confirmed' AND c.confirmed_at IS NOT NULL)
   ORDER BY w.post_id LIMIT 6
  ) x;
  IF jsonb_array_length(result)>5 THEN RAISE EXCEPTION 'Reel cleanup scope exceeds worker limit'; END IF;
  RETURN result;
 END IF;
 PERFORM 1 FROM hoopcheck_reel_submission_private.work w WHERE w.post_id=p_post AND w.owner_id=p_owner FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests r WHERE r.post_id=p_post AND r.owner_id IS DISTINCT FROM p_owner)
 THEN RAISE EXCEPTION 'Deletion Reel cleanup scope unavailable' USING ERRCODE='42501'; END IF;
 -- Retain the existing provider state, explicit enablement and cleanup fence.
 result := hoopcheck_reel_submission_private.cleanup_reel(p_action,p_post,p_cleanup_fence);
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Deletion Reel cleanup scope expired' USING ERRCODE='42501'; END IF;
 RETURN result;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.reel_cleanup_bridge(uuid,uuid,uuid,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.reel_cleanup_bridge(uuid,uuid,uuid,text,text,uuid,uuid) TO service_role;
CREATE FUNCTION public.deletion_reel_cleanup_bridge(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_action text,p_post uuid DEFAULT NULL,p_cleanup_fence uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.reel_cleanup_bridge(p_request,p_owner,p_fence,p_policy,p_action,p_post,p_cleanup_fence)
$f$;
REVOKE ALL ON FUNCTION public.deletion_reel_cleanup_bridge(uuid,uuid,uuid,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_reel_cleanup_bridge(uuid,uuid,uuid,text,text,uuid,uuid) TO service_role;
COMMIT;

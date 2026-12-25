-- REVIEW ONLY. Extension of appstore_deletion_known_absence_review_only.sql:
-- install that candidate first, then this one. Adds exactly two absence
-- terms and one receipt requirement for the feed-comment surface
-- (appstore_deletion_feed_comment_erasure_review_only.sql); every other
-- term and gate is byte-identical in structure to the base function.
-- Not a full-erasure claim, retention approval or production migration.
BEGIN;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $verify$
DECLARE version text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=10 FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.review_retention_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.reel_erasure_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.feed_comment_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771));
 RETURN
 NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.identities WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.womens_team_reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_bookmarks WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.hoop_group_members WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_feed_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_live_game_reminders WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_preferences WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_watchlists WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_comments WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_feed_comments WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
 AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $verify$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid) TO service_role;
COMMIT;

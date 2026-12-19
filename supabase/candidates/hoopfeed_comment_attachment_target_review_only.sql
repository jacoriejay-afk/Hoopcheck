-- REVIEW ONLY: no migration, writes, storage bucket, backfill or rollout.
-- Keep the target read side independent of byte authorization/publication.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';

DO $guard$
BEGIN
 IF to_regrole('hoopcheck_comment_checks_runtime') IS NULL
 OR to_regprocedure('hoopcheck_comment_checks_private.actor_allowed()') IS NULL
 OR to_regprocedure('hoopcheck_comment_checks_private.hoopfeed_visible(uuid,uuid[])') IS NULL
 OR to_regprocedure('private.post16_account_interaction_allowed(uuid)') IS NULL
 OR to_regprocedure('public.can_use_unified_hoopfeed()') IS NULL
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid=to_regclass('public.feed_posts') AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid=to_regclass('public.feed_post_archives') AND relrowsecurity)
 THEN RAISE EXCEPTION 'Exact HoopFeed comment authorization baseline missing'; END IF;
 IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='hoopcheck_comment_checks_runtime'
   AND (rolsuper OR rolbypassrls OR rolcanlogin))
 THEN RAISE EXCEPTION 'Comment visibility role cannot safely inherit caller RLS'; END IF;
END $guard$;

-- Does not accept a user id. The authenticated bearer remains the sole source
-- of author identity. Ordinary durable discussion posts only, not expiring Stories.
CREATE FUNCTION public.hoopfeed_comment_attachment_target(p_post uuid,p_parent uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $scope$
 SELECT coalesce(p_post IS NOT NULL
  AND hoopcheck_comment_checks_private.actor_allowed()
  AND public.can_use_unified_hoopfeed() IS TRUE
  AND EXISTS (
   SELECT FROM public.feed_posts p
   WHERE p.id=p_post AND p.status='approved' AND p.expires_at IS NULL
     AND p.post_kind='discussion'
     AND private.post16_account_interaction_allowed(p.author_id)
     AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.post_id=p.id AND a.user_id=auth.uid())
  )
  AND (p_parent IS NULL OR EXISTS(
   SELECT FROM hoopcheck_comment_checks_private.hoopfeed_visible(p_post,ARRAY[p_parent])
  )), false);
$scope$;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_target(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_target(uuid,uuid) TO authenticated;
GRANT CREATE ON SCHEMA public TO hoopcheck_comment_checks_runtime;
ALTER FUNCTION public.hoopfeed_comment_attachment_target(uuid,uuid) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_comment_checks_runtime;
COMMIT;

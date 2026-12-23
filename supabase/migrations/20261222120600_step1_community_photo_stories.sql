-- Community photo Stories read policy (Step 1), 2026-12-22.
-- Promotion of supabase/candidates/step1_community_photo_stories_review_only.sql into a migration, prepared
-- Dec 22, 2026 under the HoopStories migration-promotion task (owner's
-- Dec 22, 2026 named authorizations). Body is the reviewed candidate
-- VERBATIM; only this header replaces the candidate's review-only banner.
-- The candidate file remains in place as the review record and must NOT
-- be applied separately.
-- No HoopStories-table dependency (feed_posts baseline only). Placed before publication because it revokes the unused anon SELECT on public.feed_posts, which the publication migration guard requires to already be absent.
-- Every config singleton created by this chain ships DISABLED
-- (enabled=false): installation alone activates nothing.
-- Isolated-install note: unlike the rest of this chain, the candidate
-- body carries no explicit BEGIN/COMMIT wrapper (kept verbatim); apply it
-- inside a single transaction so a failure rolls back fully. It fails
-- closed if its policy/function already exist. The isolated project oibsppyngtbfaitlxlvl is known to
-- carry hoopcheck_story_inspection objects installed direct-to-DB, so
-- run the live-catalog checks in the promotion PR before installing
-- there and skip any migration whose objects are already effective.
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='4s';
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.feed_posts'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.feed_posts'::regclass AND polname='unified hoopfeed approved posts read' AND polcmd='r')
 OR to_regprocedure('private.hoopfeed_can_read_author(uuid)') IS NULL
 OR to_regprocedure('public.can_use_unified_hoopfeed()') IS NULL
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid='public.feed_posts'::regclass AND polpermissive AND (0=ANY(polroles) OR 'anon'::regrole::oid=ANY(polroles)) AND polcmd IN ('r','*'))
 THEN RAISE EXCEPTION 'Community Story baseline drift'; END IF;
END $guard$;
-- The same reviewed export grants anonymous SELECT despite authenticated-
-- only feed read policies. Remove that unused ACL before adding new media.
REVOKE SELECT ON TABLE public.feed_posts FROM anon;
DO $acl$ BEGIN
 IF has_any_column_privilege('anon','public.feed_posts','SELECT') OR NOT has_table_privilege('authenticated','public.feed_posts','SELECT')
 THEN RAISE EXCEPTION 'Community Story least-privilege postcheck failed';END IF;
END $acl$;
-- Only checks reverse blocks; does not expose block records. No writes or elevated role grants.
CREATE FUNCTION private.hoopfeed_community_story_author(p_author uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND p_author IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM public.user_blocks b WHERE
 (b.blocker_id=auth.uid() AND b.blocked_id=p_author) OR (b.blocker_id=p_author AND b.blocked_id=auth.uid()))
$$;
REVOKE ALL ON FUNCTION private.hoopfeed_community_story_author(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.hoopfeed_community_story_author(uuid) TO authenticated;
CREATE POLICY "eligible community photo stories read" ON public.feed_posts FOR SELECT TO authenticated
 USING (status='approved' AND post_kind='story' AND community_visible IS TRUE
 AND expires_at>now() AND shared_post_id IS NULL AND video_url IS NULL
 AND image_url IS NOT NULL AND (SELECT public.can_use_unified_hoopfeed())
 AND private.hoopfeed_community_story_author(author_id));
-- Caller-scoped readiness check; deployment flag still independently required.
CREATE FUNCTION public.confirm_community_photo_story_policy() RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND public.can_use_unified_hoopfeed()
 AND EXISTS(SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid='public.feed_posts'::regclass AND polname='eligible community photo stories read' AND polcmd='r')
$$;
REVOKE ALL ON FUNCTION public.confirm_community_photo_story_policy() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_community_photo_story_policy() TO authenticated;
-- Existing follower policies still apply; do not enable until full effective policy audit and older-client checks pass.

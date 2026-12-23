-- HoopStories private Checks, 2026-12-22.
-- Promotion of supabase/candidates/hoop_story_private_checks_review_only.sql into a migration, prepared
-- Dec 22, 2026 under the HoopStories migration-promotion task (owner's
-- Dec 22, 2026 named authorizations). Body is the reviewed candidate
-- VERBATIM; only this header replaces the candidate's review-only banner.
-- The candidate file remains in place as the review record and must NOT
-- be applied separately.
-- No HoopStories-table dependency (feed_posts baseline only; private.story_checks). Independent of the video chain.
-- Every config singleton created by this chain ships DISABLED
-- (enabled=false): installation alone activates nothing.
-- Isolated-install note: this file is a single transaction and fails
-- closed (full rollback, no partial application) if any of its objects
-- already exist. The isolated project oibsppyngtbfaitlxlvl is known to
-- carry hoopcheck_story_inspection objects installed direct-to-DB, so
-- run the live-catalog checks in the promotion PR before installing
-- there and skip any migration whose objects are already effective.
BEGIN;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='4s';
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid='public.feed_posts'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_policy WHERE polrelid='public.feed_posts'::regclass AND polname='unified hoopfeed approved posts read' AND polcmd='r')
 OR to_regprocedure('private.hoopfeed_can_read_author(uuid)') IS NULL
 OR to_regprocedure('public.can_use_unified_hoopfeed()') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 THEN RAISE EXCEPTION 'Story Check baseline drift'; END IF;
END $guard$;

CREATE TABLE private.story_checks(
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 viewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 PRIMARY KEY(post_id,viewer_id)
);
CREATE INDEX story_checks_by_viewer ON private.story_checks(viewer_id);
ALTER TABLE private.story_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.story_checks FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY story_checks_own_rows ON private.story_checks FOR ALL TO authenticated
 USING (viewer_id=auth.uid()) WITH CHECK(viewer_id=auth.uid());

CREATE FUNCTION private.story_check_post_ok(p public.feed_posts) RETURNS boolean
 LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p.post_kind='story' AND p.status='approved' AND p.community_visible IS FALSE
 AND p.expires_at>clock_timestamp() AND p.shared_post_id IS NULL AND p.video_url IS NULL
 AND p.image_urls=jsonb_build_array(p.image_url)
 AND p.image_url ~* ('^hoopfeed-private-images/'||p.author_id::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$')
$f$;
REVOKE ALL ON FUNCTION private.story_check_post_ok(public.feed_posts) FROM PUBLIC,anon,authenticated,service_role;

-- Caller-visible original Story only; RLS must actually be active, including
-- for negative tests. Null means read; writes set state idempotently.
CREATE FUNCTION private.story_check_viewer(p_post uuid,p_checked boolean DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE me uuid:=auth.uid(); story_author uuid;
BEGIN
 IF me IS NULL OR NOT row_security_active('public.feed_posts'::regclass)
 OR public.confirm_active_account_session() IS NOT TRUE
 OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR public.can_use_unified_hoopfeed() IS NOT TRUE
 THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 SELECT p.author_id INTO story_author FROM public.feed_posts p WHERE p.id=p_post
 AND p.author_id<>me AND private.story_check_post_ok(p)
 AND private.hoopfeed_can_read_author(p.author_id)
 AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=me AND a.post_id=p.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 IF p_checked IS TRUE THEN
  INSERT INTO private.story_checks(post_id,viewer_id) VALUES(p_post,me) ON CONFLICT DO NOTHING;
 ELSIF p_checked IS FALSE THEN
  DELETE FROM private.story_checks s WHERE s.post_id=p_post AND s.viewer_id=me;
 END IF;
 IF NOT EXISTS(SELECT FROM public.feed_posts p WHERE p.id=p_post AND p.author_id=story_author
 AND private.story_check_post_ok(p) AND private.hoopfeed_can_read_author(p.author_id)
 AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=me AND a.post_id=p.id))
 THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('checked',EXISTS(SELECT FROM private.story_checks s WHERE s.post_id=p_post AND s.viewer_id=me));
END $f$;
REVOKE ALL ON FUNCTION private.story_check_viewer(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- A definer is needed for a cross-viewer aggregate without giving any
-- caller SELECT on other viewer rows. Only a strict owner-check/count here.
CREATE FUNCTION private.story_check_author_count(p_post uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE me uuid:=auth.uid(); n bigint;
BEGIN
 IF me IS NULL OR public.confirm_active_account_session() IS NOT TRUE
 OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR public.can_use_unified_hoopfeed() IS NOT TRUE
 THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 SELECT (SELECT count(*) FROM private.story_checks s
   WHERE s.post_id=p.id AND s.viewer_id<>me
   AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE
       (b.blocker_id=me AND b.blocked_id=s.viewer_id) OR (b.blocker_id=s.viewer_id AND b.blocked_id=me))
   AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=s.viewer_id AND a.post_id=p.id))
 INTO n FROM public.feed_posts p WHERE p.id=p_post AND p.author_id=me
 AND private.story_check_post_ok(p) AND private.hoopfeed_can_read_author(p.author_id)
 AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=me AND a.post_id=p.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('count',n);
END $f$;
REVOKE ALL ON FUNCTION private.story_check_author_count(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

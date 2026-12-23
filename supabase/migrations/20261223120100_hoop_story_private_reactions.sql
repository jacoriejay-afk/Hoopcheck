-- HoopStories private Story reactions, 2026-12-23.
-- Promotion of supabase/candidates/hoop_story_private_reactions_review_only.sql into a migration, prepared
-- Dec 23, 2026 under the HoopStories completion task (owner's Dec 22, 2026
-- named authorizations; Dec 23, 2026 completion directive). Body is the
-- reviewed candidate VERBATIM apart from this header; the candidate file
-- remains in place as the review record and must NOT be applied separately.
-- Depends on 20261222120800 (private checks: private.story_check_post_ok)
-- and the feed baseline (private.hoopfeed_can_read_author,
-- private.post16_account_interaction_allowed). No config singleton: the
-- surface stays gated by the client source holds + env flags (both default
-- OFF) until isolated acceptance lands.
-- HoopStory reactions, modelled on hoop_story_private_checks_review_only.sql:
-- a private-schema row per (story, viewer), no public table, no client direct
-- access, caller-visible state only through the functions below, and an
-- author aggregate that never exposes who reacted.
-- A reaction is NOT a message: it creates no HoopChat row, no contact request,
-- no notification and no public count. Promotion follows the same sequence as
-- the private-checks candidate: promotion to a migration by the migration
-- owner, then isolated acceptance, before any client flag may be turned on.
-- Reaction kinds are a closed set. 'check' is the HoopCheck-native reaction;
-- 'heart' and 'fire' are the familiar quick reactions. One row per kind.
BEGIN;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='4s';
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid='public.feed_posts'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_policy WHERE polrelid='public.feed_posts'::regclass AND polname='unified hoopfeed approved posts read' AND polcmd='r')
 OR to_regprocedure('private.hoopfeed_can_read_author(uuid)') IS NULL
 OR to_regprocedure('private.post16_account_interaction_allowed(uuid)') IS NULL
 OR to_regprocedure('private.story_check_post_ok(public.feed_posts)') IS NULL
 OR to_regprocedure('public.can_use_unified_hoopfeed()') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 THEN RAISE EXCEPTION 'Story reaction baseline drift'; END IF;
END $guard$;

CREATE TABLE private.story_reactions(
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 viewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 reaction text NOT NULL CHECK (reaction IN ('check','heart','fire')),
 PRIMARY KEY(post_id,viewer_id,reaction)
);
CREATE INDEX story_reactions_by_viewer ON private.story_reactions(viewer_id);
ALTER TABLE private.story_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.story_reactions FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY story_reactions_own_rows ON private.story_reactions FOR ALL TO authenticated
 USING (viewer_id=auth.uid()) WITH CHECK(viewer_id=auth.uid());

-- Caller-visible original Story only, exactly as for private checks:
-- hoopfeed_can_read_author enforces the follower/private-profile boundary and
-- the bilateral block boundary for viewing; post16_account_interaction_allowed
-- re-checks the bilateral block boundary for the interaction itself.
-- p_reaction NULL reads state; p_set TRUE/FALSE sets or clears idempotently.
CREATE FUNCTION private.story_reaction_viewer(p_post uuid,p_reaction text,p_set boolean DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE me uuid:=auth.uid(); story_author uuid;
BEGIN
 IF me IS NULL OR NOT row_security_active('public.feed_posts'::regclass)
 OR p_reaction NOT IN ('check','heart','fire')
 OR public.confirm_active_account_session() IS NOT TRUE
 OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR public.can_use_unified_hoopfeed() IS NOT TRUE
 THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 SELECT p.author_id INTO story_author FROM public.feed_posts p WHERE p.id=p_post
 AND p.author_id<>me AND private.story_check_post_ok(p)
 AND private.hoopfeed_can_read_author(p.author_id)
 AND private.post16_account_interaction_allowed(p.author_id) IS TRUE
 AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=me AND a.post_id=p.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 IF p_set IS TRUE THEN
  INSERT INTO private.story_reactions(post_id,viewer_id,reaction) VALUES(p_post,me,p_reaction) ON CONFLICT DO NOTHING;
 ELSIF p_set IS FALSE THEN
  DELETE FROM private.story_reactions s WHERE s.post_id=p_post AND s.viewer_id=me AND s.reaction=p_reaction;
 END IF;
 RETURN jsonb_build_object('reaction',p_reaction,'reacted',
   EXISTS(SELECT FROM private.story_reactions s WHERE s.post_id=p_post AND s.viewer_id=me AND s.reaction=p_reaction));
END $f$;
REVOKE ALL ON FUNCTION private.story_reaction_viewer(uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- Author-only aggregate counts by kind. A definer is needed for a
-- cross-viewer aggregate without giving any caller SELECT on other viewer
-- rows. Reactors blocked in either direction, and reactors who archived the
-- Story, are excluded; no reactor identity is ever returned.
CREATE FUNCTION private.story_reaction_author_counts(p_post uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE me uuid:=auth.uid(); counts jsonb;
BEGIN
 IF me IS NULL OR public.confirm_active_account_session() IS NOT TRUE
 OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR public.can_use_unified_hoopfeed() IS NOT TRUE
 THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_object_agg(s.reaction,s.n),'{}'::jsonb) INTO counts
 FROM (SELECT r.reaction,count(*) AS n FROM private.story_reactions r
   JOIN public.feed_posts p ON p.id=r.post_id
   WHERE r.post_id=p_post AND r.viewer_id<>me
   AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE
       (b.blocker_id=me AND b.blocked_id=r.viewer_id) OR (b.blocker_id=r.viewer_id AND b.blocked_id=me))
   AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=r.viewer_id AND a.post_id=p.id)
   GROUP BY r.reaction) s;
 IF NOT EXISTS(SELECT FROM public.feed_posts p WHERE p.id=p_post AND p.author_id=me
 AND private.story_check_post_ok(p) AND private.hoopfeed_can_read_author(p.author_id)
 AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=me AND a.post_id=p.id))
 THEN RAISE EXCEPTION 'Story unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('counts',counts);
END $f$;
REVOKE ALL ON FUNCTION private.story_reaction_author_counts(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

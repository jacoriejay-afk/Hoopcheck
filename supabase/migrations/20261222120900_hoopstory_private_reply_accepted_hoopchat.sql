-- HoopStory private reply via accepted HoopChat, 2026-12-22.
-- Promotion of supabase/candidates/hoopstory_private_reply_accepted_hoopchat_review_only.sql into a migration, prepared
-- Dec 22, 2026 under the HoopStories migration-promotion task (owner's
-- Dec 22, 2026 named authorizations). Body is the reviewed candidate
-- with TWO documented reconciliation deviations (below); the rest is
-- verbatim and only this header replaces the candidate's review-only
-- banner. The candidate file remains in place as the review record and
-- must NOT be applied separately.
-- No HoopStories-table dependency (feed_posts + accepted HoopChat contact-request baseline only). Independent of the video chain.
-- DEVIATION 1 (visibility fix, Task B safeguard verification Dec 22, 2026):
-- the candidate checked story approval/kind/expiry, the accepted pair and
-- private.post16_account_interaction_allowed, but never story VISIBILITY:
-- a holder of a stale accepted pair who can no longer view the story
-- could still invoke the RPC directly. The eligibility CTE therefore
-- also requires private.hoopfeed_can_read_author(s.author_id) IS TRUE --
-- the exact follower + profile-visibility + bilateral-block predicate
-- created by merged migration 20261113182500_hoopfeed_follower_only_read_rls.sql
-- and used by the follower-only feed read RLS.
-- DEVIATION 2 (hard-prerequisite guard): private.post16_account_interaction_allowed(uuid)
-- is created by NO merged migration (it lives only in candidate
-- post16_global_block_boundary_review_only.sql, whose full promotion --
-- the function plus five restrictive policies -- is a separate, wider
-- change outside this promotion's scope). A DO guard after BEGIN fails
-- this migration closed with a named error if that function (or
-- private.hoopfeed_can_read_author) is absent, instead of failing
-- opaquely at CREATE FUNCTION. Installing post16 is a hard prerequisite
-- for this migration wherever the live catalog shows it missing.
-- OPEN OWNER DECISION (not settled by this migration): the reply path
-- inserts into legacy public.player_contact_messages and never passes
-- through hoop_dm_private.route(), so DM-2 role policy (club caps,
-- agent/scout verification) and privacy_settings.who_can_message are
-- not honored on this path. DM-2 parity vs legacy-pair exception is the
-- owner's decision and still gates replies enablement after promotion
-- and isolated acceptance.
-- Every config singleton created by this chain ships DISABLED
-- (enabled=false): installation alone activates nothing.
-- Isolated-install note: this file is a single transaction and fails
-- closed (full rollback, no partial application) if any of its objects
-- already exist. The isolated project oibsppyngtbfaitlxlvl is known to
-- carry hoopcheck_story_inspection objects installed direct-to-DB, so
-- run the live-catalog checks in the promotion PR before installing
-- there and skip any migration whose objects are already effective.
BEGIN;
DO $guard$ BEGIN
 IF to_regprocedure('private.post16_account_interaction_allowed(uuid)') IS NULL
 OR to_regprocedure('private.hoopfeed_can_read_author(uuid)') IS NULL
 THEN RAISE EXCEPTION 'Story reply prerequisites missing: private.post16_account_interaction_allowed (unpromoted post16 candidate) and private.hoopfeed_can_read_author (migration 20261113182500) are required'; END IF;
END $guard$;
CREATE FUNCTION public.reply_to_story_via_accepted_hoopchat(
  p_story_id uuid, p_request_id uuid, p_message_id uuid, p_body text
)
RETURNS uuid
LANGUAGE sql VOLATILE SECURITY INVOKER
SET search_path TO ''
AS $reply$
  WITH eligible AS MATERIALIZED (
    SELECT r.id AS request_id, auth.uid() AS sender_id, btrim(p_body) AS body
    FROM public.feed_posts s
    JOIN public.player_contact_requests r ON r.id=p_request_id AND r.status='accepted'
    WHERE p_message_id IS NOT NULL AND p_body IS NOT NULL
      AND char_length(p_body) BETWEEN 1 AND 2000 AND p_body ~ '[^[:space:]]'
      AND auth.uid() IS NOT NULL
      AND public.confirm_active_account_session() IS TRUE
      AND hoopcheck_security.mfa_satisfied() IS TRUE
      AND public.can_use_unified_hoopfeed() IS TRUE
      AND s.id=p_story_id AND s.status='approved' AND s.post_kind='story'
      AND s.shared_post_id IS NULL AND s.expires_at > clock_timestamp()
      AND s.expires_at-s.created_at=interval '24 hours'
      AND s.author_id <> auth.uid()
      AND ((s.author_id=r.player_id AND auth.uid()=r.requester_id)
        OR (s.author_id=r.requester_id AND auth.uid()=r.player_id))
      AND private.post16_account_interaction_allowed(s.author_id) IS TRUE
      AND private.hoopfeed_can_read_author(s.author_id) IS TRUE
      AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=auth.uid() AND a.post_id=s.id)
  ),
  inserted AS (
    INSERT INTO public.player_contact_messages AS m (id,request_id,sender_id,body,moderation_status)
    SELECT p_message_id,e.request_id,e.sender_id,e.body,'approved' FROM eligible e
    ON CONFLICT(id) DO NOTHING RETURNING m.id
  )
  SELECT i.id FROM inserted i
  UNION ALL
  SELECT m.id FROM eligible e
    JOIN public.player_contact_messages m ON m.id=p_message_id AND m.request_id=e.request_id
      AND m.sender_id=e.sender_id AND m.body=e.body AND m.moderation_status='approved'
      AND m.attachment_path IS NULL
    WHERE NOT EXISTS(SELECT FROM inserted)
$reply$;
REVOKE ALL ON FUNCTION public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

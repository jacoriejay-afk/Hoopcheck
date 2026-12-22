-- HoopStory private reply via accepted HoopChat, 2026-12-22.
-- Promotion of supabase/candidates/hoopstory_private_reply_accepted_hoopchat_review_only.sql into a migration, prepared
-- Dec 22, 2026 under the HoopStories migration-promotion task (owner's
-- Dec 22, 2026 named authorizations). The candidate file remains in place
-- as the review record and must NOT be applied separately.
-- No HoopStories-table dependency (feed_posts + accepted HoopChat contact-request baseline only). Independent of the video chain.
-- DEVIATION 1 (visibility fix, Task B safeguard verification Dec 22, 2026):
-- the candidate checked story approval/kind/expiry, the accepted pair and
-- private.post16_account_interaction_allowed, but never story VISIBILITY:
-- a holder of a stale accepted pair who can no longer view the story
-- could still invoke the RPC directly. The eligibility check therefore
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
-- DEVIATION 3 (DM-2 routing -- OWNER DECISION Dec 22, 2026, 23:19,
-- supersedes the candidate's legacy delivery and the earlier
-- open-owner-decision note on this file): Story replies route through
-- the existing DM-2 messaging engine; the legacy contact-messages path
-- must not act as a separate permission system. Delivery therefore
-- lands in hoop_dm_private.messages via public.hoop_dm_send, in the
-- pair's single DM-2 conversation (hoop_dm_private.conversations is
-- pair-unique), created when absent under hoop_dm_private.route() so a
-- first Story reply inherits DM-2's full rule set: who_can_message
-- (including the 'following'/'verified' downgrades), the
-- message-request flow (route 'request' -> the conversation starts
-- 'pending'), club first-contact caps, agent/scout verification, and
-- bilateral blocking (public.user_blocks via hoop_dm_private.blocked,
-- re-checked again inside hoop_dm_send's peer gate). The accepted
-- public.player_contact_requests row named by p_request_id remains only
-- the pair handle the client resolves -- which accepted HoopChat pair
-- this reply belongs to; it is no longer the message store and grants
-- no permission by itself. Legacy rows in
-- public.player_contact_messages are untouched: no conversation history
-- is rewritten, moved or duplicated, and a reply lands in the same
-- DM-2 conversation the pair already uses when one exists.
-- Two deliberate refinements of raw DM-2 behavior, both from the
-- owner's decision text ("enforce existing messaging privacy
-- settings"):
--   (a) who_can_message='no_one' refuses a Story reply even into an
--       existing accepted conversation (hoop_dm_send alone would not
--       re-check it); route() raises the same refusal for new ones.
--   (b) Conversation creation mirrors public.hoop_dm_open's safeguards
--       (pair lock, member_ok, blocked, sender moderation state, the
--       hourly start caps under the same advisory lock) EXCEPT its
--       legacy branch (superseded by this decision) and its
--       public-profile gate: a Story author may be a private account,
--       and Story visibility is governed by
--       private.hoopfeed_can_read_author (deviation 1), not by profile
--       publicity. hoop_dm_open itself is unchanged.
-- DEVIATION 4 (plpgsql + SECURITY DEFINER, forced by DM-2's permission
-- architecture): the candidate body was a single SECURITY INVOKER SQL
-- statement writing to a public table. DM-2 routing needs procedural
-- control flow, and every hoop_dm_private.* helper is revoked from all
-- client roles, so an INVOKER function granted to authenticated could
-- not call route()/blocked()/effective_privacy() at all. Every DM-2
-- public entry point (hoop_dm_open, hoop_dm_send, ...) is SECURITY
-- DEFINER for exactly this reason; this function adopts the same
-- posture with a pinned empty search_path and fully qualified names.
-- The sender is still derived from the caller's JWT via
-- hoop_dm_private.actor(), which also enforces the DM server switch
-- (hoop_dm_private.config.enabled), the active-session and MFA gates
-- and member_ok(sender) -- the candidate's explicit session/MFA checks
-- are subsumed by it, not dropped. Enablement posture is UNCHANGED:
-- EXECUTE stays revoked from PUBLIC, anon, authenticated and
-- service_role, so installing this migration makes the RPC callable by
-- no client role; Story replies still enable only after isolated
-- acceptance plus a separate production authorization, and the native
-- client gate signedNativeStoryRepliesAccepted remains false in
-- source. The prerequisite guard (deviation 2) is extended to the DM-2
-- objects this body now depends on, because a plpgsql body is not
-- validated at CREATE time the way the candidate's SQL body was: the
-- migration fails closed with a named error if the DM-2 stack is
-- absent.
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
 IF to_regprocedure('hoop_dm_private.actor()') IS NULL
 OR to_regprocedure('hoop_dm_private.route(uuid,uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.effective_privacy(uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.member_ok(uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.blocked(uuid,uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.pair_lock(uuid,uuid)') IS NULL
 OR to_regprocedure('public.hoop_dm_send(uuid,uuid,text,uuid)') IS NULL
 OR to_regclass('hoop_dm_private.config') IS NULL
 OR to_regclass('hoop_dm_private.conversations') IS NULL
 OR to_regclass('hoop_dm_private.messages') IS NULL
 THEN RAISE EXCEPTION 'Story reply prerequisites missing: the DM-2 stack (migrations 20261219090000, 20261220090000, 20261220090100) is required'; END IF;
END $guard$;
CREATE FUNCTION public.reply_to_story_via_accepted_hoopchat(
  p_story_id uuid, p_request_id uuid, p_message_id uuid, p_body text
)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path TO ''
AS $reply$
DECLARE
  a uuid;
  b uuid;
  v_body text := btrim(coalesce(p_body, ''));
  cid uuid;
  c_status text;
  c_starter uuid;
  cap int;
  rt text;
  v_msg jsonb;
BEGIN
  -- Candidate input contract: caller-generated message id; body
  -- non-blank and at most 2000 characters (checked on the raw body as
  -- the candidate did; the trimmed body is what DM-2 stores, matching
  -- the client's own trim).
  IF p_story_id IS NULL OR p_request_id IS NULL OR p_message_id IS NULL
     OR char_length(coalesce(p_body, '')) > 2000
     OR char_length(v_body) NOT BETWEEN 1 AND 2000 THEN
    RETURN NULL;
  END IF;

  -- DM-2 actor gate: active session, MFA, member_ok(sender) and the DM
  -- server switch. Raises 42501 when any of them fails.
  a := hoop_dm_private.actor();

  -- Story + accepted-pair eligibility (candidate gates, with the
  -- deviation 1 visibility predicate). The accepted legacy request
  -- identifies the pair; it grants nothing by itself (deviation 3).
  SELECT s.author_id INTO b
  FROM public.feed_posts s
  JOIN public.player_contact_requests r ON r.id = p_request_id AND r.status = 'accepted'
  WHERE public.can_use_unified_hoopfeed() IS TRUE
    AND s.id = p_story_id AND s.status = 'approved' AND s.post_kind = 'story'
    AND s.shared_post_id IS NULL AND s.expires_at > clock_timestamp()
    AND s.expires_at - s.created_at = interval '24 hours'
    AND s.author_id <> a
    AND ((s.author_id = r.player_id AND a = r.requester_id)
      OR (s.author_id = r.requester_id AND a = r.player_id))
    AND private.post16_account_interaction_allowed(s.author_id) IS TRUE
    AND private.hoopfeed_can_read_author(s.author_id) IS TRUE
    AND NOT EXISTS (SELECT FROM public.feed_post_archives ar
                    WHERE ar.user_id = a AND ar.post_id = s.id);
  IF b IS NULL THEN RETURN NULL; END IF;

  -- Resolve the pair's one DM-2 conversation under the DM-2 pair lock.
  PERFORM hoop_dm_private.pair_lock(a, b);
  SELECT c.id, c.status, c.started_by INTO cid, c_status, c_starter
  FROM hoop_dm_private.conversations c
  WHERE c.participant_a_id = least(a, b) AND c.participant_b_id = greatest(a, b);

  -- Idempotent readback (the candidate's retry contract): a retry of
  -- an already-delivered reply returns its id before any current-state
  -- permission re-check, so a transport retry can never duplicate it.
  IF cid IS NOT NULL AND EXISTS (
    SELECT FROM hoop_dm_private.messages m
    WHERE m.id = p_message_id AND m.conversation_id = cid
      AND m.sender_id = a AND m.body = v_body
  ) THEN
    RETURN p_message_id;
  END IF;

  -- DM-2 permission evaluation for a new Story reply (deviation 3).
  IF NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a, b) THEN
    RETURN NULL;
  END IF;
  IF (SELECT ep.who_can_message FROM hoop_dm_private.effective_privacy(b) ep) = 'no_one' THEN
    RETURN NULL;
  END IF;
  -- A pending conversation started by the author is the author's
  -- unaccepted request: DM-2 requires acceptance before the
  -- non-starter sends (hoop_dm_send raises the same); report the
  -- reply as unavailable instead.
  IF cid IS NOT NULL AND c_status = 'pending' AND c_starter <> a THEN
    RETURN NULL;
  END IF;

  IF cid IS NULL THEN
    -- First DM-2 conversation for this pair. Creation mirrors
    -- public.hoop_dm_open (DM-2) minus its legacy branch and its
    -- public-profile gate (deviation 3b); route() then decides
    -- direct vs request and raises for 'no_one' (pre-checked above),
    -- unverified agent/scout first contact (42501, reported as
    -- unavailable) and the club daily first-contact cap (54000,
    -- propagated exactly as hoop_dm_open propagates it).
    IF NOT EXISTS (SELECT FROM public.profiles WHERE id = a AND moderation_status = 'normal') THEN
      RAISE EXCEPTION 'Direct message sending restricted' USING ERRCODE = '42501';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(a::text, 92162));
    SELECT CASE WHEN u.created_at > now() - interval '7 days' THEN c.new_starts_hour ELSE c.starts_hour END
    INTO STRICT cap
    FROM hoop_dm_private.config c CROSS JOIN auth.users u WHERE u.id = a;
    IF (SELECT count(*) FROM hoop_dm_private.conversations
        WHERE started_by = a AND created_at > now() - interval '1 hour') >= cap THEN
      RAISE EXCEPTION 'Direct message initiation rate limit reached' USING ERRCODE = '54000';
    END IF;
    BEGIN
      rt := hoop_dm_private.route(a, b);
    EXCEPTION WHEN insufficient_privilege THEN
      RETURN NULL;
    END;
    INSERT INTO hoop_dm_private.conversations
      (participant_a_id, participant_b_id, started_by, status, request_accepted_at)
    VALUES (least(a, b), greatest(a, b), a,
      CASE WHEN rt = 'direct' THEN 'accepted' ELSE 'pending' END,
      CASE WHEN rt = 'direct' THEN clock_timestamp() ELSE NULL END)
    RETURNING id INTO cid;
    PERFORM hoop_dm_private.signal(cid, a);
    -- An empty pending request must not signal its recipient
    -- (hoop_dm_open, DM-2); hoop_dm_send signals both once the
    -- starter's first message actually lands.
    IF rt = 'direct' THEN PERFORM hoop_dm_private.signal(cid, b); END IF;
  END IF;

  -- Delivery is DM-2's own send: peer/block re-check under the pair
  -- lock, sender rate caps, idempotency on p_message_id, conversation
  -- preview update and both-party signals all live there. A Story
  -- reply carries no reply_to_id (it quotes a Story, not a message).
  v_msg := public.hoop_dm_send(cid, p_message_id, v_body);
  RETURN (v_msg ->> 'id')::uuid;
END
$reply$;
REVOKE ALL ON FUNCTION public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

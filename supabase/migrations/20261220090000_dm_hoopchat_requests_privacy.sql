-- HoopChat perfection: DM requests, permission model, privacy (backend).
-- Source: HoopChat Perfection Script 2026-12-20, sections 1 / 4 / 6.
-- Install order: AFTER 20261219090000_dm1_basic_direct_messages.sql,
-- 20261219090100_dm1_account_privacy.sql and
-- 20261219090200_dm1_report_retention.sql. This migration never edits the
-- DM-1 files; it only adds objects and replaces DM-1 public functions.
-- Switch posture unchanged: hoop_dm_private.config.enabled is NOT modified
-- here; the DM-1 server switch keeps its existing semantics and value.
-- Production application is a separate future owner step; this file is
-- source-only until then.
--
-- DECISION (v1 inbox preservation): public.hoop_dm_inbox keeps its original
-- DM-1 body exactly as-is. hoop_dm_inbox_v2 is the new additive surface with
-- pin ordering and request separation; v1 callers keep the original
-- time-ordered stream (pinned conversations included, in time order).
--
-- DECISION (requests identity fields): hoop_dm_pending_conversations does NOT apply the
-- v1 profile_visibility gate to display_name/avatar_url. The requester chose
-- to write to the recipient, and the identity card is the point of the
-- requests surface. display_name still falls back to 'HoopCheck member' when
-- empty, and avatar_url is still withheld unless the peer's avatar passed
-- moderation (avatar_moderation_status='approved').
--
-- DECISION (inbox_v2 cursor): the cursor is (section, pin_rank,
-- last_message_at, id). All four NULL means first page. A mixed cursor is
-- 22023, except that pin_rank is legitimately NULL for section 1 (unpinned)
-- rows, so for section 1 only (at, id) are required and pin_rank is ignored.
--
-- DECISION (block reset): see block_changed() below — on block INSERT an
-- accepted conversation between the pair is demoted back to 'pending', so
-- after an unblock the non-starter must accept again before they can send
-- (HoopChat Perfection Script section 6).
BEGIN;

-- Production DM-1's independently installed request gate already provides
-- these columns. Fresh migration replay must provide the same shape without
-- changing any existing gate value or acceptance timestamp.
ALTER TABLE hoop_dm_private.config
  ADD COLUMN IF NOT EXISTS requests_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE hoop_dm_private.conversations
  ADD COLUMN IF NOT EXISTS request_accepted_at timestamptz;

-- 1. Role policy singleton -------------------------------------------------
CREATE TABLE hoop_dm_private.role_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  fan_to_player_requests_only boolean NOT NULL DEFAULT true,
  club_first_contacts_per_day int NOT NULL DEFAULT 10 CHECK (club_first_contacts_per_day > 0),
  agent_scout_requires_verification boolean NOT NULL DEFAULT true,
  player_mutual_direct boolean NOT NULL DEFAULT true,
  default_presence_visible boolean NOT NULL DEFAULT true,
  default_typing_visible boolean NOT NULL DEFAULT true,
  default_read_receipts boolean NOT NULL DEFAULT true
);
INSERT INTO hoop_dm_private.role_policy DEFAULT VALUES;

-- 4/5. Per-participant conversation state and per-member privacy settings --
CREATE TABLE hoop_dm_private.participant_state (
  conversation_id uuid NOT NULL REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pinned_at timestamptz,
  pin_rank int,
  muted boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  hidden_at timestamptz,
  declined_at timestamptz,
  PRIMARY KEY (conversation_id, member_id)
);
ALTER TABLE hoop_dm_private.participant_state ENABLE ROW LEVEL SECURITY;

CREATE TABLE hoop_dm_private.privacy_settings (
  member_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  who_can_message text NOT NULL DEFAULT 'everyone'
    CHECK (who_can_message IN ('everyone','following','verified','no_one')),
  presence_visible boolean NOT NULL DEFAULT true,
  typing_visible boolean NOT NULL DEFAULT true,
  read_receipts boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hoop_dm_private.privacy_settings ENABLE ROW LEVEL SECURITY;

-- 3. Conversation status and message reply threading -----------------------
ALTER TABLE hoop_dm_private.conversations
  ADD COLUMN status text NOT NULL DEFAULT 'accepted'
  CHECK (status IN ('pending','accepted'));
ALTER TABLE hoop_dm_private.messages
  ADD COLUMN reply_to_id uuid REFERENCES hoop_dm_private.messages(id) ON DELETE SET NULL;
CREATE INDEX dm_conversation_status ON hoop_dm_private.conversations(status, started_by);
CREATE INDEX dm_starts_day ON hoop_dm_private.conversations(started_by, created_at DESC);

-- Preserve DM-1 request visibility but let the initiator write the first
-- message. The recipient still cannot access an unopened pending request.
CREATE OR REPLACE FUNCTION hoop_dm_private.peer(p_conversation uuid, a uuid, allow_blocked boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path='' AS $f$
DECLARE b uuid;
BEGIN
 SELECT CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END INTO b
 FROM hoop_dm_private.conversations c WHERE c.id=p_conversation AND a IN(c.participant_a_id,c.participant_b_id)
 AND (c.started_by=a OR c.last_message_at IS NOT NULL OR c.request_accepted_at IS NOT NULL
   OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled));
 IF b IS NULL OR (NOT allow_blocked AND (NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b)))
 THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 RETURN b;
END $f$;

-- 2. Helpers ---------------------------------------------------------------
CREATE FUNCTION hoop_dm_private.role_class(p_id uuid)
RETURNS text LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT CASE (SELECT account_type FROM public.profiles WHERE id=p_id)
   WHEN 'player' THEN 'player'
   WHEN 'fan' THEN 'fan'
   WHEN 'manager' THEN 'club'
   WHEN 'agent' THEN 'agent_scout'
   WHEN 'scout' THEN 'agent_scout'
   ELSE 'other' END
$f$;
CREATE FUNCTION hoop_dm_private.is_verified(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce((SELECT CASE account_type
   WHEN 'player' THEN player_verified
   WHEN 'coach' THEN coach_verified
   ELSE identity_verification_status='verified' END
  FROM public.profiles WHERE id=p_id), false)
$f$;
CREATE FUNCTION hoop_dm_private.follows_member(a uuid, b uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.follow_relationships
  WHERE follower_id=a AND target_id=b AND target_type IN ('fan','player','team'))
$f$;
CREATE FUNCTION hoop_dm_private.team_label(p_id uuid)
RETURNS text LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT current_team FROM public.profiles WHERE id=p_id
$f$;
CREATE FUNCTION hoop_dm_private.effective_privacy(p_id uuid)
RETURNS TABLE(who_can_message text, presence_visible boolean, typing_visible boolean, read_receipts boolean)
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce(s.who_can_message,'everyone'),
  coalesce(s.presence_visible, rp.default_presence_visible),
  coalesce(s.typing_visible, rp.default_typing_visible),
  coalesce(s.read_receipts, rp.default_read_receipts)
 FROM hoop_dm_private.role_policy rp
 LEFT JOIN hoop_dm_private.privacy_settings s ON s.member_id=p_id
 WHERE rp.singleton
$f$;

-- 6. Routing ---------------------------------------------------------------
CREATE FUNCTION hoop_dm_private.route(a uuid, b uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path='' AS $f$
DECLARE pol hoop_dm_private.role_policy; bp record; base text; ra text; rb text;
BEGIN
 SELECT * INTO STRICT pol FROM hoop_dm_private.role_policy WHERE singleton;
 SELECT * INTO bp FROM hoop_dm_private.effective_privacy(b);
 IF bp.who_can_message='no_one' THEN
  RAISE EXCEPTION 'This member is not accepting new messages' USING ERRCODE='42501'; END IF;
 ra:=hoop_dm_private.role_class(a); rb:=hoop_dm_private.role_class(b);
 IF ra='agent_scout' AND pol.agent_scout_requires_verification AND NOT hoop_dm_private.is_verified(a) THEN
  RAISE EXCEPTION 'Verification required before first contact' USING ERRCODE='42501'; END IF;
 IF ra='club' THEN
  IF (SELECT count(*) FROM hoop_dm_private.conversations
      WHERE started_by=a AND created_at >= date_trunc('day', now())) >= pol.club_first_contacts_per_day THEN
   RAISE EXCEPTION 'Daily first-contact limit reached' USING ERRCODE='54000'; END IF;
  base:='direct';
 ELSIF ra='fan' AND rb='player' AND pol.fan_to_player_requests_only THEN
  base:='request';
 ELSIF hoop_dm_private.follows_member(a,b) AND hoop_dm_private.follows_member(b,a) THEN
  IF (ra='player' OR rb='player') AND NOT pol.player_mutual_direct THEN base:='request';
  ELSE base:='direct'; END IF;
 ELSE
  base:='request';
 END IF;
 IF base='direct' AND bp.who_can_message='following' AND NOT hoop_dm_private.follows_member(b,a) THEN
  base:='request'; END IF;
 IF base='direct' AND bp.who_can_message='verified' AND NOT hoop_dm_private.is_verified(a) THEN
  base:='request'; END IF;
 RETURN base;
END $f$;

-- 16. Block trigger: post-unblock re-acceptance ----------------------------
-- DM-1 body, plus: on INSERT an accepted conversation between the pair is
-- demoted to 'pending'. The DELETE (unblock) path does not restore it, so
-- the non-starter must accept again before they can send. Signaling is the
-- DM-1 original (both parties, content-free).
CREATE OR REPLACE FUNCTION hoop_dm_private.block_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid; b uuid; cid uuid;
BEGIN
 IF TG_OP='DELETE' THEN a:=old.blocker_id;b:=old.blocked_id;
 ELSE a:=new.blocker_id;b:=new.blocked_id; END IF;
 PERFORM hoop_dm_private.pair_lock(a,b);
 SELECT id INTO cid FROM hoop_dm_private.conversations
 WHERE participant_a_id=least(a,b) AND participant_b_id=greatest(a,b);
 IF cid IS NOT NULL THEN
  IF TG_OP='INSERT' THEN
   UPDATE hoop_dm_private.conversations SET status='pending' WHERE id=cid AND status='accepted';
  END IF;
  PERFORM hoop_dm_private.signal(cid,least(a,b));
  PERFORM hoop_dm_private.signal(cid,greatest(a,b));
 END IF;
 RETURN NULL;
END $f$;

-- 7. hoop_dm_open: route new conversations ---------------------------------
CREATE OR REPLACE FUNCTION public.hoop_dm_open(p_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=p_member_id; cid uuid; cap int;
 st text; rt text;
BEGIN
 IF b IS NULL OR b=a THEN RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 PERFORM hoop_dm_private.pair_lock(a,b);
 IF NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b) THEN
  RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 SELECT id,status INTO cid,st FROM hoop_dm_private.conversations WHERE participant_a_id=least(a,b) AND participant_b_id=greatest(a,b);
 IF cid IS NOT NULL THEN
  RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',b,
   'status',st,'route',CASE WHEN st='accepted' THEN 'direct' ELSE 'request' END); END IF;
 SELECT id INTO cid FROM public.player_contact_requests r
 WHERE r.status='accepted' AND ((r.requester_id=a AND r.player_id=b) OR (r.requester_id=b AND r.player_id=a))
 ORDER BY r.responded_at DESC NULLS LAST,r.id LIMIT 1;
 IF cid IS NOT NULL THEN
  RETURN jsonb_build_object('kind','legacy','conversation_id',cid,'member_id',b,
   'status','accepted','route','direct'); END IF;
 -- Do not disclose or permit enumeration of private accounts. A participant
 -- can still return to their own existing conversation using its ID.
 IF NOT EXISTS(SELECT FROM public.profiles WHERE id=b AND profile_visibility='public') THEN
  RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM public.profiles WHERE id=a AND moderation_status='normal') THEN
  RAISE EXCEPTION 'Direct message sending restricted' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text,92162));
 SELECT CASE WHEN u.created_at > now()-interval '7 days' THEN c.new_starts_hour ELSE c.starts_hour END INTO STRICT cap
 FROM hoop_dm_private.config c CROSS JOIN auth.users u WHERE u.id=a;
 IF (SELECT count(*) FROM hoop_dm_private.conversations WHERE started_by=a AND created_at>now()-interval '1 hour') >= cap THEN
  RAISE EXCEPTION 'Direct message initiation rate limit reached' USING ERRCODE='54000'; END IF;
 rt:=hoop_dm_private.route(a,b);
 INSERT INTO hoop_dm_private.conversations(participant_a_id,participant_b_id,started_by,status,request_accepted_at)
 VALUES(least(a,b),greatest(a,b),a,CASE WHEN rt='direct' THEN 'accepted' ELSE 'pending' END,
   CASE WHEN rt='direct' THEN clock_timestamp() ELSE NULL END)
 RETURNING id,status INTO cid,st;
 PERFORM hoop_dm_private.signal(cid,a);
 -- An empty pending request must not signal its recipient; send signals both.
 IF st='accepted' THEN PERFORM hoop_dm_private.signal(cid,b); END IF;
 RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',b,'status',st,'route',rt);
END $f$;

-- 8. hoop_dm_inbox_v2 -------------------------------------------------------
-- v1 (public.hoop_dm_inbox) is intentionally left untouched; see header.
CREATE FUNCTION public.hoop_dm_inbox_v2(p_limit integer DEFAULT 30,
 p_before_section integer DEFAULT null, p_before_pin_rank integer DEFAULT null,
 p_before_at timestamptz DEFAULT null, p_before_id uuid DEFAULT null)
RETURNS TABLE(conversation_id uuid, member_id uuid, display_name text, avatar_url text,
 account_type text, role_class text, verified boolean, team_label text, is_club boolean,
 status text, pinned boolean, pin_rank integer, muted boolean,
 last_message_at timestamptz, last_message_preview text, last_message_sender_id uuid,
 unread_count bigint, can_send boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 IF p_before_section IS NOT NULL AND p_before_section NOT IN (0,1) THEN
  RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 IF p_before_section IS NULL AND (p_before_pin_rank IS NOT NULL OR p_before_at IS NOT NULL OR p_before_id IS NOT NULL) THEN
  RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 IF p_before_section=0 AND (p_before_pin_rank IS NULL OR p_before_at IS NULL OR p_before_id IS NULL) THEN
  RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 IF p_before_section=1 AND (p_before_at IS NULL OR p_before_id IS NULL) THEN
  RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT c.id,p.id,
  CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END,
  CASE WHEN p.profile_visibility='public' AND p.avatar_moderation_status='approved' THEN p.avatar_url ELSE null END,
  p.account_type, hoop_dm_private.role_class(p.id), hoop_dm_private.is_verified(p.id),
  hoop_dm_private.team_label(p.id), hoop_dm_private.role_class(p.id)='club',
  c.status, ps.pinned_at IS NOT NULL, ps.pin_rank, coalesce(ps.muted,false),
  c.last_message_at,c.last_message_preview,c.last_message_sender_id,
  (SELECT count(*) FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id AND m.sender_id<>a AND m.read_at IS NULL),
  ((SELECT owner.moderation_status='normal' FROM public.profiles owner WHERE owner.id=a)
   AND (c.status='accepted' OR c.started_by=a))
 FROM hoop_dm_private.conversations c JOIN public.profiles p
 ON p.id=CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END
 LEFT JOIN hoop_dm_private.participant_state ps ON ps.conversation_id=c.id AND ps.member_id=a
 WHERE a IN(c.participant_a_id,c.participant_b_id) AND c.last_message_at IS NOT NULL
 AND hoop_dm_private.member_ok(p.id) AND NOT hoop_dm_private.blocked(a,p.id)
 AND NOT (c.status='pending' AND c.started_by<>a)
 AND NOT coalesce(ps.archived,false)
 AND NOT (ps.hidden_at IS NOT NULL AND c.last_message_at<=ps.hidden_at)
 AND NOT (ps.declined_at IS NOT NULL AND c.last_message_at<=ps.declined_at)
 AND (p_before_section IS NULL
  OR (p_before_section=0 AND ((ps.pinned_at IS NOT NULL AND ps.pin_rank>p_before_pin_rank)
                              OR ps.pinned_at IS NULL))
  OR (p_before_section=1 AND ps.pinned_at IS NULL AND (c.last_message_at,c.id)<(p_before_at,p_before_id)))
 ORDER BY CASE WHEN ps.pinned_at IS NOT NULL THEN 0 ELSE 1 END,
  ps.pin_rank ASC NULLS LAST, c.last_message_at DESC, c.id DESC
 LIMIT greatest(1,least(coalesce(p_limit,30),100));
END $f$;

-- 9. Requests surface --------------------------------------------------------
-- Use a distinct RPC for DM-2 conversation rows. DM-1 already exposes
-- hoop_dm_requests() for raw request metadata; an all-defaulted overload
-- makes its existing empty PostgREST request ambiguous.
CREATE FUNCTION public.hoop_dm_pending_conversations(p_limit integer DEFAULT 30,
 p_before_at timestamptz DEFAULT null, p_before_id uuid DEFAULT null)
RETURNS TABLE(conversation_id uuid, member_id uuid, display_name text, avatar_url text,
 account_type text, role_class text, verified boolean, team_label text, is_club boolean,
 first_message_at timestamptz, last_message_at timestamptz, message_count bigint, preview text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 IF (p_before_at IS NULL) <> (p_before_id IS NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT c.id,p.id,
  coalesce(nullif(p.display_name,''),'HoopCheck member'),
  CASE WHEN p.avatar_moderation_status='approved' THEN p.avatar_url ELSE null END,
  p.account_type, hoop_dm_private.role_class(p.id), hoop_dm_private.is_verified(p.id),
  hoop_dm_private.team_label(p.id), hoop_dm_private.role_class(p.id)='club',
  (SELECT min(m.created_at) FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id),
  c.last_message_at,
  (SELECT count(*) FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id),
  (SELECT m.body FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id
   ORDER BY m.created_at ASC,m.id ASC LIMIT 1)
 FROM hoop_dm_private.conversations c JOIN public.profiles p
 ON p.id=CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END
 LEFT JOIN hoop_dm_private.participant_state ps ON ps.conversation_id=c.id AND ps.member_id=a
 WHERE a IN(c.participant_a_id,c.participant_b_id) AND c.status='pending' AND c.started_by=p.id
 AND c.last_message_at IS NOT NULL
 AND hoop_dm_private.member_ok(p.id) AND NOT hoop_dm_private.blocked(a,p.id)
 AND NOT (ps.declined_at IS NOT NULL AND c.last_message_at<=ps.declined_at)
 AND (p_before_at IS NULL OR (c.last_message_at,c.id)<(p_before_at,p_before_id))
 ORDER BY c.last_message_at DESC,c.id DESC
 LIMIT greatest(1,least(coalesce(p_limit,30),100));
END $f$;

CREATE FUNCTION public.hoop_dm_request_count()
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 RETURN (
  SELECT count(*) FROM hoop_dm_private.conversations c
  CROSS JOIN LATERAL (VALUES(CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END)) p(id)
  LEFT JOIN hoop_dm_private.participant_state ps ON ps.conversation_id=c.id AND ps.member_id=a
  WHERE a IN(c.participant_a_id,c.participant_b_id) AND c.status='pending' AND c.started_by=p.id
   AND c.last_message_at IS NOT NULL
   AND hoop_dm_private.member_ok(p.id) AND NOT hoop_dm_private.blocked(a,p.id)
   AND NOT (ps.declined_at IS NOT NULL AND c.last_message_at<=ps.declined_at)
 );
END $f$;

-- 10. Accept / decline -------------------------------------------------------
CREATE FUNCTION public.hoop_dm_accept(p_conversation_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid;
BEGIN
 b:=hoop_dm_private.peer(p_conversation_id,a);
 PERFORM hoop_dm_private.pair_lock(a,b);
 PERFORM hoop_dm_private.actor();
 PERFORM hoop_dm_private.peer(p_conversation_id,a);
 UPDATE hoop_dm_private.conversations SET status='accepted',request_accepted_at=clock_timestamp()
 WHERE id=p_conversation_id AND a IN(participant_a_id,participant_b_id)
  AND started_by<>a AND status='pending' AND last_message_at IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoop_dm_private.participant_state(conversation_id,member_id) VALUES(p_conversation_id,a)
 ON CONFLICT(conversation_id,member_id) DO UPDATE SET declined_at=NULL;
 PERFORM hoop_dm_private.signal(p_conversation_id,least(a,b));
 PERFORM hoop_dm_private.signal(p_conversation_id,greatest(a,b));
 RETURN true;
END $f$;

CREATE FUNCTION public.hoop_dm_decline(p_conversation_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid; ok boolean;
BEGIN
 b:=hoop_dm_private.peer(p_conversation_id,a);
 PERFORM hoop_dm_private.pair_lock(a,b);
 PERFORM hoop_dm_private.actor();
 PERFORM hoop_dm_private.peer(p_conversation_id,a);
 SELECT true INTO ok FROM hoop_dm_private.conversations c
 WHERE c.id=p_conversation_id AND a IN(c.participant_a_id,c.participant_b_id)
  AND c.started_by<>a AND c.status='pending' AND c.last_message_at IS NOT NULL;
 IF ok IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoop_dm_private.participant_state(conversation_id,member_id,declined_at)
 VALUES(p_conversation_id,a,clock_timestamp())
 ON CONFLICT(conversation_id,member_id) DO UPDATE SET declined_at=clock_timestamp();
 -- DECLINE SILENCE (hard requirement): decline signals NOBODY. The sender's
 -- inbox, history and unread payloads must be byte-identical before and
 -- after a decline; the request simply disappears for the recipient until
 -- the sender writes again (which clears declined_at via hoop_dm_send).
 RETURN true;
END $f$;

-- 11. Per-conversation state --------------------------------------------------
CREATE FUNCTION public.hoop_dm_conversation_state(p_conversation_id uuid,
 p_pinned boolean DEFAULT null, p_muted boolean DEFAULT null,
 p_archived boolean DEFAULT null, p_hidden boolean DEFAULT null)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); ok boolean;
BEGIN
 SELECT true INTO ok FROM hoop_dm_private.conversations c
 WHERE c.id=p_conversation_id AND a IN(c.participant_a_id,c.participant_b_id)
  AND (c.status='accepted' OR c.started_by=a);
 IF ok IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoop_dm_private.participant_state AS ps
  (conversation_id,member_id,pinned_at,pin_rank,muted,archived,hidden_at)
 VALUES(p_conversation_id,a,
  CASE WHEN p_pinned THEN clock_timestamp() END,
  CASE WHEN p_pinned THEN (SELECT coalesce(max(x.pin_rank),0)+1 FROM hoop_dm_private.participant_state x WHERE x.member_id=a) END,
  coalesce(p_muted,false), coalesce(p_archived,false),
  CASE WHEN p_hidden THEN clock_timestamp() END)
 ON CONFLICT(conversation_id,member_id) DO UPDATE SET
  pinned_at=CASE WHEN p_pinned IS NULL THEN ps.pinned_at WHEN p_pinned THEN clock_timestamp() ELSE null END,
  pin_rank=CASE WHEN p_pinned IS NULL THEN ps.pin_rank
    WHEN p_pinned THEN (SELECT coalesce(max(x.pin_rank),0)+1 FROM hoop_dm_private.participant_state x WHERE x.member_id=a)
    ELSE null END,
  muted=coalesce(p_muted,ps.muted),
  archived=coalesce(p_archived,ps.archived),
  hidden_at=CASE WHEN p_hidden IS NULL THEN ps.hidden_at WHEN p_hidden THEN clock_timestamp() ELSE null END;
 RETURN true;
END $f$;

-- 12. Privacy get / set --------------------------------------------------------
CREATE FUNCTION public.hoop_dm_privacy_get()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); e record;
BEGIN
 SELECT * INTO e FROM hoop_dm_private.effective_privacy(a);
 RETURN jsonb_build_object('who_can_message',e.who_can_message,'presence_visible',e.presence_visible,
  'typing_visible',e.typing_visible,'read_receipts',e.read_receipts);
END $f$;

CREATE FUNCTION public.hoop_dm_privacy_set(p_who_can_message text DEFAULT null,
 p_presence_visible boolean DEFAULT null, p_typing_visible boolean DEFAULT null,
 p_read_receipts boolean DEFAULT null)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); e record;
BEGIN
 IF p_who_can_message IS NOT NULL AND p_who_can_message NOT IN ('everyone','following','verified','no_one') THEN
  RAISE EXCEPTION 'Invalid privacy setting' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM hoop_dm_private.effective_privacy(a);
 INSERT INTO hoop_dm_private.privacy_settings AS s
  (member_id,who_can_message,presence_visible,typing_visible,read_receipts,updated_at)
 VALUES(a,coalesce(p_who_can_message,e.who_can_message),coalesce(p_presence_visible,e.presence_visible),
  coalesce(p_typing_visible,e.typing_visible),coalesce(p_read_receipts,e.read_receipts),clock_timestamp())
 ON CONFLICT(member_id) DO UPDATE SET
  who_can_message=EXCLUDED.who_can_message, presence_visible=EXCLUDED.presence_visible,
  typing_visible=EXCLUDED.typing_visible, read_receipts=EXCLUDED.read_receipts,
  updated_at=clock_timestamp();
 SELECT * INTO e FROM hoop_dm_private.effective_privacy(a);
 RETURN jsonb_build_object('who_can_message',e.who_can_message,'presence_visible',e.presence_visible,
  'typing_visible',e.typing_visible,'read_receipts',e.read_receipts);
END $f$;

-- 13. Peer state (receipts / presence / typing) --------------------------------
CREATE FUNCTION public.hoop_dm_peer_state(p_conversation_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=hoop_dm_private.peer(p_conversation_id,a);
 st text; ep record; receipts boolean; rt_at timestamptz; rt_id uuid; ls timestamptz;
BEGIN
 SELECT status INTO st FROM hoop_dm_private.conversations WHERE id=p_conversation_id;
 SELECT * INTO ep FROM hoop_dm_private.effective_privacy(b);
 receipts:=ep.read_receipts AND st='accepted';
 IF receipts THEN
  SELECT created_at,id INTO rt_at,rt_id FROM hoop_dm_private.messages
  WHERE conversation_id=p_conversation_id AND sender_id=a AND read_at IS NOT NULL
  ORDER BY created_at DESC,id DESC LIMIT 1;
 END IF;
 IF ep.presence_visible THEN SELECT last_seen_at INTO ls FROM public.profiles WHERE id=b; END IF;
 RETURN jsonb_build_object('status',st,'receipts_allowed',receipts,
  'peer_read_through_at',rt_at,'peer_read_through_id',rt_id,
  'presence_allowed',ep.presence_visible,'peer_last_seen_at',ls,
  'typing_allowed',ep.typing_visible,
  'peer_role_class',hoop_dm_private.role_class(b),
  'peer_is_club',hoop_dm_private.role_class(b)='club');
END $f$;

-- 14. hoop_dm_send: 4-arg with reply threading and pending rules ---------------
DROP FUNCTION public.hoop_dm_send(uuid,uuid,text);
CREATE FUNCTION public.hoop_dm_send(p_conversation_id uuid,p_message_id uuid,p_body text,
 p_reply_to_id uuid DEFAULT null)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid; msg hoop_dm_private.messages; moment timestamptz;
 caps hoop_dm_private.config; st text; starter uuid;
BEGIN
 b:=hoop_dm_private.peer(p_conversation_id,a);
 PERFORM hoop_dm_private.pair_lock(a,b);
 PERFORM hoop_dm_private.actor();
 b:=hoop_dm_private.peer(p_conversation_id,a);
 SELECT status,started_by INTO st,starter FROM hoop_dm_private.conversations WHERE id=p_conversation_id;
 IF st='pending' AND a<>starter THEN
  RAISE EXCEPTION 'Conversation not accepted yet' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM public.profiles WHERE id=a AND moderation_status='normal') THEN
  RAISE EXCEPTION 'Direct message sending restricted' USING ERRCODE='42501'; END IF;
 IF p_message_id IS NULL OR p_body IS NULL OR char_length(p_body)>2000 OR p_body !~ '[^[:space:]]'
 THEN RAISE EXCEPTION 'Invalid direct message' USING ERRCODE='22023'; END IF;
 IF p_reply_to_id IS NOT NULL AND NOT EXISTS(SELECT FROM hoop_dm_private.messages
   WHERE id=p_reply_to_id AND conversation_id=p_conversation_id) THEN
  RAISE EXCEPTION 'Invalid reply target' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text,92163));
 SELECT * INTO msg FROM hoop_dm_private.messages WHERE id=p_message_id;
 IF FOUND AND (msg.conversation_id<>p_conversation_id OR msg.sender_id<>a OR msg.body<>p_body
   OR msg.reply_to_id IS DISTINCT FROM p_reply_to_id) THEN
  RAISE EXCEPTION 'Invalid direct message identifier' USING ERRCODE='22023'; END IF;
 IF NOT FOUND THEN
  SELECT * INTO STRICT caps FROM hoop_dm_private.config;
  moment:=clock_timestamp();
  IF (SELECT count(*) FROM hoop_dm_private.messages WHERE sender_id=a AND created_at>moment-interval '15 seconds') >= caps.send_burst
  OR (SELECT count(*) FROM hoop_dm_private.messages WHERE sender_id=a AND created_at>moment-interval '1 hour') >= caps.send_hour THEN
   RAISE EXCEPTION 'Direct message sending rate limit reached' USING ERRCODE='54000'; END IF;
  INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at,reply_to_id)
   VALUES(p_message_id,p_conversation_id,a,p_body,moment,p_reply_to_id) RETURNING * INTO msg;
  UPDATE hoop_dm_private.conversations SET last_message_at=msg.created_at,
   last_message_preview=left(msg.body,120),last_message_sender_id=a WHERE id=p_conversation_id;
  IF st='pending' AND a=starter THEN
   -- A fresh starter message re-pends the request for the recipient.
   UPDATE hoop_dm_private.participant_state SET declined_at=NULL
   WHERE conversation_id=p_conversation_id AND member_id=b;
  END IF;
  PERFORM hoop_dm_private.signal(p_conversation_id,least(a,b));
  PERFORM hoop_dm_private.signal(p_conversation_id,greatest(a,b));
 END IF;
 RETURN to_jsonb(msg)-'read_at';
END $f$;

-- 15a. hoop_dm_unread: accepted conversations only ------------------------------
CREATE OR REPLACE FUNCTION public.hoop_dm_unread()
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 RETURN (
  SELECT count(*) FROM hoop_dm_private.conversations c
  CROSS JOIN LATERAL (VALUES(CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END)) p(id)
  JOIN hoop_dm_private.messages m ON m.conversation_id=c.id
  WHERE a IN(c.participant_a_id,c.participant_b_id) AND c.status='accepted'
   AND m.sender_id=p.id AND m.read_at IS NULL AND hoop_dm_private.member_ok(p.id)
   AND NOT hoop_dm_private.blocked(a,p.id)
 );
END $f$;

-- 15b. hoop_dm_search: identity-card columns ------------------------------------
DROP FUNCTION public.hoop_dm_search(text);
CREATE FUNCTION public.hoop_dm_search(p_query text)
RETURNS TABLE(member_id uuid,display_name text,avatar_url text,account_type text,
 role_class text, verified boolean, team_label text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); q text:=lower(btrim(coalesce(p_query,'')));
BEGIN
 IF char_length(q) NOT BETWEEN 2 AND 80 THEN RETURN; END IF;
 RETURN QUERY SELECT p.id,coalesce(nullif(p.display_name,''),'HoopCheck member'),
  CASE WHEN p.avatar_moderation_status='approved' THEN p.avatar_url ELSE null END,
  p.account_type, hoop_dm_private.role_class(p.id), hoop_dm_private.is_verified(p.id),
  hoop_dm_private.team_label(p.id)
 FROM public.profiles p WHERE p.id<>a AND p.profile_visibility='public'
  AND hoop_dm_private.member_ok(p.id) AND NOT hoop_dm_private.blocked(a,p.id)
  AND (strpos(lower(p.display_name),q)>0 OR strpos(lower(p.username),ltrim(q,'@'))>0 AND ltrim(q,'@')<>'')
 ORDER BY lower(p.display_name) NULLS LAST,p.id LIMIT 20;
END $f$;

-- 17. Permissions (DM-1 posture) -----------------------------------------------
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoop_dm_private FROM public,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA hoop_dm_private FROM public,anon,authenticated,service_role;
DO $permissions$
DECLARE f regprocedure;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'public.hoop_dm_open(uuid)'::regprocedure,
  'public.hoop_dm_search(text)'::regprocedure,
  'public.hoop_dm_inbox_v2(integer,integer,integer,timestamptz,uuid)'::regprocedure,
  'public.hoop_dm_pending_conversations(integer,timestamptz,uuid)'::regprocedure,
  'public.hoop_dm_request_count()'::regprocedure,
  'public.hoop_dm_accept(uuid)'::regprocedure,
  'public.hoop_dm_decline(uuid)'::regprocedure,
  'public.hoop_dm_conversation_state(uuid,boolean,boolean,boolean,boolean)'::regprocedure,
  'public.hoop_dm_privacy_get()'::regprocedure,
  'public.hoop_dm_privacy_set(text,boolean,boolean,boolean)'::regprocedure,
  'public.hoop_dm_peer_state(uuid)'::regprocedure,
  'public.hoop_dm_send(uuid,uuid,text,uuid)'::regprocedure,
  'public.hoop_dm_unread()'::regprocedure
 ] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public,anon,authenticated,service_role',f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f);
 END LOOP;
END $permissions$;
COMMIT;

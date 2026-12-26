-- Review-only exact DM routing compatibility for the new account graph.
-- Preserve existing approved threads, legacy contacts, all DM2 role/verification,
-- no-one privacy, block, membership and rate checks. Never auto-accept a follow
-- request as a message request or vice versa. No live change.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('hoopcheck_follow_private.accepted(uuid,uuid)') IS NULL OR
 to_regprocedure('hoopcheck_follow_private.mode_for(uuid)') IS NULL OR to_regprocedure('hoopcheck_follow_private.lock_graph()') IS NULL
 THEN RAISE EXCEPTION 'Follow privacy core prerequisites absent'; END IF;
END $$;

-- Exact verified production and isolated present-function preimages.
DO $catalog$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('hoop_dm_private.follows_member(uuid,uuid)') AND (
    (md5(p.prosrc)='6ce9268232c6689bb0f181e8717693e8' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS FALSE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres}')
    OR (md5(p.prosrc)='db9bfa4be901f78efc69b867f7822048' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS FALSE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: hoop_dm_private.follows_member(uuid,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('hoop_dm_private.route(uuid,uuid)') AND (
    (md5(p.prosrc)='acbf7ae34fcac69e834fb573eba9fe41' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS FALSE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres}')
    OR (md5(p.prosrc)='d8a49467f4c2ad05d29cfca2e63ee35e' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS FALSE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: hoop_dm_private.route(uuid,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoop_dm_open(uuid)') AND (
    (md5(p.prosrc)='5f410ce0b50153ec9add4301cbd90992' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
    OR (md5(p.prosrc)='d18c1c3ffa8185c898a1e08700123239' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: public.hoop_dm_open(uuid)'; END IF;
 IF NOT (
   ((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.follows_member(uuid,uuid)'))='6ce9268232c6689bb0f181e8717693e8'
    AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.route(uuid,uuid)'))='acbf7ae34fcac69e834fb573eba9fe41'
    AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoop_dm_open(uuid)'))='5f410ce0b50153ec9add4301cbd90992')
   OR
   ((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.follows_member(uuid,uuid)'))='db9bfa4be901f78efc69b867f7822048'
    AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.route(uuid,uuid)'))='d8a49467f4c2ad05d29cfca2e63ee35e'
    AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoop_dm_open(uuid)'))='d18c1c3ffa8185c898a1e08700123239')
 ) THEN RAISE EXCEPTION 'Mixed DM catalog origin tuple; reconcile separately'; END IF;
END $catalog$;

CREATE OR REPLACE FUNCTION hoop_dm_private.follows_member(a uuid, b uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT CASE WHEN public.hoopcheck_account_privacy_policy_active() IS TRUE THEN hoopcheck_follow_private.accepted(a,b)
 WHEN public.hoopcheck_account_privacy_policy_active() IS FALSE THEN EXISTS(SELECT FROM public.follow_relationships
  WHERE follower_id=a AND target_id=b AND target_type IN ('fan','player','team')) ELSE false END
$f$;
CREATE OR REPLACE FUNCTION hoop_dm_private.route(a uuid, b uuid)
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
 IF public.hoopcheck_account_privacy_policy_active() IS TRUE
   AND hoopcheck_follow_private.mode_for(b)='private'
   AND NOT hoopcheck_follow_private.accepted(a,b) THEN base:='request'; END IF;
 IF public.hoopcheck_account_privacy_policy_active() IS NULL THEN
   RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 RETURN base;
END $f$;
CREATE OR REPLACE FUNCTION public.hoop_dm_open(p_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=p_member_id; cid uuid; cap int;
 st text; rt text;
BEGIN
 IF b IS NULL OR b=a THEN RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 IF public.hoopcheck_account_privacy_policy_active() IS TRUE THEN PERFORM hoopcheck_follow_private.lock_graph(); END IF;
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
ROLLBACK;

-- DM-1: free basic direct messages — core backend (install order 1 of 3).
-- Promoted 2026-12-19 from supabase/candidates/dm1_basic_direct_messages_review_only.sql
-- after reconciliation against the 2026-12-14 production schema export. Verified
-- against production shapes: public.profiles (moderation_status, is_adult,
-- profile_visibility, avatar_moderation_status), public.user_blocks primary key
-- (blocker_id, blocked_id), public.profile_reports (reason CHECK caps at 500
-- chars; the '[DM <uuid>] ' prefix plus the 450-char reason cap below stays
-- within it; status 'open' is valid), public.player_contact_requests
-- (requester_id, player_id, status, responded_at),
-- hoopcheck_deletion_private.frozen_accounts(owner_id),
-- public.confirm_active_account_session() and hoopcheck_security.mfa_satisfied().
-- No hoop_dm_* objects existed in production at reconciliation time.
-- Installs with the server switch OFF (hoop_dm_private.config.enabled=false);
-- activation is a separate verified production step (see docs/HOOPCHECK_DM_1.md).
-- Basic DMs do not grant legacy Player contact consent.
BEGIN;
CREATE SCHEMA hoop_dm_private;
REVOKE ALL ON SCHEMA hoop_dm_private FROM public, anon, authenticated, service_role;
CREATE TABLE hoop_dm_private.config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  send_burst int NOT NULL DEFAULT 12 CHECK (send_burst > 0),
  send_hour int NOT NULL DEFAULT 180 CHECK (send_hour >= send_burst),
  starts_hour int NOT NULL DEFAULT 25 CHECK (starts_hour > 0),
  new_starts_hour int NOT NULL DEFAULT 5 CHECK (new_starts_hour BETWEEN 1 AND starts_hour)
);
INSERT INTO hoop_dm_private.config DEFAULT VALUES;
CREATE TABLE hoop_dm_private.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_a_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  participant_b_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  started_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_message_at timestamptz, last_message_preview text, last_message_sender_id uuid,
  UNIQUE (participant_a_id,participant_b_id),
  CHECK (participant_a_id < participant_b_id AND started_by IN (participant_a_id, participant_b_id))
);
CREATE INDEX dm_inbox_a ON hoop_dm_private.conversations(participant_a_id, last_message_at DESC, id DESC);
CREATE INDEX dm_inbox_b ON hoop_dm_private.conversations(participant_b_id, last_message_at DESC, id DESC);
CREATE INDEX dm_starts ON hoop_dm_private.conversations(started_by,created_at DESC);
CREATE TABLE hoop_dm_private.messages (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) <= 2000 AND body ~ '[^[:space:]]'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz
);
CREATE INDEX dm_history ON hoop_dm_private.messages(conversation_id,created_at DESC,id DESC);
CREATE INDEX dm_unread ON hoop_dm_private.messages(conversation_id,created_at,id) WHERE read_at IS NULL;
CREATE INDEX dm_sends ON hoop_dm_private.messages(sender_id,created_at DESC);

-- Signals carry no content and never authorize history. Only the caller's
-- own signal rows are published; all actual data comes through checked RPCs.
CREATE TABLE public.hoop_dm_signals (
 member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 conversation_id uuid NOT NULL REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE,
 revision bigint NOT NULL DEFAULT 1,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(member_id,conversation_id)
);
ALTER TABLE public.hoop_dm_signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hoop_dm_signals FROM public,anon,authenticated,service_role;
GRANT SELECT ON public.hoop_dm_signals TO authenticated;
CREATE POLICY hoop_dm_own_signal ON public.hoop_dm_signals FOR SELECT TO authenticated
 USING (member_id = (select auth.uid()) AND (select public.confirm_active_account_session()) IS TRUE
   AND (select hoopcheck_security.mfa_satisfied()) IS TRUE);

CREATE FUNCTION hoop_dm_private.member_ok(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id
  WHERE p.id=p_id AND p.moderation_status <> 'suspended' AND p.is_adult IS TRUE
  AND u.role='authenticated' AND u.is_anonymous IS FALSE AND (u.banned_until IS NULL OR u.banned_until <= now())
  AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p.id))
$f$;
CREATE FUNCTION hoop_dm_private.actor()
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path='' AS $f$
BEGIN
 IF public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
   OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE enabled)
   OR NOT hoop_dm_private.member_ok(auth.uid()) THEN
  RAISE EXCEPTION 'Direct messages unavailable' USING ERRCODE='42501'; END IF;
 RETURN auth.uid();
END $f$;
CREATE FUNCTION hoop_dm_private.blocked(a uuid,b uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.user_blocks
  WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a))
$f$;
CREATE FUNCTION hoop_dm_private.pair_lock(a uuid,b uuid)
RETURNS void LANGUAGE sql VOLATILE SET search_path='' AS $f$
 SELECT pg_advisory_xact_lock(hashtextextended(least(a,b)::text||':'||greatest(a,b)::text,92161))
$f$;
CREATE FUNCTION hoop_dm_private.signal(p_conversation uuid, p_member uuid)
RETURNS void LANGUAGE sql VOLATILE SET search_path='' AS $f$
 INSERT INTO public.hoop_dm_signals AS s(member_id,conversation_id) VALUES(p_member,p_conversation)
 ON CONFLICT(member_id,conversation_id) DO UPDATE SET revision=s.revision+1,changed_at=clock_timestamp()
$f$;
-- Share the same pair lock as sending so a completed Block never races a DM
-- insertion. A content-free event causes both clients to recheck history.
CREATE FUNCTION hoop_dm_private.block_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid; b uuid; cid uuid;
BEGIN
 IF TG_OP='DELETE' THEN a:=old.blocker_id;b:=old.blocked_id;
 ELSE a:=new.blocker_id;b:=new.blocked_id; END IF;
 PERFORM hoop_dm_private.pair_lock(a,b);
 SELECT id INTO cid FROM hoop_dm_private.conversations
 WHERE participant_a_id=least(a,b) AND participant_b_id=greatest(a,b);
 IF cid IS NOT NULL THEN
  PERFORM hoop_dm_private.signal(cid,least(a,b));
  PERFORM hoop_dm_private.signal(cid,greatest(a,b));
 END IF;
 RETURN NULL;
END $f$;
CREATE TRIGGER hoop_dm_block_changed AFTER INSERT OR DELETE ON public.user_blocks
FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.block_changed();

CREATE FUNCTION hoop_dm_private.peer(p_conversation uuid, a uuid, allow_blocked boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path='' AS $f$
DECLARE b uuid;
BEGIN
 SELECT CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END INTO b
 FROM hoop_dm_private.conversations c WHERE c.id=p_conversation AND a IN(c.participant_a_id,c.participant_b_id);
 IF b IS NULL OR (NOT allow_blocked AND (NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b)))
 THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 RETURN b;
END $f$;

CREATE FUNCTION public.hoop_dm_open(p_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=p_member_id; cid uuid; cap int;
BEGIN
 IF b IS NULL OR b=a THEN RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 PERFORM hoop_dm_private.pair_lock(a,b);
 IF NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b) THEN
  RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO cid FROM hoop_dm_private.conversations WHERE participant_a_id=least(a,b) AND participant_b_id=greatest(a,b);
 IF cid IS NOT NULL THEN RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',b); END IF;
 SELECT id INTO cid FROM public.player_contact_requests r
 WHERE r.status='accepted' AND ((r.requester_id=a AND r.player_id=b) OR (r.requester_id=b AND r.player_id=a))
 ORDER BY r.responded_at DESC NULLS LAST,r.id LIMIT 1;
 IF cid IS NOT NULL THEN RETURN jsonb_build_object('kind','legacy','conversation_id',cid,'member_id',b); END IF;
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
 INSERT INTO hoop_dm_private.conversations(participant_a_id,participant_b_id,started_by)
 VALUES(least(a,b),greatest(a,b),a) RETURNING id INTO cid;
 RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',b);
END $f$;

CREATE FUNCTION public.hoop_dm_search(p_query text)
RETURNS TABLE(member_id uuid,display_name text,avatar_url text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); q text:=lower(btrim(coalesce(p_query,'')));
BEGIN
 IF char_length(q) NOT BETWEEN 2 AND 80 THEN RETURN; END IF;
 RETURN QUERY SELECT p.id,coalesce(nullif(p.display_name,''),'HoopCheck member'),
  CASE WHEN p.avatar_moderation_status='approved' THEN p.avatar_url ELSE null END
 FROM public.profiles p WHERE p.id<>a AND p.profile_visibility='public'
  AND hoop_dm_private.member_ok(p.id) AND NOT hoop_dm_private.blocked(a,p.id)
  AND (strpos(lower(p.display_name),q)>0 OR strpos(lower(p.username),ltrim(q,'@'))>0 AND ltrim(q,'@')<>'')
 ORDER BY lower(p.display_name) NULLS LAST,p.id LIMIT 20;
END $f$;

CREATE FUNCTION public.hoop_dm_inbox(p_limit integer DEFAULT 30,p_before_at timestamptz DEFAULT null,p_before_id uuid DEFAULT null)
RETURNS TABLE(conversation_id uuid,member_id uuid,display_name text,avatar_url text,last_message_at timestamptz,last_message_preview text,last_message_sender_id uuid,unread_count bigint,can_send boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 IF (p_before_at IS NULL) <> (p_before_id IS NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT c.id,p.id,
  CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END,
  CASE WHEN p.profile_visibility='public' AND p.avatar_moderation_status='approved' THEN p.avatar_url ELSE null END,
  c.last_message_at,c.last_message_preview,c.last_message_sender_id,
  (SELECT count(*) FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id AND m.sender_id<>a AND m.read_at IS NULL),
  (SELECT owner.moderation_status='normal' FROM public.profiles owner WHERE owner.id=a)
 FROM hoop_dm_private.conversations c JOIN public.profiles p
 ON p.id=CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END
 WHERE a IN(c.participant_a_id,c.participant_b_id) AND c.last_message_at IS NOT NULL
 AND hoop_dm_private.member_ok(p.id) AND NOT hoop_dm_private.blocked(a,p.id)
 AND (p_before_at IS NULL OR (c.last_message_at,c.id)<(p_before_at,p_before_id))
 ORDER BY c.last_message_at DESC,c.id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100));
END $f$;

CREATE FUNCTION public.hoop_dm_history(p_conversation_id uuid,p_limit integer DEFAULT 50,p_before_at timestamptz DEFAULT null,p_before_id uuid DEFAULT null,p_after_at timestamptz DEFAULT null,p_after_id uuid DEFAULT null)
RETURNS TABLE(id uuid,conversation_id uuid,sender_id uuid,body text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 PERFORM hoop_dm_private.peer(p_conversation_id,a);
 IF (p_before_at IS NULL) <> (p_before_id IS NULL) OR (p_after_at IS NULL) <> (p_after_id IS NULL)
 OR (p_before_at IS NOT NULL AND p_after_at IS NOT NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT m.id,m.conversation_id,m.sender_id,m.body,m.created_at
 FROM hoop_dm_private.messages m WHERE m.conversation_id=p_conversation_id
 AND (p_before_at IS NULL OR (m.created_at,m.id)<(p_before_at,p_before_id))
 AND (p_after_at IS NULL OR (m.created_at,m.id)>(p_after_at,p_after_id))
 ORDER BY CASE WHEN p_after_at IS NOT NULL THEN m.created_at END ASC,
 CASE WHEN p_after_at IS NOT NULL THEN m.id END ASC,m.created_at DESC,m.id DESC
 LIMIT greatest(1,least(coalesce(p_limit,50),100));
END $f$;

CREATE FUNCTION public.hoop_dm_send(p_conversation_id uuid,p_message_id uuid,p_body text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid; msg hoop_dm_private.messages; moment timestamptz; caps hoop_dm_private.config;
BEGIN
 b:=hoop_dm_private.peer(p_conversation_id,a);
 PERFORM hoop_dm_private.pair_lock(a,b);
 PERFORM hoop_dm_private.actor();
 PERFORM hoop_dm_private.peer(p_conversation_id,a);
 IF NOT EXISTS(SELECT FROM public.profiles WHERE id=a AND moderation_status='normal') THEN
  RAISE EXCEPTION 'Direct message sending restricted' USING ERRCODE='42501'; END IF;
 IF p_message_id IS NULL OR p_body IS NULL OR char_length(p_body)>2000 OR p_body !~ '[^[:space:]]'
 THEN RAISE EXCEPTION 'Invalid direct message' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text,92163));
 SELECT * INTO msg FROM hoop_dm_private.messages WHERE id=p_message_id;
 IF FOUND AND (msg.conversation_id<>p_conversation_id OR msg.sender_id<>a OR msg.body<>p_body) THEN
  RAISE EXCEPTION 'Invalid direct message identifier' USING ERRCODE='22023'; END IF;
 IF NOT FOUND THEN
  SELECT * INTO STRICT caps FROM hoop_dm_private.config;
  moment:=clock_timestamp();
  IF (SELECT count(*) FROM hoop_dm_private.messages WHERE sender_id=a AND created_at>moment-interval '15 seconds') >= caps.send_burst
  OR (SELECT count(*) FROM hoop_dm_private.messages WHERE sender_id=a AND created_at>moment-interval '1 hour') >= caps.send_hour THEN
   RAISE EXCEPTION 'Direct message sending rate limit reached' USING ERRCODE='54000'; END IF;
  INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at)
   VALUES(p_message_id,p_conversation_id,a,p_body,moment) RETURNING * INTO msg;
  UPDATE hoop_dm_private.conversations SET last_message_at=msg.created_at,
   last_message_preview=left(msg.body,120),last_message_sender_id=a WHERE id=p_conversation_id;
  PERFORM hoop_dm_private.signal(p_conversation_id,least(a,b));
  PERFORM hoop_dm_private.signal(p_conversation_id,greatest(a,b));
 END IF;
 RETURN to_jsonb(msg)-'read_at';
END $f$;

CREATE FUNCTION public.hoop_dm_read(p_conversation_id uuid,p_through_at timestamptz,p_through_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid; n integer;
BEGIN
 b:=hoop_dm_private.peer(p_conversation_id,a);
 PERFORM hoop_dm_private.pair_lock(a,b);
 PERFORM hoop_dm_private.actor();
 PERFORM hoop_dm_private.peer(p_conversation_id,a);
 IF NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.conversation_id=p_conversation_id AND (m.created_at,m.id)=(p_through_at,p_through_id))
 THEN RAISE EXCEPTION 'Invalid read position' USING ERRCODE='22023'; END IF;
 UPDATE hoop_dm_private.messages m SET read_at=clock_timestamp()
 WHERE m.conversation_id=p_conversation_id AND m.sender_id<>a AND m.read_at IS NULL
 AND (m.created_at,m.id)<=(p_through_at,p_through_id);
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n>0 THEN PERFORM hoop_dm_private.signal(p_conversation_id,a); END IF;
 RETURN n;
END $f$;

CREATE FUNCTION public.hoop_dm_unread()
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 RETURN (
  SELECT count(*) FROM hoop_dm_private.conversations c
  CROSS JOIN LATERAL (VALUES(CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END)) p(id)
  JOIN hoop_dm_private.messages m ON m.conversation_id=c.id
  WHERE a IN(c.participant_a_id,c.participant_b_id)
   AND m.sender_id=p.id AND m.read_at IS NULL AND hoop_dm_private.member_ok(p.id)
   AND NOT hoop_dm_private.blocked(a,p.id)
 );
END $f$;

CREATE FUNCTION public.hoop_dm_block(p_conversation_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=hoop_dm_private.peer(p_conversation_id,a,true);
BEGIN
 -- The shared block trigger takes the pair lock. Taking it before the insert
 -- can invert lock order with concurrent existing-account block actions.
 INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES(a,b) ON CONFLICT(blocker_id,blocked_id) DO NOTHING;
 RETURN true;
END $f$;

CREATE FUNCTION public.hoop_dm_report(p_conversation_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=hoop_dm_private.peer(p_conversation_id,a,true); rid uuid;
BEGIN
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 450 THEN
  RAISE EXCEPTION 'Invalid report reason' USING ERRCODE='22023'; END IF;
 INSERT INTO public.profile_reports(profile_id,reporter_id,reason,status)
 VALUES(b,a,'[DM '||p_conversation_id::text||'] '||btrim(p_reason),'open') RETURNING id INTO rid;
 RETURN rid;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoop_dm_private FROM public,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA hoop_dm_private FROM public,anon,authenticated,service_role;
DO $permissions$
DECLARE f regprocedure;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'public.hoop_dm_open(uuid)'::regprocedure,'public.hoop_dm_search(text)'::regprocedure,
  'public.hoop_dm_inbox(integer,timestamptz,uuid)'::regprocedure,'public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid)'::regprocedure,
  'public.hoop_dm_send(uuid,uuid,text)'::regprocedure,'public.hoop_dm_read(uuid,timestamptz,uuid)'::regprocedure,
  'public.hoop_dm_report(uuid,text)'::regprocedure,'public.hoop_dm_block(uuid)'::regprocedure,
  'public.hoop_dm_unread()'::regprocedure
 ] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public,anon,authenticated,service_role',f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f);
 END LOOP;
END $permissions$;
ALTER PUBLICATION supabase_realtime ADD TABLE public.hoop_dm_signals;
COMMIT;

-- REVIEW ONLY. Adds permission before a new free DM; existing consent stays intact.
-- No production migration, flag activation, text preview or push. Apply after DM-1.
BEGIN;
ALTER TABLE hoop_dm_private.config ADD COLUMN requests_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE hoop_dm_private.conversations ADD COLUMN request_accepted_at timestamptz;
CREATE INDEX hoop_dm_accepted_inbox_a ON hoop_dm_private.conversations(participant_a_id,
 (coalesce(last_message_at,request_accepted_at)) DESC,id DESC);
CREATE INDEX hoop_dm_accepted_inbox_b ON hoop_dm_private.conversations(participant_b_id,
 (coalesce(last_message_at,request_accepted_at)) DESC,id DESC);
CREATE TABLE hoop_dm_private.requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sender uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 recipient uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','accepted','declined')),
 CHECK(sender<>recipient)
);
CREATE UNIQUE INDEX hoop_dm_request_pair ON hoop_dm_private.requests(least(sender,recipient),greatest(sender,recipient));
CREATE INDEX hoop_dm_requests_sender ON hoop_dm_private.requests(sender,created_at DESC);
CREATE INDEX hoop_dm_requests_recipient ON hoop_dm_private.requests(recipient,created_at DESC);
ALTER TABLE hoop_dm_private.requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.requests FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoop_dm_private.peer(p_conversation uuid, a uuid, allow_blocked boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path='' AS $f$
DECLARE b uuid;
BEGIN
 SELECT CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END INTO b
 FROM hoop_dm_private.conversations c WHERE c.id=p_conversation AND a IN(c.participant_a_id,c.participant_b_id)
 AND (c.last_message_at IS NOT NULL OR c.request_accepted_at IS NOT NULL
   OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled));
 IF b IS NULL OR (NOT allow_blocked AND (NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b)))
 THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 RETURN b;
END $f$;

CREATE OR REPLACE FUNCTION public.hoop_dm_open(p_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=p_member_id; cid uuid; cap int;
BEGIN
 IF b IS NULL OR b=a THEN RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 PERFORM hoop_dm_private.pair_lock(a,b);
 IF NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b) THEN
  RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO cid FROM hoop_dm_private.conversations WHERE participant_a_id=least(a,b) AND participant_b_id=greatest(a,b)
 AND (last_message_at IS NOT NULL OR request_accepted_at IS NOT NULL
   OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled));
 IF cid IS NOT NULL THEN RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',b); END IF;
 SELECT id INTO cid FROM public.player_contact_requests r
 WHERE r.status='accepted' AND ((r.requester_id=a AND r.player_id=b) OR (r.requester_id=b AND r.player_id=a))
 ORDER BY r.responded_at DESC NULLS LAST,r.id LIMIT 1;
 IF cid IS NOT NULL THEN RETURN jsonb_build_object('kind','legacy','conversation_id',cid,'member_id',b); END IF;
 IF EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled) THEN
  RAISE EXCEPTION 'A message request is required' USING ERRCODE='42501'; END IF;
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

CREATE OR REPLACE FUNCTION public.hoop_dm_inbox(p_limit integer DEFAULT 30,p_before_at timestamptz DEFAULT null,p_before_id uuid DEFAULT null)
RETURNS TABLE(conversation_id uuid,member_id uuid,display_name text,avatar_url text,last_message_at timestamptz,last_message_preview text,last_message_sender_id uuid,unread_count bigint,can_send boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 IF (p_before_at IS NULL) <> (p_before_id IS NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT c.id,p.id,
  CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END,
  CASE WHEN p.profile_visibility='public' AND p.avatar_moderation_status='approved' THEN p.avatar_url ELSE null END,
  coalesce(c.last_message_at,c.request_accepted_at),c.last_message_preview,c.last_message_sender_id,
  (SELECT count(*) FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id AND m.sender_id<>a AND m.read_at IS NULL),
  (SELECT owner.moderation_status='normal' FROM public.profiles owner WHERE owner.id=a)
 FROM hoop_dm_private.conversations c JOIN public.profiles p
 ON p.id=CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END
 WHERE a IN(c.participant_a_id,c.participant_b_id) AND (c.last_message_at IS NOT NULL OR c.request_accepted_at IS NOT NULL)
 AND hoop_dm_private.member_ok(p.id) AND NOT hoop_dm_private.blocked(a,p.id)
 AND (p_before_at IS NULL OR (coalesce(c.last_message_at,c.request_accepted_at),c.id)<(p_before_at,p_before_id))
 ORDER BY coalesce(c.last_message_at,c.request_accepted_at) DESC,c.id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100));
END $f$;

CREATE OR REPLACE FUNCTION hoop_dm_private.block_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid; b uuid; cid uuid;
BEGIN
 IF TG_OP='DELETE' THEN a:=old.blocker_id;b:=old.blocked_id;
 ELSE a:=new.blocker_id;b:=new.blocked_id; END IF;
 PERFORM hoop_dm_private.pair_lock(a,b);
 IF TG_OP='INSERT' THEN
  UPDATE hoop_dm_private.requests SET state='declined'
  WHERE least(sender,recipient)=least(a,b) AND greatest(sender,recipient)=greatest(a,b) AND state='pending';
 END IF;
 SELECT id INTO cid FROM hoop_dm_private.conversations
 WHERE participant_a_id=least(a,b) AND participant_b_id=greatest(a,b);
 IF cid IS NOT NULL THEN
  PERFORM hoop_dm_private.signal(cid,least(a,b));
  PERFORM hoop_dm_private.signal(cid,greatest(a,b));
 END IF;
 RETURN NULL;
END $f$;
CREATE FUNCTION public.hoop_dm_request_open(p_member_id uuid,p_send boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); b uuid:=p_member_id; cid uuid; cap int; req hoop_dm_private.requests;
BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled)
 OR b IS NULL OR b=a THEN RAISE EXCEPTION 'Message requests unavailable' USING ERRCODE='42501'; END IF;
 PERFORM hoop_dm_private.pair_lock(a,b);
 PERFORM hoop_dm_private.actor();
 IF NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b) THEN
   RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO cid FROM hoop_dm_private.conversations
 WHERE participant_a_id=least(a,b) AND participant_b_id=greatest(a,b)
  AND (last_message_at IS NOT NULL OR request_accepted_at IS NOT NULL);
 IF cid IS NOT NULL THEN RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',b); END IF;
 SELECT id INTO cid FROM public.player_contact_requests r
 WHERE r.status='accepted' AND ((r.requester_id=a AND r.player_id=b) OR (r.requester_id=b AND r.player_id=a))
 ORDER BY r.responded_at DESC NULLS LAST,r.id LIMIT 1;
 IF cid IS NOT NULL THEN RETURN jsonb_build_object('kind','legacy','conversation_id',cid,'member_id',b); END IF;
 SELECT * INTO req FROM hoop_dm_private.requests
 WHERE least(sender,recipient)=least(a,b) AND greatest(sender,recipient)=greatest(a,b);
 IF FOUND AND req.created_at>now()-interval '30 days' THEN
  IF req.state='pending' THEN RETURN jsonb_build_object('kind',CASE WHEN req.sender=a THEN 'sent' ELSE 'incoming' END,'member_id',b); END IF;
  RETURN jsonb_build_object('kind','unavailable','member_id',b);
 END IF;
 IF NOT EXISTS(SELECT FROM public.profiles WHERE id=b AND profile_visibility='public')
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=a AND moderation_status='normal')
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=b AND moderation_status='normal') THEN
  RAISE EXCEPTION 'Member unavailable' USING ERRCODE='42501'; END IF;
 IF p_send IS DISTINCT FROM true THEN RETURN jsonb_build_object('kind','available','member_id',b); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text,92162));
 SELECT CASE WHEN u.created_at>now()-interval '7 days' THEN c.new_starts_hour ELSE c.starts_hour END INTO STRICT cap
 FROM hoop_dm_private.config c CROSS JOIN auth.users u WHERE u.id=a;
 IF (SELECT count(*) FROM hoop_dm_private.requests WHERE sender=a AND created_at>now()-interval '1 hour')>=cap
 OR (SELECT count(*) FROM hoop_dm_private.requests WHERE sender=a AND state='pending' AND created_at>now()-interval '30 days')>=30 THEN
  RAISE EXCEPTION 'Message request limit reached' USING ERRCODE='54000'; END IF;
 -- A separate recipient lane prevents many senders from flooding one inbox.
 PERFORM pg_advisory_xact_lock(hashtextextended(b::text,92164));
 IF (SELECT count(*) FROM hoop_dm_private.requests WHERE recipient=b AND state='pending' AND created_at>now()-interval '30 days')>=20 THEN
  RAISE EXCEPTION 'Message requests unavailable' USING ERRCODE='42501'; END IF;
 DELETE FROM hoop_dm_private.requests WHERE id=req.id AND created_at<=now()-interval '30 days';
 INSERT INTO hoop_dm_private.requests(sender,recipient) VALUES(a,b);
 RETURN jsonb_build_object('kind','sent','member_id',b);
END $f$;

CREATE FUNCTION public.hoop_dm_requests()
RETURNS TABLE(request_id uuid,member_id uuid,display_name text,direction text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled) THEN
  RAISE EXCEPTION 'Message requests unavailable' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT r.id,p.id,
   CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END,
   CASE WHEN r.recipient=a THEN 'incoming' ELSE 'sent' END,r.created_at
 FROM hoop_dm_private.requests r JOIN public.profiles p ON p.id=CASE WHEN r.recipient=a THEN r.sender ELSE r.recipient END
 WHERE a IN(r.sender,r.recipient) AND r.state='pending' AND r.created_at>now()-interval '30 days'
  AND hoop_dm_private.member_ok(p.id) AND p.moderation_status='normal' AND NOT hoop_dm_private.blocked(a,p.id)
 ORDER BY r.created_at DESC,r.id LIMIT 50;
END $f$;

CREATE FUNCTION public.hoop_dm_request_respond(p_request_id uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); req hoop_dm_private.requests; cid uuid;
BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled)
 OR p_action IS NULL OR p_action NOT IN('accept','decline','block') THEN
  RAISE EXCEPTION 'Message request unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO req FROM hoop_dm_private.requests WHERE id=p_request_id AND recipient=a AND created_at>now()-interval '30 days';
 IF NOT FOUND THEN RAISE EXCEPTION 'Message request unavailable' USING ERRCODE='42501'; END IF;
 PERFORM hoop_dm_private.pair_lock(a,req.sender);
 PERFORM hoop_dm_private.actor();
 SELECT * INTO req FROM hoop_dm_private.requests WHERE id=p_request_id AND recipient=a AND created_at>now()-interval '30 days' FOR UPDATE;
 IF NOT FOUND OR NOT hoop_dm_private.member_ok(req.sender) THEN RAISE EXCEPTION 'Message request unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='block' AND req.state IN('pending','declined') THEN
  INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES(a,req.sender) ON CONFLICT DO NOTHING;
  UPDATE hoop_dm_private.requests SET state='declined' WHERE id=req.id;
  RETURN jsonb_build_object('kind','blocked','member_id',req.sender);
 END IF;
 IF hoop_dm_private.blocked(a,req.sender) THEN RAISE EXCEPTION 'Message request unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='decline' AND req.state IN('pending','declined') THEN
  UPDATE hoop_dm_private.requests SET state='declined' WHERE id=req.id;
  RETURN jsonb_build_object('kind','declined','member_id',req.sender);
 END IF;
 IF p_action IS DISTINCT FROM 'accept' OR req.state NOT IN('pending','accepted')
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=a AND moderation_status='normal')
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=req.sender AND moderation_status='normal') THEN
  RAISE EXCEPTION 'Message request unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO cid FROM public.player_contact_requests r WHERE r.status='accepted'
  AND ((r.requester_id=a AND r.player_id=req.sender) OR (r.requester_id=req.sender AND r.player_id=a))
 ORDER BY r.responded_at DESC NULLS LAST,r.id LIMIT 1;
 UPDATE hoop_dm_private.requests SET state='accepted' WHERE id=req.id;
 IF cid IS NOT NULL THEN RETURN jsonb_build_object('kind','legacy','conversation_id',cid,'member_id',req.sender); END IF;
 INSERT INTO hoop_dm_private.conversations AS c(participant_a_id,participant_b_id,started_by,request_accepted_at)
 VALUES(least(a,req.sender),greatest(a,req.sender),req.sender,clock_timestamp())
 ON CONFLICT(participant_a_id,participant_b_id) DO UPDATE SET request_accepted_at=coalesce(c.request_accepted_at,excluded.request_accepted_at)
 RETURNING id INTO cid;
 PERFORM hoop_dm_private.signal(cid,a); PERFORM hoop_dm_private.signal(cid,req.sender);
 RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',req.sender);
END $f$;

REVOKE ALL ON FUNCTION public.hoop_dm_request_open(uuid,boolean),public.hoop_dm_requests(),public.hoop_dm_request_respond(uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoop_dm_request_open(uuid,boolean),public.hoop_dm_requests(),public.hoop_dm_request_respond(uuid,text) TO authenticated;
COMMIT;

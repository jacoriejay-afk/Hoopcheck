-- REVIEW ONLY: forward correction after DM-1 request candidate and DM-2 migrations.
-- Existing accepted conversations and legacy consent remain unchanged. No activation.
BEGIN;
CREATE OR REPLACE FUNCTION public.hoop_dm_request_open(p_member_id uuid, p_send boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 -- Use the same privacy, agent verification and club routing policy as DM-2.
 PERFORM hoop_dm_private.route(a,b);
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
 -- Recheck immediately before recording new contact.
 PERFORM hoop_dm_private.route(a,b);
 DELETE FROM hoop_dm_private.requests WHERE id=req.id AND created_at<=now()-interval '30 days';
 INSERT INTO hoop_dm_private.requests(sender,recipient) VALUES(a,b);
 RETURN jsonb_build_object('kind','sent','member_id',b);
END $function$;
CREATE OR REPLACE FUNCTION public.hoop_dm_request_respond(p_request_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 INSERT INTO hoop_dm_private.conversations AS c(participant_a_id,participant_b_id,started_by,request_accepted_at,status)
 VALUES(least(a,req.sender),greatest(a,req.sender),req.sender,clock_timestamp(),'accepted')
 ON CONFLICT(participant_a_id,participant_b_id) DO UPDATE SET request_accepted_at=coalesce(c.request_accepted_at,excluded.request_accepted_at),status='accepted'
 RETURNING id INTO cid;
 PERFORM hoop_dm_private.signal(cid,a); PERFORM hoop_dm_private.signal(cid,req.sender);
 RETURN jsonb_build_object('kind','direct','conversation_id',cid,'member_id',req.sender);
END $function$;
REVOKE ALL ON FUNCTION public.hoop_dm_request_open(uuid,boolean),public.hoop_dm_request_respond(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoop_dm_request_open(uuid,boolean),public.hoop_dm_request_respond(uuid,text) TO authenticated;
COMMIT;

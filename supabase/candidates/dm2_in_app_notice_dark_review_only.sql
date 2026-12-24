-- REVIEW ONLY, rollback. DM2 in-app text/request notices; explicitly dark by default.
-- No OS push, device tokens, raw message body, JWT impersonation or new user data.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regclass('hoop_dm_private.notice_config') IS NOT NULL
 OR to_regprocedure('public.hoop_dm_notice_visible(uuid,uuid,uuid,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass
 AND conname='notifications_notification_type_check'
 AND pg_get_constraintdef(oid)='CHECK (((notification_type = ANY (ARRAY[''review''::text, ''rating''::text, ''update''::text, ''game_reminder''::text, ''group_request''::text, ''group_approved''::text, ''group_report''::text])) OR (notification_type = ''chat_message''::text) OR (notification_type = ''trust_score''::text) OR (notification_type = ANY (ARRAY[''group_invitation''::text, ''group_channel_message''::text])) OR (notification_type = ''private_group_message''::text) OR (notification_type = ''new_follower''::text)))')
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass
 AND conname='notifications_target_type_check'
 AND pg_get_constraintdef(oid)='CHECK (((target_type = ANY (ARRAY[''team''::text, ''coach''::text, ''league''::text, ''game''::text])) OR (target_type = ''conversation''::text) OR (target_type = ANY (ARRAY[''group_invite''::text, ''group_discussion''::text])) OR (target_type = ''private_group_event''::text) OR (target_type = ''follow_event''::text)))')
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoop_dm_private.actor()'::regprocedure) IS DISTINCT FROM '87f93b2213e75504f5ddbe3924f56586'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoop_dm_private.member_ok(uuid)'::regprocedure) IS DISTINCT FROM 'ee511a0b29c4a1f678aa56677bff4b78'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoop_dm_private.blocked(uuid,uuid)'::regprocedure) IS DISTINCT FROM '2050d01d2cabebef904e0aa850b5c2dd'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoop_dm_private.peer(uuid,uuid,boolean)'::regprocedure) IS DISTINCT FROM '5687b78b297d93f10196c25e33db36c5'
 THEN RAISE EXCEPTION 'Exact notice source parity required'; END IF;
END $guard$;
CREATE TABLE hoop_dm_private.notice_config(singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoop_dm_private.notice_config VALUES(true,false);
ALTER TABLE hoop_dm_private.notice_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoop_dm_private.notice_config FROM PUBLIC,anon,authenticated,service_role;
-- Extend ONLY the two exact CHECK allowlists and add a paired generic-content restriction.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK (
 notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','dm2_message','dm2_request'));
ALTER TABLE public.notifications DROP CONSTRAINT notifications_target_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_type_check CHECK (
 target_type IN ('team','coach','league','game','conversation','group_invite','group_discussion','private_group_event','follow_event','dm2_conversation'));
ALTER TABLE public.notifications ADD CONSTRAINT hoop_dm_notice_pair CHECK (
 (target_type='dm2_conversation')=(notification_type IN ('dm2_message','dm2_request'))
 AND (target_type<>'dm2_conversation' OR (
 title=CASE notification_type WHEN 'dm2_message' THEN 'New HoopChat message' ELSE 'New message request' END
 AND body='Open HoopChat to view your activity.')));
-- Explicit recipient predicate, not auth impersonation; current live source-only visibility.
CREATE FUNCTION hoop_dm_private.notice_eligible(p_message uuid,p_conversation uuid,p_recipient uuid,p_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled)
 AND EXISTS (
 SELECT FROM hoop_dm_private.messages m
 JOIN hoop_dm_private.conversations c ON c.id=m.conversation_id
 WHERE m.id=p_message AND c.id=p_conversation AND m.body ~ '[^[:space:]]'
 AND p_recipient IN(c.participant_a_id,c.participant_b_id)
 AND m.sender_id IN(c.participant_a_id,c.participant_b_id) AND p_recipient<>m.sender_id
 AND ((p_kind='dm2_message' AND c.status='accepted')
  OR (p_kind='dm2_request' AND c.status='pending' AND c.started_by=m.sender_id
      AND EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND requests_enabled)))
 AND hoop_dm_private.member_ok(p_recipient) AND hoop_dm_private.member_ok(m.sender_id)
 AND NOT hoop_dm_private.blocked(p_recipient,m.sender_id)
 AND NOT EXISTS(SELECT FROM hoop_dm_private.participant_state s WHERE s.conversation_id=c.id AND s.member_id=p_recipient
  AND (s.muted OR s.archived OR s.hidden_at IS NOT NULL OR s.declined_at IS NOT NULL))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_hidden h WHERE h.message_id=m.id AND h.member_id=p_recipient)
 AND NOT EXISTS(SELECT FROM public.user_preferences p WHERE p.user_id=p_recipient AND p.notifications_enabled IS FALSE)
 );
$f$;
REVOKE ALL ON FUNCTION hoop_dm_private.notice_eligible(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.hoop_dm_notice_visible(p_recipient uuid,p_conversation uuid,p_message uuid,p_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(p_recipient=auth.uid() AND public.confirm_active_account_session() IS TRUE
  AND hoopcheck_security.mfa_satisfied() IS TRUE
  AND hoop_dm_private.notice_eligible(p_message,p_conversation,p_recipient,p_kind),false)
$f$;
REVOKE ALL ON FUNCTION public.hoop_dm_notice_visible(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoop_dm_notice_visible(uuid,uuid,uuid,text) TO authenticated;
CREATE POLICY hoop_dm_notice_recipient ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
 USING(target_type<>'dm2_conversation' OR public.hoop_dm_notice_visible(user_id,target_id,id,notification_type))
 WITH CHECK(target_type<>'dm2_conversation' OR public.hoop_dm_notice_visible(user_id,target_id,id,notification_type));
-- Recipient can mark only read_at, never reassign any id/target/source/title/body.
CREATE FUNCTION hoop_dm_private.guard_dm2_notice_update()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF (OLD.target_type='dm2_conversation' OR NEW.target_type='dm2_conversation')
   AND (to_jsonb(OLD)-'read_at') IS DISTINCT FROM (to_jsonb(NEW)-'read_at') THEN
  RAISE EXCEPTION 'Notice is immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.guard_dm2_notice_update() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_dm2_notice_update BEFORE UPDATE ON public.notifications FOR EACH ROW
 EXECUTE FUNCTION hoop_dm_private.guard_dm2_notice_update();
CREATE FUNCTION hoop_dm_private.enqueue_dm2_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE c hoop_dm_private.conversations; recipient uuid; kind text;
BEGIN
 IF TG_RELID<>'hoop_dm_private.messages'::regclass OR TG_OP<>'INSERT'
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled)
 OR auth.uid() IS DISTINCT FROM NEW.sender_id
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR NEW.body !~ '[^[:space:]]' THEN RETURN NEW; END IF;
 -- A queued constraint event is not proof that its source still exists
 -- unchanged at commit. Re-read its full source identity, ignoring only the
 -- independent read marker. No payload/identity substitution or re-creation.
 IF NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.id=NEW.id
  AND (to_jsonb(m)-'read_at') IS NOT DISTINCT FROM (to_jsonb(NEW)-'read_at')) THEN RETURN NEW; END IF;
 SELECT * INTO c FROM hoop_dm_private.conversations WHERE id=NEW.conversation_id;
 IF NOT FOUND OR NEW.sender_id NOT IN(c.participant_a_id,c.participant_b_id) THEN RETURN NEW; END IF;
 recipient:=CASE WHEN c.participant_a_id=NEW.sender_id THEN c.participant_b_id ELSE c.participant_a_id END;
 kind:=CASE WHEN c.status='accepted' THEN 'dm2_message' WHEN c.status='pending' AND c.started_by=NEW.sender_id THEN 'dm2_request' END;
 IF kind IS NULL OR NOT hoop_dm_private.notice_eligible(NEW.id,NEW.conversation_id,recipient,kind) THEN RETURN NEW; END IF;
 INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body,created_at)
 VALUES(NEW.id,recipient,'dm2_conversation',NEW.conversation_id,kind,
 CASE kind WHEN 'dm2_message' THEN 'New HoopChat message' ELSE 'New message request' END,
 'Open HoopChat to view your activity.',NEW.created_at) ON CONFLICT (id) DO NOTHING;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.enqueue_dm2_notice() FROM PUBLIC,anon,authenticated,service_role;
-- Both signed send RPCs insert the message before atomically clearing the
-- recipient's former declined_at for a fresh starter send. Inspect the final
-- committed-in-transaction request state, not the transient pre-clear row.
-- No notice survives rollback; the same signed actor, active session, MFA and
-- complete recipient/source checks still run when the constraint is evaluated.
CREATE CONSTRAINT TRIGGER enqueue_dm2_notice AFTER INSERT ON hoop_dm_private.messages
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.enqueue_dm2_notice();
-- Existing notice owner FK and source visibility protect stale rows; exact disposal
-- must be reviewed as part of D5/V9/retention prior to activation. No raw deletion here.
-- No live enable, no push queue changes, no real provider traffic.
ROLLBACK;

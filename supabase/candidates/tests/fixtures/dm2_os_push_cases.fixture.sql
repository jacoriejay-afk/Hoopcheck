
-- Default gates remain dark and device registration is represented by synthetic rows only.
SELECT public.fixture_assert((SELECT NOT enabled FROM hoopcheck_push_private.dm2_config WHERE singleton),'DM2 gate defaults off');
SELECT public.fixture_assert((SELECT NOT enabled FROM hoop_dm_private.notice_config WHERE singleton),'source gate defaults off');
SELECT public.fixture_assert(NOT has_table_privilege('authenticated','hoopcheck_push_private.dm2_config','SELECT'),'no client config read');
SELECT public.fixture_assert(NOT has_function_privilege('authenticated','hoopcheck_push_private.queue_dm2_notice()','EXECUTE'),'no client enqueue grant');
UPDATE hoopcheck_push_private.config SET enabled=true;
INSERT INTO hoopcheck_push_private.preferences VALUES(public.fixture_id(1),true),(public.fixture_id(2),true),(public.fixture_id(3),true);
INSERT INTO hoopcheck_push_private.devices(id,owner_id,session_id,installation_id,platform,token,revision)
VALUES(public.fixture_id(201),public.fixture_id(1),public.fixture_id(101),public.fixture_id(301),'ios','ExpoPushToken[synthetic_sender_123456789]',public.fixture_id(401)),
(public.fixture_id(202),public.fixture_id(2),public.fixture_id(102),public.fixture_id(302),'ios','ExpoPushToken[synthetic_recipient_123456789]',public.fixture_id(402)),
(public.fixture_id(203),public.fixture_id(3),public.fixture_id(103),public.fixture_id(303),'ios','ExpoPushToken[synthetic_foreign_123456789]',public.fixture_id(403));
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
CREATE FUNCTION public.fixture_send(n integer, thread integer DEFAULT 4, sender integer DEFAULT 1, text_body text DEFAULT 'synthetic message', age interval DEFAULT interval '0 seconds', seen boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM set_config('app.test.uid',public.fixture_id(sender)::text,true);
 INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at,read_at)
 VALUES(public.fixture_id(n),public.fixture_id(thread),public.fixture_id(sender),text_body,now()-age,CASE WHEN seen THEN now() ELSE NULL END) ON CONFLICT DO NOTHING;
END $f$;
CREATE FUNCTION public.fixture_any_delivery(n integer) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT FROM hoopcheck_push_private.deliveries WHERE notice_id=public.fixture_id(n)) $$;
CREATE FUNCTION public.fixture_eligible(n integer,dev integer DEFAULT 202,rev integer DEFAULT 402) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT hoopcheck_push_private.eligible(public.fixture_id(n),public.fixture_id(dev),public.fixture_id(rev)) $$;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT public.fixture_send(10);
SELECT public.fixture_assert(NOT EXISTS(SELECT FROM public.notifications WHERE id=public.fixture_id(10)),'source gate off creates no notice');
UPDATE hoop_dm_private.notice_config SET enabled=true;
SELECT public.fixture_send(11);
SELECT public.fixture_assert(EXISTS(SELECT FROM public.notifications WHERE id=public.fixture_id(11)) AND NOT public.fixture_any_delivery(11),'in-app notice while OS gate off');
UPDATE hoopcheck_push_private.dm2_config SET enabled=true;
SELECT public.fixture_assert(NOT public.fixture_any_delivery(11),'old notice not replayed on activation');
SELECT public.fixture_send(12); SELECT public.fixture_send(12);
SELECT public.fixture_assert((SELECT count(*)=1 AND bool_and(device_id=public.fixture_id(202)) FROM hoopcheck_push_private.deliveries WHERE notice_id=public.fixture_id(12)),'one exact recipient only');
SELECT public.fixture_assert(public.fixture_eligible(12) AND NOT public.fixture_eligible(12,201,401) AND NOT public.fixture_eligible(12,203,403) AND NOT public.fixture_eligible(12,202,403),'device, owner and revision bound');
SELECT public.fixture_send(13,5);
SELECT public.fixture_assert((SELECT count(*)=1 AND bool_and(device_id=public.fixture_id(203)) FROM hoopcheck_push_private.deliveries WHERE notice_id=public.fixture_id(13)),'pending starter notifies exact other party');
SELECT public.fixture_send(14,5,3); SELECT public.fixture_send(16,4,1,'');
SELECT public.fixture_assert(NOT public.fixture_any_delivery(14) AND NOT public.fixture_any_delivery(16),'nonstarter and blank content held');
-- Real signed DM2 cannot create a foreign sender row. Deliberately bypass
-- that boundary only inside this savepoint; test the source and fail-closed
-- retirement guards, then discard the corrupt synthetic row.
SAVEPOINT foreign_sender_fixture;
SELECT public.fixture_send(15,4,3);
SELECT public.fixture_assert(NOT public.fixture_any_delivery(15),'foreign sender held');
DO $bad_source$ BEGIN
 BEGIN
  DELETE FROM hoop_dm_private.conversations WHERE id=public.fixture_id(4);
  RAISE EXCEPTION 'retirement accepted a corrupt foreign source';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
 END;
END $bad_source$;
ROLLBACK TO SAVEPOINT foreign_sender_fixture; RELEASE SAVEPOINT foreign_sender_fixture;
SELECT public.fixture_send(17,4,1,'old',interval '11 minutes'); SELECT public.fixture_send(18,4,1,'read',interval '0 seconds',true);
SELECT public.fixture_assert(NOT public.fixture_any_delivery(17) AND NOT public.fixture_any_delivery(18),'stale and read source held');
UPDATE hoop_dm_private.messages SET read_at=now() WHERE id=public.fixture_id(12);
SELECT public.fixture_assert(NOT public.fixture_eligible(12),'source read revokes queued eligibility');
UPDATE hoop_dm_private.messages SET read_at=NULL WHERE id=public.fixture_id(12);
UPDATE public.notifications SET read_at=now() WHERE id=public.fixture_id(12);
SELECT public.fixture_assert(NOT public.fixture_eligible(12),'notice read revokes queued eligibility');
UPDATE public.notifications SET read_at=NULL WHERE id=public.fixture_id(12);
INSERT INTO hoop_dm_private.participant_state VALUES(public.fixture_id(4),public.fixture_id(2),true,false,NULL,NULL);
SELECT public.fixture_send(19); SELECT public.fixture_assert(NOT public.fixture_any_delivery(19) AND NOT public.fixture_eligible(12),'muted');
UPDATE hoop_dm_private.participant_state SET muted=false,archived=true;
SELECT public.fixture_send(20); SELECT public.fixture_assert(NOT public.fixture_any_delivery(20) AND NOT public.fixture_eligible(12),'archived');
UPDATE hoop_dm_private.participant_state SET archived=false,hidden_at=now();
SELECT public.fixture_send(21); SELECT public.fixture_assert(NOT public.fixture_any_delivery(21) AND NOT public.fixture_eligible(12),'hidden');
UPDATE hoop_dm_private.participant_state SET hidden_at=NULL,declined_at=now();
SELECT public.fixture_send(22); SELECT public.fixture_assert(NOT public.fixture_any_delivery(22) AND NOT public.fixture_eligible(12),'declined');
DELETE FROM hoop_dm_private.participant_state;
INSERT INTO public.user_blocks VALUES(public.fixture_id(2),public.fixture_id(1));
SELECT public.fixture_send(23); SELECT public.fixture_assert(NOT public.fixture_any_delivery(23) AND NOT public.fixture_eligible(12),'blocked');
DELETE FROM public.user_blocks;
INSERT INTO hoop_dm_private.message_hidden VALUES(public.fixture_id(12),public.fixture_id(2));
SELECT public.fixture_assert(NOT public.fixture_eligible(12),'per-recipient message hidden'); DELETE FROM hoop_dm_private.message_hidden;
INSERT INTO public.user_preferences VALUES(public.fixture_id(2),false);
SELECT public.fixture_send(24); SELECT public.fixture_assert(NOT public.fixture_any_delivery(24) AND NOT public.fixture_eligible(12),'master notification opt-out'); DELETE FROM public.user_preferences;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(1));
SELECT public.fixture_send(25); SELECT public.fixture_assert(NOT public.fixture_any_delivery(25) AND NOT public.fixture_eligible(12),'frozen sender');
DELETE FROM hoopcheck_deletion_private.frozen_accounts;
UPDATE hoopcheck_push_private.preferences SET chat_enabled=false WHERE owner_id=public.fixture_id(2);
SELECT public.fixture_send(26); SELECT public.fixture_assert(NOT public.fixture_any_delivery(26) AND NOT public.fixture_eligible(12),'chat consent off');
UPDATE hoopcheck_push_private.preferences SET chat_enabled=true WHERE owner_id=public.fixture_id(2);
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id=public.fixture_id(102);
SELECT public.fixture_send(27); SELECT public.fixture_assert(NOT public.fixture_any_delivery(27) AND NOT public.fixture_eligible(12),'expired session');
UPDATE auth.sessions SET not_after=NULL WHERE id=public.fixture_id(102);
-- Deferred insert then rollback must not make a notice or delivery.
SET CONSTRAINTS ALL DEFERRED;
SAVEPOINT dm2_rollback;
SELECT public.fixture_send(28);
SELECT public.fixture_assert(NOT EXISTS(SELECT FROM public.notifications WHERE id=public.fixture_id(28)),'no pre-commit notice');
ROLLBACK TO SAVEPOINT dm2_rollback; RELEASE SAVEPOINT dm2_rollback;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT public.fixture_assert(NOT public.fixture_any_delivery(28) AND NOT EXISTS(SELECT FROM public.notifications WHERE id=public.fixture_id(28)),'rolled-back source stays dark');
-- Existing legacy and group paths still work in their own gates.
INSERT INTO public.player_contact_requests VALUES(public.fixture_id(90),public.fixture_id(1),public.fixture_id(2),'accepted');
INSERT INTO public.player_contact_messages VALUES(public.fixture_id(91),public.fixture_id(90),public.fixture_id(1),'synthetic');
INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body,created_at) VALUES(public.fixture_id(91),public.fixture_id(2),'conversation',public.fixture_id(90),'chat_message','generic','generic',now());
SELECT public.fixture_assert(public.fixture_any_delivery(91) AND public.fixture_eligible(91),'legacy remains live');
INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body,created_at) VALUES(public.fixture_id(92),public.fixture_id(2),'private_group_event',public.fixture_id(92),'private_group_message','generic','generic',now());
SELECT public.fixture_assert(NOT public.fixture_any_delivery(92),'private-group gate still off');
UPDATE hoopcheck_push_private.group_config SET enabled=true;
INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body,created_at) VALUES(public.fixture_id(93),public.fixture_id(2),'private_group_event',public.fixture_id(93),'private_group_message','generic','generic',now());
SELECT public.fixture_assert(public.fixture_any_delivery(93) AND public.fixture_eligible(93),'group path independently gated');
UPDATE hoopcheck_push_private.group_config SET enabled=false;
-- Lease, resolve recheck, durable ticket and exact source retirement. Mark
-- unrelated fixture deliveries cancelled so each worker claim is deterministic.
UPDATE hoopcheck_push_private.deliveries SET state='cancelled' WHERE notice_id<>public.fixture_id(12);
DO $lease$ DECLARE q jsonb; f uuid; BEGIN
 q:=public.claim_private_chat_push(); f:=(q->>'fence')::uuid;
 PERFORM public.fixture_assert(q->>'notice_id'=public.fixture_id(12)::text,'DM2 worker claim exact');
 PERFORM public.fixture_assert(public.resolve_private_chat_push(public.fixture_id(12),public.fixture_id(202),f)->>'platform'='ios','resolve registered iOS');
 INSERT INTO public.user_blocks VALUES(public.fixture_id(2),public.fixture_id(1));
 PERFORM public.fixture_assert(public.resolve_private_chat_push(public.fixture_id(12),public.fixture_id(202),f) IS NULL,'resolve rechecks block');
 DELETE FROM public.user_blocks;
 PERFORM public.fixture_assert(public.finish_private_chat_push_ticket(public.fixture_id(12),public.fixture_id(202),f,public.fixture_id(501)),'durable provider ticket');
END $lease$;
DELETE FROM hoop_dm_private.messages WHERE id=public.fixture_id(12);
SELECT public.fixture_assert(NOT EXISTS(SELECT FROM public.notifications WHERE id=public.fixture_id(12)) AND NOT public.fixture_any_delivery(12) AND NOT EXISTS(SELECT FROM hoopcheck_push_private.provider_tickets WHERE ticket_id=public.fixture_id(501)),'source deletion cascades notice delivery ticket');
SELECT public.fixture_assert(public.fixture_any_delivery(91) AND public.fixture_any_delivery(93),'retirement preserves unrelated legacy/group rows');
SELECT public.fixture_send(29);
DO $fence$ DECLARE q jsonb; f uuid; BEGIN
 q:=public.claim_private_chat_push(); f:=(q->>'fence')::uuid;
 PERFORM public.fixture_assert(q->>'notice_id'=public.fixture_id(29)::text,'second DM lease');
 DELETE FROM hoop_dm_private.messages WHERE id=public.fixture_id(29);
 PERFORM public.fixture_assert(public.resolve_private_chat_push(public.fixture_id(29),public.fixture_id(202),f) IS NULL AND NOT public.finish_private_chat_push(public.fixture_id(29),public.fixture_id(202),f,'sent'),'retired leased source refuses resolve and finish');
END $fence$;
SELECT public.fixture_send(30); SELECT public.fixture_send(31,5);
DELETE FROM public.profiles WHERE id=public.fixture_id(1);
SELECT public.fixture_assert(NOT public.fixture_any_delivery(30) AND NOT public.fixture_any_delivery(31) AND NOT EXISTS(SELECT FROM public.notifications WHERE target_type='dm2_conversation'),'account-side FK retirement cascades DM2 notices/deliveries');
SELECT public.fixture_assert(public.fixture_any_delivery(91) AND public.fixture_any_delivery(93),'unrelated legacy/group preserved by DM2-only fixture');
SELECT 'PASS composed DM2 notice/queue/resolve/retirement; synthetic only';

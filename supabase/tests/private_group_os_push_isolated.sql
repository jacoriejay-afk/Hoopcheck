\set ON_ERROR_STOP on
-- Standalone synthetic worker-bridge fixture. The visibility helper below
-- intentionally has no provider/network credentials; test the actual event
-- package and profile/session rules separately, then as a combined restore.
\ir private_chat_push_isolated.sql
UPDATE hoopcheck_push_private.config SET enabled=false;
CREATE SCHEMA hoopcheck_private_group;
CREATE TABLE hoopcheck_private_group.fixture_visibility(owner_id uuid,event_id uuid,allowed boolean,unread boolean,PRIMARY KEY(owner_id,event_id));
CREATE FUNCTION hoopcheck_private_group.notification_visible(p_recipient uuid,p_event_id uuid,p_unread boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM hoopcheck_private_group.fixture_visibility
 WHERE owner_id=p_recipient AND event_id=p_event_id AND allowed AND (NOT p_unread OR unread));
$$;
\ir ../candidates/private_group_os_push_review_only.sql
SET request.jwt.claims='{"role":"service_role"}';
DO $fixture$ DECLARE
 owner uuid:='11111111-1111-4111-8111-111111111111';
 notice uuid:='88888888-8888-4888-8888-888888888888';
 next_notice uuid:='99999999-9999-4999-8999-999999999999';
 ticket uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 delivery jsonb;device uuid;fence uuid;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_push_private.devices WHERE owner_id=owner) THEN
 INSERT INTO auth.sessions VALUES('a1111111-1111-4111-8111-111111111111',owner,NULL) ON CONFLICT DO NOTHING;
 INSERT INTO hoopcheck_push_private.preferences VALUES(owner,true) ON CONFLICT(owner_id) DO UPDATE SET chat_enabled=true;
 INSERT INTO hoopcheck_push_private.devices(owner_id,session_id,installation_id,platform,token)
 VALUES(owner,'a1111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444','ios','ExpoPushToken[fixture_group_ios_123456]');
 END IF;
 UPDATE hoopcheck_push_private.config SET enabled=true;
 INSERT INTO hoopcheck_private_group.fixture_visibility VALUES(owner,notice,true,true);
 INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
 VALUES(notice,owner,'private_group_event',notice,'private_group_message','HoopCheck','You have a new update.');
 IF EXISTS(SELECT FROM hoopcheck_push_private.deliveries WHERE notice_id=notice) THEN RAISE EXCEPTION 'Group default off bypass'; END IF;
 UPDATE hoopcheck_push_private.group_config SET enabled=true;
 INSERT INTO hoopcheck_private_group.fixture_visibility VALUES(owner,next_notice,true,true);
 INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
 VALUES(next_notice,owner,'private_group_event',next_notice,'private_group_message','HoopCheck','You have a new update.');
 IF (SELECT count(*) FROM hoopcheck_push_private.deliveries WHERE notice_id=next_notice)<>1 THEN RAISE EXCEPTION 'Missing or duplicate group device delivery';END IF;
 delivery:=public.claim_private_chat_push();
 IF (delivery->>'notice_id')::uuid IS DISTINCT FROM next_notice THEN RAISE EXCEPTION 'No group lease'; END IF;
 device:=(delivery->>'device_id')::uuid;fence:=(delivery->>'fence')::uuid;
 IF public.resolve_private_chat_push(next_notice,device,fence)->>'platform' IS DISTINCT FROM 'ios' THEN RAISE EXCEPTION 'Verified device missing'; END IF;
 IF public.resolve_private_chat_push(next_notice,device,gen_random_uuid()) IS NOT NULL THEN RAISE EXCEPTION 'Stale fence accepted'; END IF;
 UPDATE hoopcheck_private_group.fixture_visibility SET allowed=false WHERE event_id=next_notice;
 IF public.resolve_private_chat_push(next_notice,device,fence) IS NOT NULL THEN RAISE EXCEPTION 'Lost authorization still resolves'; END IF;
 UPDATE hoopcheck_private_group.fixture_visibility SET allowed=true,unread=false WHERE event_id=next_notice;
 IF public.resolve_private_chat_push(next_notice,device,fence) IS NOT NULL THEN RAISE EXCEPTION 'Read event still resolves'; END IF;
 UPDATE hoopcheck_private_group.fixture_visibility SET unread=true WHERE event_id=next_notice;
 INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(owner);
 IF public.resolve_private_chat_push(next_notice,device,fence) IS NOT NULL THEN RAISE EXCEPTION 'Frozen receiver still resolves'; END IF;
 DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=owner;
 UPDATE hoopcheck_push_private.group_config SET enabled=false;
 IF public.resolve_private_chat_push(next_notice,device,fence) IS NOT NULL THEN RAISE EXCEPTION 'Kill switch still resolves'; END IF;
 UPDATE hoopcheck_push_private.group_config SET enabled=true;
 IF NOT public.finish_private_chat_push_ticket(next_notice,device,fence,ticket) THEN RAISE EXCEPTION 'Group ticket not committed'; END IF;
 IF public.finish_private_chat_push_ticket(next_notice,device,fence,ticket) THEN RAISE EXCEPTION 'Group ticket committed twice'; END IF;
 IF (SELECT count(*) FROM hoopcheck_push_private.provider_tickets WHERE notice_id=next_notice AND ticket_id=ticket)<>1 THEN RAISE EXCEPTION 'Ticket not attached'; END IF;
END $fixture$;

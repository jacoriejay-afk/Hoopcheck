\set ON_ERROR_STOP on
DO $$ BEGIN
 IF to_regnamespace('hoopcheck_deletion_private') IS NOT NULL OR to_regnamespace('hoopcheck_private_group') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable fixture required'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoopcheck_private_group;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims',true)::jsonb $$;
CREATE FUNCTION public.fi(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.support_tickets(id uuid PRIMARY KEY,requester_id uuid,subject text,description text);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,fence uuid,next_step int);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence)
$$;
CREATE FUNCTION hoopcheck_private_group.lock_group(p_group uuid) RETURNS void LANGUAGE sql AS $$
 SELECT pg_advisory_xact_lock(hashtextextended(p_group::text,2001))
$$;
CREATE FUNCTION hoopcheck_private_group.eligible(p_user uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT p_user=public.fi(8) $$;
CREATE TABLE hoopcheck_private_group.groups(id uuid PRIMARY KEY,name text,creator_id uuid);
CREATE TABLE hoopcheck_private_group.members(group_id uuid REFERENCES hoopcheck_private_group.groups(id),user_id uuid,role text,PRIMARY KEY(group_id,user_id));
CREATE UNIQUE INDEX private_group_one_owner ON hoopcheck_private_group.members(group_id) WHERE role='owner';
CREATE TABLE hoopcheck_private_group.invites(group_id uuid,user_id uuid,inviter_id uuid);
CREATE TABLE hoopcheck_private_group.messages(group_id uuid,id uuid,sender_id uuid,body text,reply_to_id uuid,PRIMARY KEY(group_id,id),
 FOREIGN KEY(group_id,reply_to_id) REFERENCES hoopcheck_private_group.messages(group_id,id) ON DELETE SET NULL(reply_to_id));
CREATE TABLE hoopcheck_private_group.reactions(group_id uuid,message_id uuid,actor_id uuid,
 FOREIGN KEY(group_id,message_id) REFERENCES hoopcheck_private_group.messages(group_id,id) ON DELETE CASCADE,
 FOREIGN KEY(group_id,actor_id) REFERENCES hoopcheck_private_group.members(group_id,user_id) ON DELETE CASCADE);
CREATE TABLE hoopcheck_private_group.typing(group_id uuid,actor_id uuid,
 FOREIGN KEY(group_id,actor_id) REFERENCES hoopcheck_private_group.members(group_id,user_id) ON DELETE CASCADE);
CREATE TABLE hoopcheck_private_group.quota(user_id uuid);
CREATE TABLE hoopcheck_private_group.media(group_id uuid,message_id uuid,owner_id uuid,
 FOREIGN KEY(group_id,message_id) REFERENCES hoopcheck_private_group.messages(group_id,id) ON DELETE CASCADE);
CREATE TABLE hoopcheck_private_group.notification_events(group_id uuid,message_id uuid,recipient_id uuid,
 FOREIGN KEY(group_id,message_id) REFERENCES hoopcheck_private_group.messages(group_id,id) ON DELETE CASCADE,
 FOREIGN KEY(group_id,recipient_id) REFERENCES hoopcheck_private_group.members(group_id,user_id) ON DELETE CASCADE);
\ir ../candidates/appstore_deletion_shared_groups_review_only.sql
INSERT INTO public.account_deletion_requests VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fi(1),'fixture-v1',public.fi(3),8);
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.shared_group_scope_approvals VALUES(public.fi(1),'fixture-v1',true,true,true);
INSERT INTO hoopcheck_private_group.groups VALUES(public.fi(5),'Peer history must survive',public.fi(2));
INSERT INTO hoopcheck_private_group.members VALUES(public.fi(5),public.fi(2),'owner'),(public.fi(5),public.fi(8),'admin'),(public.fi(5),public.fi(9),'member');
INSERT INTO hoopcheck_private_group.messages VALUES
 (public.fi(5),public.fi(10),public.fi(2),'Owner text',NULL),
 (public.fi(5),public.fi(11),public.fi(8),'Peer text remains',public.fi(10));
INSERT INTO hoopcheck_private_group.reactions VALUES(public.fi(5),public.fi(11),public.fi(2));
INSERT INTO hoopcheck_private_group.typing VALUES(public.fi(5),public.fi(2));
INSERT INTO hoopcheck_private_group.quota VALUES(public.fi(2)),(public.fi(8));
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
CREATE FUNCTION public.assert_shared_held() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF public.erase_approved_deletion_shared_groups(public.fi(1),public.fi(2),public.fi(3),'fixture-v1') THEN
  RAISE EXCEPTION 'Shared gate did not hold';
 END IF;
END $$;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.erase_approved_deletion_shared_groups(uuid,uuid,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected public access'; END IF;
 PERFORM public.assert_shared_held();
END $$;
INSERT INTO hoopcheck_deletion_private.shared_group_elections(request_id,group_id,action,successor_id)
 VALUES(public.fi(1),public.fi(5),'erase_own_detach_preserve_others',public.fi(9));
SELECT public.assert_shared_held();
UPDATE hoopcheck_deletion_private.shared_group_elections SET successor_id=public.fi(8);
INSERT INTO hoopcheck_private_group.media VALUES(public.fi(5),public.fi(10),public.fi(2));
SELECT public.assert_shared_held();
DELETE FROM hoopcheck_private_group.media;
INSERT INTO hoopcheck_private_group.reactions VALUES(public.fi(5),public.fi(10),public.fi(8));
SELECT public.assert_shared_held();
DELETE FROM hoopcheck_private_group.reactions WHERE actor_id=public.fi(8);
INSERT INTO hoopcheck_private_group.notification_events VALUES(public.fi(5),public.fi(10),public.fi(8));
SELECT public.assert_shared_held();
DELETE FROM hoopcheck_private_group.notification_events;
INSERT INTO hoopcheck_private_group.invites VALUES(public.fi(5),public.fi(2),public.fi(8));
SELECT public.assert_shared_held();
DELETE FROM hoopcheck_private_group.invites;
INSERT INTO public.support_tickets VALUES(public.fi(12),public.fi(8),'Report a private HoopChat group message',
 'Private group: '||public.fi(5)::text||E'\nMessage: '||public.fi(10)::text||E'\nReason: retained safety case');
SELECT public.assert_shared_held();
DELETE FROM public.support_tickets;
CREATE TABLE public.unknown_shared_fk(group_id uuid,id uuid,FOREIGN KEY(group_id,id) REFERENCES hoopcheck_private_group.messages(group_id,id) ON DELETE CASCADE);
DO $$ BEGIN
 BEGIN PERFORM public.assert_shared_held();
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Shared group dependency review changed' THEN RAISE; END IF; END;
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.messages WHERE sender_id=public.fi(2)) THEN RAISE EXCEPTION 'Held scope changed data'; END IF;
END $$;
DROP TABLE public.unknown_shared_fk;
SET ROLE service_role;
DO $$ BEGIN
 IF public.erase_approved_deletion_shared_groups(public.fi(1),public.fi(8),public.fi(3),'fixture-v1')
 OR public.erase_approved_deletion_shared_groups(public.fi(1),public.fi(2),public.fi(4),'fixture-v1')
 OR public.erase_approved_deletion_shared_groups(public.fi(1),public.fi(2),public.fi(3),'wrong-policy')
 THEN RAISE EXCEPTION 'Wrong owner, fence or policy accepted'; END IF;
 IF NOT public.erase_approved_deletion_shared_groups(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 OR NOT public.erase_approved_deletion_shared_groups(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Approved erasure or receipt reuse failed'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE id=public.fi(5) AND name='Peer history must survive' AND creator_id IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.members WHERE group_id=public.fi(5) AND user_id=public.fi(8) AND role='owner')
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.members WHERE group_id=public.fi(5) AND user_id=public.fi(9) AND role='member')
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.messages WHERE id=public.fi(11) AND sender_id=public.fi(8) AND body='Peer text remains' AND reply_to_id IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_private_group.messages WHERE sender_id=public.fi(2))
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.quota WHERE user_id=public.fi(8))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.shared_group_elections WHERE request_id=public.fi(1))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.shared_group_receipts WHERE request_id=public.fi(1) AND groups_processed=1)
 THEN RAISE EXCEPTION 'Wrong ownership, shared history or aggregate receipt'; END IF;
END $$;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=9;
SET ROLE service_role;
DO $$ BEGIN
 IF NOT public.verify_approved_deletion_shared_groups_before_auth(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 OR public.verify_approved_deletion_shared_groups_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Wrong pre-Auth phase receipt'; END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10;
SET ROLE service_role;
DO $$ BEGIN
 IF NOT public.verify_approved_deletion_shared_groups_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Final absence check failed'; END IF;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_private_group.quota VALUES(public.fi(2));
SET ROLE service_role;
DO $$ BEGIN
 IF public.verify_approved_deletion_shared_groups_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Late private-group record was missed'; END IF;
END $$;
RESET ROLE;

\set ON_ERROR_STOP on
DO $$ BEGIN
 IF to_regnamespace('hoopcheck_deletion_private') IS NOT NULL OR to_regclass('public.native2_travel_preferences') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable fixture required'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims',true)::jsonb $$;
CREATE FUNCTION public.fi(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,fence uuid,next_step int);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence)
$$;
CREATE TABLE public.native2_travel_preferences(user_id uuid PRIMARY KEY);
CREATE TABLE public.fan_live_chat_presence(user_id uuid PRIMARY KEY);
CREATE TABLE public.fan_live_chat_user_controls(user_id uuid NOT NULL,target_user_id uuid,PRIMARY KEY(user_id,target_user_id));
ALTER TABLE public.native2_travel_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fan_live_chat_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fan_live_chat_user_controls ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.feed_posts(author_id uuid);
CREATE TABLE public.fan_feed_posts(author_id uuid);
CREATE TABLE public.hoop_group_posts(author_id uuid);
CREATE TABLE public.player_contact_requests(requester_id uuid,player_id uuid);
CREATE TABLE public.player_contact_messages(sender_id uuid);
CREATE TABLE public.support_tickets(requester_id uuid);
CREATE TABLE public.identity_verification_sessions(user_id uuid);
CREATE TABLE public.native2_highlight_assets(owner_id uuid);
CREATE TABLE public.native2_verification_video_assets(owner_id uuid);
CREATE TABLE public.user_blocks(blocked_id uuid,blocker_id uuid);
\ir ../candidates/appstore_deletion_owner_residuals_review_only.sql
INSERT INTO public.account_deletion_requests VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fi(1),'fixture-v1',public.fi(3),8);
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.owner_residual_approvals VALUES(public.fi(1),'fixture-v1',true,true,false,true);
INSERT INTO public.native2_travel_preferences VALUES(public.fi(2)),(public.fi(4));
INSERT INTO public.fan_live_chat_presence VALUES(public.fi(2)),(public.fi(4));
INSERT INTO public.fan_live_chat_user_controls VALUES(public.fi(2),public.fi(4)),(public.fi(4),public.fi(2));
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.erase_approved_deletion_owner_residuals(uuid,uuid,uuid,text)','EXECUTE')
 OR has_function_privilege('anon','public.verify_approved_deletion_owner_residuals_absent(uuid,uuid,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Public access granted'; END IF;
 IF public.erase_approved_deletion_owner_residuals(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Unverified related-writer fence ignored'; END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.owner_residual_approvals SET related_writes_frozen=true;
-- Incoming cascade would delete a record from outside the approved set.
CREATE TABLE public.unreviewed_presence_child(user_id uuid REFERENCES public.fan_live_chat_presence(user_id) ON DELETE CASCADE);
SET ROLE service_role;
DO $$ BEGIN
 BEGIN
  PERFORM public.erase_approved_deletion_owner_residuals(public.fi(1),public.fi(2),public.fi(3),'fixture-v1');
  RAISE EXCEPTION 'Dependency drift was accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Reviewed owner-only dependency drift' THEN RAISE; END IF;
 END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM public.native2_travel_preferences WHERE user_id=public.fi(2))
 THEN RAISE EXCEPTION 'Partial erasure before validation of all targets'; END IF;
END $$;
DROP TABLE public.unreviewed_presence_child;
SET ROLE service_role;
DO $$ BEGIN
 IF public.erase_approved_deletion_owner_residuals(public.fi(1),public.fi(4),public.fi(3),'fixture-v1')
 OR public.erase_approved_deletion_owner_residuals(public.fi(1),public.fi(2),public.fi(5),'fixture-v1')
 OR public.erase_approved_deletion_owner_residuals(public.fi(1),public.fi(2),public.fi(3),'wrong-policy')
 THEN RAISE EXCEPTION 'Stale fence, foreign owner or wrong policy accepted'; END IF;
 IF NOT public.erase_approved_deletion_owner_residuals(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 OR NOT public.erase_approved_deletion_owner_residuals(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Expected owner erasure and idempotent readback'; END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=9;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM public.native2_travel_preferences WHERE user_id=public.fi(4))
 OR NOT EXISTS(SELECT FROM public.fan_live_chat_presence WHERE user_id=public.fi(4))
 OR NOT EXISTS(SELECT FROM public.fan_live_chat_user_controls WHERE user_id=public.fi(4) AND target_user_id=public.fi(2))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.owner_residual_receipts WHERE request_id=public.fi(1)
 AND travel_preferences=1 AND live_presence=1 AND own_live_chat_controls=1)
 THEN RAISE EXCEPTION 'Wrong owner was altered or receipt was not exact'; END IF;
 IF public.verify_approved_deletion_owner_residuals_before_auth(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Foreign safety relationship was not held'; END IF;
END $$;
-- Synthetic operator-reviewed resolution, not behavior of the adapter.
DELETE FROM public.fan_live_chat_user_controls WHERE target_user_id=public.fi(2);
INSERT INTO public.player_contact_requests VALUES(public.fi(4),public.fi(2));
DO $$ BEGIN
 IF public.verify_approved_deletion_owner_residuals_before_auth(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Unresolved conversation was not held'; END IF;
END $$;
DELETE FROM public.player_contact_requests;
DO $$ BEGIN
 IF NOT public.verify_approved_deletion_owner_residuals_before_auth(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Pre-Auth proof unexpectedly failed'; END IF;
END $$;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10;
INSERT INTO public.identity_verification_sessions VALUES(public.fi(2));
DO $$ BEGIN
 IF public.verify_approved_deletion_owner_residuals_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Unresolved provider reference was missed by final readback'; END IF;
END $$;
DELETE FROM public.identity_verification_sessions;
DO $$ BEGIN
 IF NOT public.verify_approved_deletion_owner_residuals_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Final absence unexpectedly failed'; END IF;
END $$;
CREATE SCHEMA hoopcheck_private_group;
CREATE TABLE hoopcheck_private_group.groups(creator_id uuid);
CREATE TABLE hoopcheck_private_group.members(user_id uuid);
CREATE TABLE hoopcheck_private_group.invites(user_id uuid,inviter_id uuid);
CREATE TABLE hoopcheck_private_group.messages(sender_id uuid);
CREATE TABLE hoopcheck_private_group.media(owner_id uuid);
INSERT INTO hoopcheck_private_group.media VALUES(public.fi(2));
SET ROLE service_role;
DO $$ BEGIN
 IF public.verify_approved_deletion_owner_residuals_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-v1')
 THEN RAISE EXCEPTION 'Installed private-group media was not reconciled'; END IF;
END $$;
RESET ROLE;

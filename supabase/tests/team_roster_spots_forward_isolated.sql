\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_roster_spots_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Expected disposable roster test database'; END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_security;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('test.claims',true),'')::jsonb,'{}'::jsonb) $$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('test.active',true)='true' $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('test.mfa',true)='true' $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,is_adult boolean,moderation_status text);
CREATE TABLE public.teams(id uuid PRIMARY KEY,active boolean);
CREATE TABLE public.profile_claim_requests(requester_id uuid,entity_type text,entity_id uuid,status text);
GRANT USAGE ON SCHEMA auth,hoopcheck_security TO authenticated;
GRANT SELECT ON public.profiles,public.teams,public.profile_claim_requests TO authenticated;
-- Model the already deployed narrow caller-bound block proof, including the
-- own-only raw block policy. The reverse direction must not need a new grant.
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid,PRIMARY KEY(blocker_id,blocked_id));
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.user_blocks TO authenticated;
CREATE POLICY fixture_own_blocks ON public.user_blocks FOR SELECT TO authenticated USING (blocker_id=auth.uid());
CREATE SCHEMA private;
REVOKE ALL ON SCHEMA private FROM PUBLIC,anon;
GRANT USAGE ON SCHEMA private TO authenticated;
CREATE FUNCTION private.hoopfeed_share_sender_unblocked(p_sender_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $share_guard$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND p_sender_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = p_sender_id)
         OR (b.blocker_id = p_sender_id AND b.blocked_id = (SELECT auth.uid()))
    );
$share_guard$;
REVOKE ALL ON FUNCTION private.hoopfeed_share_sender_unblocked(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.hoopfeed_share_sender_unblocked(uuid) TO authenticated;
-- Synthetic canonical auth and claims stubs, not hosted acceptance.
\ir ../candidates/team_roster_spots_forward_review_only.sql
-- Build matching notification and opt-in prerequisites in the same disposable
-- transaction. This is a synthetic contract test, not production acceptance.
CREATE TABLE public.user_watchlists(user_id uuid,target_type text,target_id uuid,follow boolean,alert_roster_spots boolean,muted boolean,UNIQUE(user_id,target_type,target_id));
CREATE TABLE public.user_preferences(user_id uuid PRIMARY KEY,notifications_enabled boolean);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE TABLE public.notifications(user_id uuid,target_type text,target_id uuid,notification_type text,title text,body text,
 CONSTRAINT notifications_notification_type_check CHECK (((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text])) OR (notification_type = 'chat_message'::text) OR (notification_type = 'trust_score'::text) OR (notification_type = ANY (ARRAY['group_invitation'::text, 'group_channel_message'::text])))),
 CHECK(title<>'force_fixture_failure'));
\ir ../candidates/roster_watchlist_notifications_review_only.sql
DO $$ BEGIN
 IF has_schema_privilege('authenticated','hoopcheck_roster_alert_private','USAGE')
 OR has_function_privilege('authenticated','hoopcheck_roster_alert_private.notify_opening()','EXECUTE')
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.team_roster_spots'::regclass
  AND tgname='roster_spot_watchlist_notice' AND tgenabled='D')
 THEN RAISE EXCEPTION 'Notification activation or ACL regression'; END IF;
END $$;
INSERT INTO public.profiles VALUES
 ('00000000-0000-4000-8000-000000000001','manager',true,'normal'),
 ('00000000-0000-4000-8000-000000000002','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000003','manager',true,'normal'),
 ('00000000-0000-4000-8000-000000000004','fan',true,'normal');
INSERT INTO public.teams VALUES ('00000000-0000-4000-8000-000000000011',true),('00000000-0000-4000-8000-000000000012',true);
INSERT INTO public.profile_claim_requests VALUES ('00000000-0000-4000-8000-000000000001','team','00000000-0000-4000-8000-000000000011','approved');
DO $$ BEGIN
 IF has_table_privilege('anon','public.team_roster_spots','SELECT')
 OR has_column_privilege('authenticated','public.team_roster_spots','created_by','SELECT')
 OR has_column_privilege('authenticated','public.team_roster_spots','team_id','UPDATE')
 OR has_table_privilege('authenticated','public.team_roster_spots','DELETE')
 THEN RAISE EXCEPTION 'Unexpected privilege'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE owner uuid:='00000000-0000-4000-8000-000000000001';
 other uuid:='00000000-0000-4000-8000-000000000003';
 team uuid:='00000000-0000-4000-8000-000000000011';
 other_team uuid:='00000000-0000-4000-8000-000000000012';
 spot uuid;
BEGIN
 PERFORM set_config('test.claims','{"role":"authenticated","is_anonymous":false}',true);
 PERFORM set_config('test.active','true',true);
 PERFORM set_config('test.mfa','true',true);
 PERFORM set_config('test.actor',owner::text,true);
 INSERT INTO public.team_roster_spots(team_id,created_by,title) VALUES(team,owner,'Fixture guard opening') RETURNING id INTO spot;
 IF spot IS NULL THEN RAISE EXCEPTION 'Approved publisher denied'; END IF;
 BEGIN INSERT INTO public.team_roster_spots(team_id,created_by,title) VALUES(other_team,owner,'Wrong team'); RAISE EXCEPTION 'Foreign team allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.team_roster_spots(team_id,created_by,title) VALUES(team,other,'Wrong owner'); RAISE EXCEPTION 'Foreign owner allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000002',true);
 IF (SELECT count(id) FROM public.team_roster_spots WHERE id=spot)<>1 THEN RAISE EXCEPTION 'Player read denied'; END IF;
 BEGIN INSERT INTO public.team_roster_spots(team_id,created_by,title) VALUES(team,auth.uid(),'Unauthorized player'); RAISE EXCEPTION 'Player publish allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.actor',other::text,true);
 UPDATE public.team_roster_spots SET status='closed' WHERE id=spot;
 IF FOUND THEN RAISE EXCEPTION 'Other manager closed listing'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000004',true);
 IF EXISTS(SELECT id FROM public.team_roster_spots) THEN RAISE EXCEPTION 'Fan read allowed'; END IF;
 PERFORM set_config('test.actor',owner::text,true);
 PERFORM set_config('test.mfa','false',true);
 IF EXISTS(SELECT id FROM public.team_roster_spots) THEN RAISE EXCEPTION 'MFA denial ignored'; END IF;
 PERFORM set_config('test.mfa','true',true);
 PERFORM set_config('test.active','false',true);
 IF EXISTS(SELECT id FROM public.team_roster_spots) THEN RAISE EXCEPTION 'Revocation ignored'; END IF;
 PERFORM set_config('test.active','true',true);
 UPDATE public.team_roster_spots SET status='closed' WHERE id=spot;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owner close denied'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT id FROM public.team_roster_spots) THEN RAISE EXCEPTION 'Closed listing leaked'; END IF;
END $test$;
RESET ROLE;
-- Exercise the producer only in this transaction. The real candidate stays off.
INSERT INTO public.profiles VALUES
 ('00000000-0000-4000-8000-000000000005','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000006','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000007','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000008','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000009','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000010','player',true,'normal');
INSERT INTO public.user_watchlists
 SELECT id,'team','00000000-0000-4000-8000-000000000011',true,true,id='00000000-0000-4000-8000-000000000005' FROM public.profiles;
INSERT INTO public.user_preferences SELECT id,id<>'00000000-0000-4000-8000-000000000006' FROM public.profiles;
INSERT INTO public.user_blocks VALUES
 ('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000008');
INSERT INTO public.account_deletion_requests VALUES ('00000000-0000-4000-8000-000000000009','pending');
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES ('00000000-0000-4000-8000-000000000010');
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.notifications) THEN RAISE EXCEPTION 'Disabled producer emitted notices'; END IF;
END $$;
ALTER TABLE public.team_roster_spots ENABLE TRIGGER roster_spot_watchlist_notice;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000001',true);
INSERT INTO public.team_roster_spots(team_id,created_by,title) VALUES
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','Private fixture title');
DO $$ BEGIN
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000007',true);
 IF NOT EXISTS(SELECT 1 FROM public.user_blocks WHERE blocker_id=auth.uid())
 OR EXISTS(SELECT id FROM public.team_roster_spots WHERE title='Private fixture title')
 THEN RAISE EXCEPTION 'Viewer block did not hide listing'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000008',true);
 IF EXISTS(SELECT 1 FROM public.user_blocks WHERE blocked_id=auth.uid())
 OR EXISTS(SELECT id FROM public.team_roster_spots WHERE title='Private fixture title')
 THEN RAISE EXCEPTION 'Publisher block leaked listing or raw block record'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000002',true);
 IF (SELECT count(id) FROM public.team_roster_spots WHERE title='Private fixture title')<>1
 THEN RAISE EXCEPTION 'Unblocked player lost access'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000001',true);
END $$;
UPDATE public.team_roster_spots SET status='closed' WHERE title='Private fixture title';
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.notifications)<>2
 OR EXISTS(SELECT 1 FROM public.notifications WHERE user_id NOT IN
  ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003'))
 OR EXISTS(SELECT 1 FROM public.notifications WHERE notification_type<>'roster_spot'
  OR target_type<>'team' OR target_id<>'00000000-0000-4000-8000-000000000011'
  OR title LIKE '%Private fixture%' OR body LIKE '%Private fixture%')
 THEN RAISE EXCEPTION 'Recipient scope, deduplication or privacy regression'; END IF;
 BEGIN INSERT INTO public.notifications VALUES
  ('00000000-0000-4000-8000-000000000002','coach','00000000-0000-4000-8000-000000000011','roster_spot','Invalid','Invalid');
  RAISE EXCEPTION 'Invalid notification target accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
-- A downstream write failure must roll back the listing and any fan-out.
ALTER TABLE public.notifications ADD CONSTRAINT fixture_force_delivery_failure CHECK (notification_type<>'roster_spot') NOT VALID;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN
  INSERT INTO public.team_roster_spots(team_id,created_by,title) VALUES
   ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','Failed notice fixture');
  RAISE EXCEPTION 'Notification failure failed to abort publish';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.team_roster_spots WHERE title='Failed notice fixture')
 OR (SELECT count(*) FROM public.notifications)<>2 THEN RAISE EXCEPTION 'Atomic rollback failed'; END IF;
END $$;
ROLLBACK;
DO $$ BEGIN IF to_regclass('public.team_roster_spots') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL OR to_regnamespace('hoopcheck_roster_alert_private') IS NOT NULL OR to_regnamespace('private') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed'; END IF; END $$;
\echo PASS: synthetic roster spots permissions and rollback

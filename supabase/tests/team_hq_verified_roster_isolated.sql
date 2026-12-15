\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_verified_roster_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Only disposable verified roster fixture permitted';END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.actor',true),'')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT jsonb_build_object('role',current_setting('test.role',true))$$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.active',true)='true'$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.mfa',true)='true'$$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,is_adult boolean,moderation_status text,player_verified boolean,display_name text);
CREATE TABLE public.teams(id uuid PRIMARY KEY,name text,active boolean);
CREATE TABLE public.player_team_affiliations(id uuid PRIMARY KEY,user_id uuid,team_id uuid,verified boolean,relationship text,start_date date,end_date date,evidence_url text);
CREATE TABLE public.profile_claim_requests(requester_id uuid,entity_type text,entity_id uuid,status text,team_directory text);
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
\ir ../candidates/team_hq_verified_roster_review_only.sql
CREATE FUNCTION public.fixture_id(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
INSERT INTO public.profiles VALUES
 (public.fixture_id(1),'player',true,'normal',true,'Fixture Player'),(public.fixture_id(2),'manager',true,'normal',false,'Manager'),
 (public.fixture_id(3),'manager',true,'normal',false,'Foreign manager'),(public.fixture_id(4),'admin',true,'normal',false,'Admin'),
 (public.fixture_id(5),'player',true,'normal',true,'Other player');
INSERT INTO public.teams VALUES(public.fixture_id(11),'Fixture Club',true),(public.fixture_id(12),'Other Club',true);
INSERT INTO public.player_team_affiliations VALUES(public.fixture_id(21),public.fixture_id(1),public.fixture_id(11),true,'current',NULL,NULL,'private evidence'),
 (public.fixture_id(22),public.fixture_id(5),public.fixture_id(11),true,'current',NULL,NULL,'private evidence');
INSERT INTO public.profile_claim_requests VALUES(public.fixture_id(2),'team',public.fixture_id(11),'approved','men'),(public.fixture_id(3),'team',public.fixture_id(12),'approved','men'),(public.fixture_id(3),'team',public.fixture_id(11),'approved','women');
INSERT INTO public.admin_roles VALUES(public.fixture_id(4),'admin');
DO $$ BEGIN
 IF has_table_privilege('authenticated','hoopcheck_club_roster_private.consent','SELECT')
 OR has_table_privilege('service_role','hoopcheck_club_roster_private.disputes','SELECT')
 OR has_function_privilege('anon','public.club_roster_execute(text,uuid,text)','EXECUTE')
 OR has_function_privilege('service_role','public.club_roster_execute(text,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Roster ACL regression'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor',public.fixture_id(1)::text,true),set_config('test.role','authenticated',true),set_config('test.active','true',true),set_config('test.mfa','true',true);
DO $$ BEGIN
 BEGIN PERFORM public.club_roster_execute('mine');RAISE EXCEPTION 'Disabled roster accessible';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE hoopcheck_club_roster_private.config SET enabled=true;
SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; dispute uuid; BEGIN
 r:=public.club_roster_execute('mine');
 IF jsonb_array_length(r)<>1 OR r::text LIKE '%private evidence%' OR r->0->>'shared'<>'false' THEN RAISE EXCEPTION 'Own roster privacy';END IF;
 BEGIN PERFORM public.club_roster_execute('share',public.fixture_id(22));RAISE EXCEPTION 'Foreign share allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM public.club_roster_execute('share',public.fixture_id(21));
 PERFORM set_config('test.actor',public.fixture_id(2)::text,true);
 r:=public.club_roster_execute('club',public.fixture_id(11));
 IF jsonb_array_length(r)<>1 OR r->0->>'player_name'<>'Fixture Player' OR r::text LIKE '%private evidence%' THEN RAISE EXCEPTION 'Consented roster mismatch';END IF;
 PERFORM set_config('test.actor',public.fixture_id(3)::text,true);
 BEGIN PERFORM public.club_roster_execute('club',public.fixture_id(11));RAISE EXCEPTION 'Foreign or same-ID women-only club claim access';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.actor',public.fixture_id(1)::text,true);
 r:=public.club_roster_execute('dispute',public.fixture_id(21),'Fixture incorrect affiliation');
 IF r->>'status'<>'pending' THEN RAISE EXCEPTION 'Dispute failed';END IF;
 dispute:=(r->>'id')::uuid;
 BEGIN PERFORM public.club_roster_execute('share',public.fixture_id(21));RAISE EXCEPTION 'Pending dispute reshared';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.actor',public.fixture_id(2)::text,true);
 IF public.club_roster_execute('club',public.fixture_id(11))<>'[]'::jsonb THEN RAISE EXCEPTION 'Disputed roster leaked';END IF;
 BEGIN PERFORM public.club_roster_execute('queue');RAISE EXCEPTION 'Manager saw confidential queue';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.actor',public.fixture_id(4)::text,true);
 r:=public.club_roster_execute('queue');
 IF jsonb_array_length(r)<>1 OR r->0->>'owner_id' IS DISTINCT FROM public.fixture_id(1)::text THEN RAISE EXCEPTION 'Admin queue missing';END IF;
 BEGIN PERFORM public.club_roster_execute('uphold',dispute);RAISE EXCEPTION 'False canonical correction';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF public.club_roster_execute('reject',dispute)->>'status'<>'rejected' THEN RAISE EXCEPTION 'Admin decision failed';END IF;
 PERFORM set_config('test.actor',public.fixture_id(1)::text,true);
 IF public.club_roster_execute('mine')->0->>'shared'<>'false' THEN RAISE EXCEPTION 'Decision restored consent';END IF;
 PERFORM public.club_roster_execute('share',public.fixture_id(21));
 PERFORM public.club_roster_execute('unshare',public.fixture_id(21));
 PERFORM public.club_roster_execute('share',public.fixture_id(21));
 PERFORM set_config('test.mfa','false',true);
 BEGIN PERFORM public.club_roster_execute('mine');RAISE EXCEPTION 'MFA bypass';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.mfa','true',true);
END $$;
RESET ROLE;
DO $$ BEGIN IF NOT EXISTS(SELECT FROM hoopcheck_club_roster_private.disputes WHERE status='rejected' AND reviewer_id=public.fixture_id(4)) THEN RAISE EXCEPTION 'Missing decision audit';END IF;END $$;
INSERT INTO public.user_blocks VALUES(public.fixture_id(1),public.fixture_id(2));
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor',public.fixture_id(2)::text,true);
DO $$ BEGIN IF public.club_roster_execute('club',public.fixture_id(11))<>'[]'::jsonb THEN RAISE EXCEPTION 'Bilateral block leaked roster';END IF;END $$;
RESET ROLE;
DELETE FROM public.user_blocks;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(1));
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF public.club_roster_execute('club',public.fixture_id(11))<>'[]'::jsonb THEN RAISE EXCEPTION 'Frozen owner leaked roster';END IF;END $$;
RESET ROLE;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_club_roster_private') IS NOT NULL OR to_regprocedure('public.club_roster_execute(text,uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed';END IF;END $$;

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
-- Synthetic canonical auth and claims stubs, not hosted acceptance.
\ir ../candidates/team_roster_spots_forward_review_only.sql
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
ROLLBACK;
DO $$ BEGIN IF to_regclass('public.team_roster_spots') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed'; END IF; END $$;
\echo PASS: synthetic roster spots permissions and rollback

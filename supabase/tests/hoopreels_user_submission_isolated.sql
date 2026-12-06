\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_reel_submission_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Only disposable Reel submission fixture permitted';END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.owner',true),'')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT jsonb_build_object('role',current_setting('test.role',true))$$;
CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.paid',true)='true'$$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.active',true)='true'$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.mfa',true)='true'$$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,is_adult boolean,moderation_status text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid,body text,created_at timestamptz,status text,expires_at timestamptz,shared_post_id uuid,post_kind text,video_url text);
CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,version text,updated_at timestamptz,metadata jsonb,archived_at timestamptz,is_delete_marker boolean);
INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
\ir ../candidates/hoopreels_user_submission_review_only.sql
CREATE FUNCTION public.fixture_id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
INSERT INTO public.profiles VALUES(public.fixture_id(1),'player',true,'normal'),(public.fixture_id(2),'player',true,'normal');
INSERT INTO public.feed_posts VALUES(public.fixture_id(11),public.fixture_id(1),'Fixture',now(),'approved',NULL,NULL,'post','hoopfeed-private-videos/'||public.fixture_id(1)||'/'||public.fixture_id(21)||'.mp4'),
 (public.fixture_id(12),public.fixture_id(2),'Other',now(),'approved',NULL,NULL,'post','hoopfeed-private-videos/'||public.fixture_id(2)||'/'||public.fixture_id(22)||'.mp4'),
 (public.fixture_id(13),public.fixture_id(1),'Story',now(),'approved',NULL,NULL,'story','hoopfeed-private-videos/'||public.fixture_id(1)||'/'||public.fixture_id(23)||'.mp4');
INSERT INTO storage.objects SELECT public.fixture_id(30+n),'hoopfeed-private-videos',split_part(video_url,'/',2)||'/'||split_part(video_url,'/',3),'v1',now(),'{"size":1024}',NULL,false FROM public.feed_posts CROSS JOIN LATERAL (SELECT CASE id WHEN public.fixture_id(11) THEN 1 WHEN public.fixture_id(12) THEN 2 ELSE 3 END n) q;
DO $$ BEGIN IF has_table_privilege('authenticated','hoopcheck_reel_submission_private.requests','SELECT') OR has_function_privilege('anon','public.reel_submission_execute(text,uuid,boolean)','EXECUTE') OR has_function_privilege('service_role','public.reel_submission_execute(text,uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Reel ACL regression';END IF;END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.owner',public.fixture_id(1)::text,true),set_config('test.role','authenticated',true),set_config('test.paid','true',true),set_config('test.active','true',true),set_config('test.mfa','true',true);
DO $$ BEGIN
 IF public.reel_submission_execute('list')<>'[]'::jsonb THEN RAISE EXCEPTION 'Held intake exposed eligible sources';END IF;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),true);RAISE EXCEPTION 'Hold bypassed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.config SET enabled=true;
SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb;BEGIN
 r:=public.reel_submission_execute('list');
 IF jsonb_array_length(r)<>1 OR r->0->>'post_id'<>public.fixture_id(11)::text OR r::text LIKE '%hoopfeed-private-videos%' THEN RAISE EXCEPTION 'Source projection incorrect';END IF;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(12),true);RAISE EXCEPTION 'Foreign submission allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(13),true);RAISE EXCEPTION 'Story submission allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),false);RAISE EXCEPTION 'Consent missing';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF public.reel_submission_execute('submit',public.fixture_id(11),true)->>'state'<>'pending_review' THEN RAISE EXCEPTION 'Submission failed';END IF;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),true);RAISE EXCEPTION 'Duplicate accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.paid','false',true);
 IF public.reel_submission_execute('list')->0->>'state'<>'pending_review' THEN RAISE EXCEPTION 'Expired member cannot find own request';END IF;
 IF public.reel_submission_execute('withdraw',public.fixture_id(11))->>'state'<>'withdrawn' THEN RAISE EXCEPTION 'Withdrawal failed';END IF;
 PERFORM set_config('test.paid','true',true);
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),true);RAISE EXCEPTION 'Withdrawn submission replayed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.active','false',true);
 BEGIN PERFORM public.reel_submission_execute('list');RAISE EXCEPTION 'Revoked session allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM hoopcheck_reel_submission_private.requests WHERE state='withdrawn' AND consent_version='reel-processing-v1' AND source_bytes=1024)<>1 THEN RAISE EXCEPTION 'Durable request missing';END IF;END $$;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_reel_submission_private') IS NOT NULL OR to_regprocedure('public.reel_submission_execute(text,uuid,boolean)') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed';END IF;END $$;

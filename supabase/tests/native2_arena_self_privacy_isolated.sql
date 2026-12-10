\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_arena_self_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable fixture only'; END IF;
END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT COALESCE(NULLIF(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
GRANT USAGE ON SCHEMA auth TO service_role;
GRANT EXECUTE ON FUNCTION auth.jwt() TO service_role;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,moderation_status text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE public.membership_entitlements(user_id uuid,plan text,status text,current_period_end timestamptz);
CREATE TABLE public.fan_live_games(id uuid PRIMARY KEY,status text,scheduled_at timestamptz,started_at timestamptz,ends_at timestamptz);
GRANT SELECT ON public.profiles,public.account_deletion_requests,public.membership_entitlements,public.fan_live_games TO service_role;
\ir ../candidates/native2_arena_self_checkin_review_only.sql
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.native2_arena_self_checkins','SELECT')
 OR has_table_privilege('anon','public.native2_arena_self_quota','SELECT')
 OR has_function_privilege('authenticated','public.manage_native2_arena_self_privacy(uuid,text,uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','public.request_native2_arena_self_checkin(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'ACL regression'; END IF;
END $$;
INSERT INTO public.profiles VALUES ('10000000-0000-4000-8000-000000000001','player','normal'),('10000000-0000-4000-8000-000000000002','fan','normal');
INSERT INTO public.membership_entitlements SELECT id,'premium','active',now()+interval '1 day' FROM public.profiles;
INSERT INTO public.fan_live_games SELECT ('20000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'scheduled',now(),NULL,NULL FROM generate_series(1,13) i;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $test$
DECLARE a uuid:='10000000-0000-4000-8000-000000000001'; b uuid:='10000000-0000-4000-8000-000000000002'; g uuid; j jsonb;
BEGIN
 FOR i IN 1..12 LOOP
  g:=('20000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
  IF public.request_native2_arena_self_checkin(a,g) IS DISTINCT FROM 'self_reported' THEN RAISE EXCEPTION 'Submission denied'; END IF;
 END LOOP;
 IF public.request_native2_arena_self_checkin(a,g) IS DISTINCT FROM 'self_reported' THEN RAISE EXCEPTION 'Idempotence failed'; END IF;
 IF public.request_native2_arena_self_checkin(b,g) IS DISTINCT FROM 'self_reported' THEN RAISE EXCEPTION 'Second owner denied'; END IF;
 j:=public.manage_native2_arena_self_privacy(a,'export',NULL,NULL);
 IF jsonb_array_length(j->'records')<>12 OR (j->>'hasMore')::boolean THEN RAISE EXCEPTION 'Export scope'; END IF;
 j:=public.manage_native2_arena_self_privacy(a,'delete_one',g,NULL);
 IF (j->>'deleted')::int<>1 THEN RAISE EXCEPTION 'Single delete failed'; END IF;
 j:=public.manage_native2_arena_self_privacy(a,'delete_all',NULL,NULL);
 IF (j->>'deleted')::int<>11 THEN RAISE EXCEPTION 'Delete all failed'; END IF;
 IF public.request_native2_arena_self_checkin(a,'20000000-0000-4000-8000-000000000013') IS DISTINCT FROM 'rate_limited' THEN RAISE EXCEPTION 'Quota reset by erasure'; END IF;
 j:=public.manage_native2_arena_self_privacy(b,'export',NULL,NULL);
 IF jsonb_array_length(j->'records')<>1 THEN RAISE EXCEPTION 'Other owner altered'; END IF;
END $test$;
RESET ROLE;
INSERT INTO public.account_deletion_requests VALUES('10000000-0000-4000-8000-000000000002','processing');
SET ROLE service_role;
DO $deletion_test$ BEGIN
 IF public.manage_native2_arena_self_privacy('10000000-0000-4000-8000-000000000002','export',NULL,NULL) IS NOT NULL
 OR public.manage_native2_arena_self_privacy('10000000-0000-4000-8000-000000000002','delete_all',NULL,NULL) IS NOT NULL
 OR public.request_native2_arena_self_checkin('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000013') IS NOT NULL
 THEN RAISE EXCEPTION 'Deletion boundary bypass'; END IF;
END $deletion_test$;
RESET ROLE;
DELETE FROM public.account_deletion_requests WHERE user_id='10000000-0000-4000-8000-000000000002';
UPDATE public.membership_entitlements SET status='expired' WHERE user_id='10000000-0000-4000-8000-000000000002';
SET ROLE service_role;
DO $$ BEGIN
 IF jsonb_array_length(public.manage_native2_arena_self_privacy('10000000-0000-4000-8000-000000000002','export',NULL,NULL)->'records')<>1 THEN RAISE EXCEPTION 'Expired membership blocked export'; END IF;
END $$;
RESET ROLE;
UPDATE public.native2_arena_self_quota SET submissions=ARRAY[now()-interval '25 hours'];
SET ROLE service_role;
DO $$ BEGIN IF public.purge_native2_arena_self_quota()<>2 THEN RAISE EXCEPTION 'Quota expiry cleanup failed'; END IF; END $$;
RESET ROLE;
DELETE FROM public.profiles WHERE id='10000000-0000-4000-8000-000000000002';
DO $$ BEGIN IF EXISTS(SELECT FROM public.native2_arena_self_checkins) THEN RAISE EXCEPTION 'Account cascade failed'; END IF; END $$;
-- Empty disposable teardown, never a live rollback.
DROP FUNCTION public.purge_native2_arena_self_quota();
DROP FUNCTION public.manage_native2_arena_self_privacy(uuid,text,uuid,uuid);
DROP FUNCTION public.request_native2_arena_self_checkin(uuid,uuid);
DROP TABLE public.native2_arena_self_quota,public.native2_arena_self_checkins;
DO $$ BEGIN IF to_regclass('public.native2_arena_self_checkins') IS NOT NULL OR to_regclass('public.native2_arena_self_quota') IS NOT NULL OR to_regprocedure('public.manage_native2_arena_self_privacy(uuid,text,uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Teardown failed'; END IF; END $$;

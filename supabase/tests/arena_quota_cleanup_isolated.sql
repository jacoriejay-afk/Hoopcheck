\set ON_ERROR_STOP on
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_arena_quota_cleanup_test' OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Disposable fixture only'; END IF;
END $guard$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
CREATE SCHEMA hoopcheck_arena_personal;
CREATE TABLE public.native2_arena_self_quota(user_id uuid PRIMARY KEY,submissions timestamptz[] NOT NULL);
CREATE TABLE hoopcheck_arena_personal.quota_receipts(owner_id uuid PRIMARY KEY,recent timestamptz[] NOT NULL);
CREATE TABLE public.native2_arena_self_checkins(user_id uuid PRIMARY KEY);
CREATE TABLE hoopcheck_arena_personal.entries(owner_id uuid PRIMARY KEY);
CREATE FUNCTION public.purge_native2_arena_self_quota() RETURNS bigint LANGUAGE sql AS $$ SELECT 0::bigint $$;
REVOKE ALL ON FUNCTION public.purge_native2_arena_self_quota() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.purge_native2_arena_self_quota() TO service_role;
INSERT INTO public.native2_arena_self_quota VALUES
 ('11111111-1111-4111-8111-111111111111',ARRAY[now()-interval '25 hours']),
 ('22222222-2222-4222-8222-222222222222',ARRAY[now()-interval '25 hours',now()-interval '1 hour']),
 ('33333333-3333-4333-8333-333333333333',ARRAY[now()-interval '48 hours']);
INSERT INTO hoopcheck_arena_personal.quota_receipts SELECT user_id,submissions FROM public.native2_arena_self_quota;
INSERT INTO public.native2_arena_self_checkins SELECT user_id FROM public.native2_arena_self_quota;
INSERT INTO hoopcheck_arena_personal.entries SELECT user_id FROM public.native2_arena_self_quota;
CREATE TEMP TABLE legacy_cleanup_acl AS
 SELECT proacl,proowner FROM pg_proc WHERE oid='public.purge_native2_arena_self_quota()'::regprocedure;
\ir ../candidates/arena_quota_cleanup_review_only.sql
DO $test$ BEGIN
 IF has_function_privilege('authenticated','public.run_arena_quota_cleanup(integer)','EXECUTE')
 OR has_function_privilege('anon','public.run_arena_quota_cleanup(integer)','EXECUTE')
 OR has_function_privilege('service_role','public.purge_native2_arena_self_quota()','EXECUTE')
 OR has_table_privilege('service_role','hoopcheck_arena_maintenance.policy','UPDATE')
 THEN RAISE EXCEPTION 'Unsafe cleanup grants'; END IF;
END $test$;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $test$ BEGIN
 IF public.run_arena_quota_cleanup(1) IS DISTINCT FROM '{"status":"disabled","self_removed":0,"personal_removed":0,"skipped":0}'::jsonb THEN RAISE EXCEPTION 'Default-off cleanup failed'; END IF;
 BEGIN PERFORM public.run_arena_quota_cleanup(501); RAISE EXCEPTION 'Oversized batch allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $test$;
RESET ROLE;
UPDATE hoopcheck_arena_maintenance.policy SET enabled=true,scope_version='quota-only-v1';
SET ROLE service_role;
DO $test$ BEGIN
 IF public.run_arena_quota_cleanup(1) IS DISTINCT FROM '{"status":"complete","self_removed":1,"personal_removed":1,"skipped":0}'::jsonb THEN RAISE EXCEPTION 'Bounded cleanup failed'; END IF;
 IF public.run_arena_quota_cleanup(500) IS DISTINCT FROM '{"status":"complete","self_removed":1,"personal_removed":1,"skipped":0}'::jsonb THEN RAISE EXCEPTION 'Second batch failed'; END IF;
 IF public.run_arena_quota_cleanup(500) IS DISTINCT FROM '{"status":"complete","self_removed":0,"personal_removed":0,"skipped":0}'::jsonb THEN RAISE EXCEPTION 'Retry failed'; END IF;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT array_agg(user_id) FROM public.native2_arena_self_quota) IS DISTINCT FROM ARRAY['22222222-2222-4222-8222-222222222222']::uuid[]
 OR (SELECT array_agg(owner_id) FROM hoopcheck_arena_personal.quota_receipts) IS DISTINCT FROM ARRAY['22222222-2222-4222-8222-222222222222']::uuid[]
 OR (SELECT count(*) FROM public.native2_arena_self_checkins)<>3
 OR (SELECT count(*) FROM hoopcheck_arena_personal.entries)<>3
 THEN RAISE EXCEPTION 'Cleanup changed active quota or attendance history'; END IF;
END $test$;
UPDATE hoopcheck_arena_maintenance.policy SET enabled=false;
\echo PASS: default-off quota cleanup, restricted ACL, bounded batches, expired-only deletion, repeatability and history preservation

\ir ../candidates/arena_quota_cleanup_rollback_review_only.sql
DO $rollback_test$ BEGIN
 IF to_regnamespace('hoopcheck_arena_maintenance') IS NOT NULL
 OR to_regprocedure('public.run_arena_quota_cleanup(integer)') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN legacy_cleanup_acl b
 WHERE p.oid='public.purge_native2_arena_self_quota()'::regprocedure
 AND p.proacl IS NOT DISTINCT FROM b.proacl AND p.proowner=b.proowner)
 OR (SELECT count(*) FROM public.native2_arena_self_quota)<>1
 OR (SELECT count(*) FROM hoopcheck_arena_personal.quota_receipts)<>1
 OR (SELECT count(*) FROM public.native2_arena_self_checkins)<>3
 OR (SELECT count(*) FROM hoopcheck_arena_personal.entries)<>3
 THEN RAISE EXCEPTION 'Quota maintenance rollback differs from approved predecessor'; END IF;
END $rollback_test$;
\echo PASS: quota maintenance rollback restored exact legacy ACL and preserved records

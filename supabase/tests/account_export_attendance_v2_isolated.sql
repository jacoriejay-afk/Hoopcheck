\set ON_ERROR_STOP on
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_arena_export_v2_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable attendance export fixture only'; END IF;
END $guard$;
\ir account_export_fulfillment_isolated.sql
CREATE TEMP TABLE arena_export_baseline_constraints AS
 SELECT conname,pg_get_constraintdef(oid) AS definition,convalidated,condeferrable,condeferred,connoinherit
 FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass;
CREATE TEMP TABLE arena_export_baseline_worker AS
 SELECT prosrc,proowner,prosecdef,proconfig,proacl,provolatile,proparallel,proisstrict
 FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()');
CREATE SCHEMA hoopcheck_arena_personal;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE TABLE hoopcheck_arena_personal.entries(id uuid PRIMARY KEY,owner_id uuid,attended_on date,game_label text,venue_label text,recorded_at timestamptz);
CREATE TABLE public.native2_arena_self_checkins(user_id uuid,game_id uuid,recorded_at timestamptz,PRIMARY KEY(user_id,game_id));
CREATE TABLE public.native2_arena_checkins(id uuid PRIMARY KEY,user_id uuid,game_id uuid,venue_id uuid,checked_in_at timestamptz,consent_recorded_at timestamptz,status text,internal_evidence text);
INSERT INTO hoopcheck_arena_personal.entries VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','11111111-1111-4111-8111-111111111111',current_date,'My game','My venue',now()),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','22222222-2222-4222-8222-222222222222',current_date,'OTHER_ATTENDANCE','OTHER_ATTENDANCE',now());
INSERT INTO public.native2_arena_self_checkins VALUES
 ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',now()),
 ('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',now());
INSERT INTO public.native2_arena_checkins VALUES
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','dddddddd-dddd-4ddd-8ddd-ddddddddddd1',now(),now(),'pending','PRIVATE_EVIDENCE'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','dddddddd-dddd-4ddd-8ddd-ddddddddddd2',now(),now(),'verified','OTHER_ATTENDANCE');
\ir ../candidates/account_export_attendance_v2_review_only.sql
DO $assert$ BEGIN
 IF (SELECT enabled FROM hoopcheck_export_private.policy WHERE singleton) THEN RAISE EXCEPTION 'Upgrade activated export'; END IF;
 IF has_function_privilege('authenticated','hoopcheck_export_private.work_one()','EXECUTE')
 OR has_function_privilege('anon','public.run_account_export_worker()','EXECUTE')
 THEN RAISE EXCEPTION 'Worker grant drift'; END IF;
END $assert$;
UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
UPDATE hoopcheck_export_private.policy SET enabled=true,scope_version='owned-records-v2-attendance';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('request','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1');
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $assert$ BEGIN IF public.run_account_export_worker() IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'Attendance snapshot failed'; END IF; END $assert$;
RESET ROLE;
DO $assert$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>67
 OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' AND section LIKE 'arena_%')<>3
 OR EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' AND (payload::text LIKE '%OTHER_ATTENDANCE%' OR payload::text LIKE '%PRIVATE_EVIDENCE%' OR payload::text LIKE '%bbbbbbbbbbb2%' OR payload::text LIKE '%owner_id%' OR payload::text LIKE '%internal_evidence%'))
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' AND section='arena_venue_attendance' AND payload->>'status'='pending')
 THEN RAISE EXCEPTION 'Attendance export projection or owner isolation failure'; END IF;
END $assert$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
DO $assert$ DECLARE p jsonb; q jsonb; BEGIN
 p:=public.account_export_job('download','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',0);
 q:=public.account_export_job('download','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',50);
 IF p->>'scope'<>'owned-records-v2-attendance' OR p->>'complete'<>'false' OR jsonb_array_length(p->'rows')<>50 OR jsonb_array_length(q->'rows')<>17 OR q->>'next_after' IS NOT NULL THEN RAISE EXCEPTION 'Versioned pagination failed'; END IF;
END $assert$;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","session_active":"true","mfa":"true"}',false);
DO $assert$ BEGIN
 BEGIN PERFORM public.account_export_job('download','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'); RAISE EXCEPTION 'Foreign owner download'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $assert$;
SELECT public.account_export_job('request','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2');
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('22222222-2222-4222-8222-222222222222');
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $assert$ BEGIN IF public.run_account_export_worker() IS DISTINCT FROM 'failed' THEN RAISE EXCEPTION 'Frozen account snapshot allowed'; END IF; END $assert$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('cancel','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1');
RESET ROLE;
UPDATE hoopcheck_export_private.policy SET enabled=false;
\ir ../candidates/account_export_attendance_v2_rollback_review_only.sql
DO $exact$ BEGIN
 IF EXISTS(
  (SELECT conname,pg_get_constraintdef(oid),convalidated,condeferrable,condeferred,connoinherit
   FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass
   EXCEPT SELECT * FROM arena_export_baseline_constraints)
  UNION ALL
  (SELECT * FROM arena_export_baseline_constraints EXCEPT
   SELECT conname,pg_get_constraintdef(oid),convalidated,condeferrable,condeferred,connoinherit
   FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass))
 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN arena_export_baseline_worker b
 WHERE p.oid=to_regprocedure('hoopcheck_export_private.work_one()')
 AND p.prosrc=b.prosrc AND p.proowner=b.proowner AND p.prosecdef=b.prosecdef
 AND p.proconfig IS NOT DISTINCT FROM b.proconfig AND p.proacl IS NOT DISTINCT FROM b.proacl
 AND p.provolatile=b.provolatile AND p.proparallel=b.proparallel AND p.proisstrict=b.proisstrict)
 THEN RAISE EXCEPTION 'Export rollback catalog drift'; END IF;
END $exact$;
\echo PASS: exact export worker source, ownership, configuration, ACL and policy constraints restored
DO $assert$ BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id IN ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'))
 OR (SELECT scope_version FROM hoopcheck_export_private.policy WHERE singleton)<>'owned-records-v1'
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' AND state='cancelled')
 THEN RAISE EXCEPTION 'Rollback or snapshot cleanup failure'; END IF;
END $assert$;
\echo PASS: attendance v2 projections, disabled upgrade, owner isolation, pagination, frozen account denial, cancellation and rollback

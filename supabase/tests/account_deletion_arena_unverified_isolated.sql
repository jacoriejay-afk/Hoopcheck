\set ON_ERROR_STOP on
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_arena_erasure_test' OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Disposable fixture only'; END IF;
END $guard$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
CREATE SCHEMA hoopcheck_arena_personal;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoopcheck_export_private;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,next_step integer,fence uuid);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_deletion_private.export_cleanup_receipts(request_id uuid PRIMARY KEY,policy_version text);
CREATE TABLE hoopcheck_export_private.jobs(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_arena_personal.entries(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_arena_personal.quota_receipts(owner_id uuid PRIMARY KEY);
CREATE TABLE public.native2_arena_self_checkins(user_id uuid,game_id uuid,PRIMARY KEY(user_id,game_id));
CREATE TABLE public.native2_arena_self_quota(user_id uuid PRIMARY KEY);
CREATE TABLE public.native2_arena_checkins(id uuid PRIMARY KEY,user_id uuid,status text);
CREATE TABLE public.native2_arena_attestations(id uuid PRIMARY KEY,user_id uuid);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=8)
$f$;
\ir ../candidates/appstore_deletion_arena_unverified_review_only.sql
DO $test$ BEGIN
 IF has_function_privilege('authenticated','public.erase_approved_deletion_arena_unverified(uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','public.erase_approved_deletion_arena_unverified(uuid,uuid,uuid)','EXECUTE')
 OR has_table_privilege('service_role','hoopcheck_deletion_private.arena_erasure_approvals','INSERT')
 THEN RAISE EXCEPTION 'Unsafe grants'; END IF;
END $test$;
INSERT INTO public.account_deletion_requests VALUES('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111');
INSERT INTO hoopcheck_deletion_private.worker_state VALUES('99999999-9999-4999-8999-999999999999','fixture',8,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111');
INSERT INTO hoopcheck_arena_personal.entries SELECT gen_random_uuid(),x FROM unnest(ARRAY['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222']::uuid[]) x;
INSERT INTO hoopcheck_arena_personal.quota_receipts SELECT owner_id FROM hoopcheck_arena_personal.entries;
INSERT INTO public.native2_arena_self_checkins SELECT owner_id,gen_random_uuid() FROM hoopcheck_arena_personal.entries;
INSERT INTO public.native2_arena_self_quota SELECT owner_id FROM hoopcheck_arena_personal.entries;
INSERT INTO public.native2_arena_checkins SELECT gen_random_uuid(),owner_id,'verified' FROM hoopcheck_arena_personal.entries;
INSERT INTO public.native2_arena_attestations SELECT gen_random_uuid(),owner_id FROM hoopcheck_arena_personal.entries;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $test$ BEGIN
 BEGIN PERFORM public.erase_approved_deletion_arena_unverified('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); RAISE EXCEPTION 'Missing export cleanup accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.export_cleanup_receipts VALUES('99999999-9999-4999-8999-999999999999','fixture');
INSERT INTO hoopcheck_deletion_private.arena_erasure_approvals VALUES('99999999-9999-4999-8999-999999999999','fixture',false);
SET ROLE service_role;
DO $test$ BEGIN
 BEGIN PERFORM public.erase_approved_deletion_arena_unverified('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); RAISE EXCEPTION 'Legal hold accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.erase_approved_deletion_arena_unverified('99999999-9999-4999-8999-999999999999','22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); RAISE EXCEPTION 'Foreign owner accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.erase_approved_deletion_arena_unverified('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'); RAISE EXCEPTION 'Stale fence accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.arena_erasure_approvals SET legal_hold_cleared=true;
INSERT INTO hoopcheck_export_private.jobs VALUES(gen_random_uuid(),'11111111-1111-4111-8111-111111111111');
SET ROLE service_role;
DO $test$ BEGIN
 BEGIN PERFORM public.erase_approved_deletion_arena_unverified('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); RAISE EXCEPTION 'Copies were not checked'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Export copies remain' THEN RAISE; END IF; END;
END $test$;
RESET ROLE;
DELETE FROM hoopcheck_export_private.jobs;
SET ROLE service_role;
DO $test$ DECLARE receipt jsonb; BEGIN
 receipt:=public.erase_approved_deletion_arena_unverified('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 IF receipt IS DISTINCT FROM '{"ok":true,"removed_records":2,"removed_quota_rows":2,"venue_attendance_included":false}'::jsonb
 OR public.erase_approved_deletion_arena_unverified('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'Receipt or retry failed'; END IF;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT array_agg(owner_id) FROM hoopcheck_arena_personal.entries) IS DISTINCT FROM ARRAY['22222222-2222-4222-8222-222222222222']::uuid[]
 OR (SELECT array_agg(owner_id) FROM hoopcheck_arena_personal.quota_receipts) IS DISTINCT FROM ARRAY['22222222-2222-4222-8222-222222222222']::uuid[]
 OR (SELECT array_agg(user_id) FROM public.native2_arena_self_checkins) IS DISTINCT FROM ARRAY['22222222-2222-4222-8222-222222222222']::uuid[]
 OR (SELECT array_agg(user_id) FROM public.native2_arena_self_quota) IS DISTINCT FROM ARRAY['22222222-2222-4222-8222-222222222222']::uuid[]
 OR (SELECT count(*) FROM public.native2_arena_checkins)<>2
 OR (SELECT count(*) FROM public.native2_arena_attestations)<>2
 THEN RAISE EXCEPTION 'Erasure crossed its approved scope'; END IF;
END $test$;
\echo PASS: frozen approved attendance erasure, copy absence, fence, legal hold, idempotence, owner and venue evidence isolation

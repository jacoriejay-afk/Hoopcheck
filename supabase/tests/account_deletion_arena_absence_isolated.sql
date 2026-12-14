\set ON_ERROR_STOP on
-- Runs after account_deletion_arena_venue_isolated.sql in the same disposable DB.
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_arena_venue_erasure_test' OR to_regclass('hoopcheck_deletion_private.arena_venue_erasure_receipts') IS NULL
 THEN RAISE EXCEPTION 'Disposable venue fixture required'; END IF;
END $guard$;
CREATE SCHEMA hoopcheck_arena_personal;
CREATE TABLE hoopcheck_arena_personal.entries(owner_id uuid PRIMARY KEY);
CREATE TABLE hoopcheck_arena_personal.quota_receipts(owner_id uuid PRIMARY KEY);
CREATE TABLE public.native2_arena_self_checkins(user_id uuid PRIMARY KEY);
CREATE TABLE public.native2_arena_self_quota(user_id uuid PRIMARY KEY);
CREATE TABLE hoopcheck_deletion_private.export_cleanup_receipts(request_id uuid PRIMARY KEY,policy_version text);
INSERT INTO hoopcheck_deletion_private.export_cleanup_receipts VALUES('99999999-9999-4999-8999-999999999999','fixture');
CREATE OR REPLACE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests q JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=q.id WHERE q.id=p_request AND q.user_id=p_owner AND w.fence=p_fence AND w.next_step IN (8,10))
$f$;
\ir ../candidates/appstore_deletion_arena_absence_review_only.sql
DO $test$ BEGIN
 IF has_function_privilege('authenticated','public.verify_approved_deletion_arena_absence(uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','public.verify_approved_deletion_arena_absence(uuid,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unsafe absence grants'; END IF;
END $test$;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $test$ BEGIN
 IF public.verify_approved_deletion_arena_absence('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Premature absence acknowledgement'; END IF;
END $test$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10;
INSERT INTO hoopcheck_arena_personal.entries VALUES('22222222-2222-4222-8222-222222222222');
SET ROLE service_role;
DO $test$ BEGIN
 IF public.verify_approved_deletion_arena_absence('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Owner absence not confirmed'; END IF;
 IF public.verify_approved_deletion_arena_absence('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Stale fence accepted'; END IF;
END $test$;
RESET ROLE;
INSERT INTO public.native2_arena_self_quota VALUES('11111111-1111-4111-8111-111111111111');
SET ROLE service_role;
DO $test$ BEGIN
 IF public.verify_approved_deletion_arena_absence('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Residual quota missed'; END IF;
END $test$;
RESET ROLE;
\echo PASS: step-10 Arena absence requires prior receipts and valid lease, rejects residual data and stale fences

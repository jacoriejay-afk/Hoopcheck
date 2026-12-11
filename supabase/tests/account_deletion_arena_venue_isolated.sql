\set ON_ERROR_STOP on
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_arena_venue_erasure_test' OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Disposable fixture only'; END IF;
END $guard$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoopcheck_export_private;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,next_step integer,fence uuid);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_deletion_private.arena_erasure_receipts(request_id uuid PRIMARY KEY,policy_version text);
CREATE TABLE hoopcheck_export_private.jobs(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE public.native2_arena_checkins(id uuid PRIMARY KEY,user_id uuid NOT NULL,status text);
CREATE TABLE public.native2_arena_attestations(id uuid PRIMARY KEY,issuer_id uuid NOT NULL,user_id uuid NOT NULL,event_digest text NOT NULL,UNIQUE(issuer_id,event_digest));
CREATE TABLE public.native2_arena_attendance_decisions(checkin_id uuid PRIMARY KEY REFERENCES public.native2_arena_checkins(id) ON DELETE CASCADE,attestation_id uuid UNIQUE REFERENCES public.native2_arena_attestations(id) ON DELETE CASCADE,reviewer_id uuid,decision text);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests q JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=q.id WHERE q.id=p_request AND q.user_id=p_owner AND w.fence=p_fence AND w.next_step=8)
$f$;
INSERT INTO public.account_deletion_requests VALUES('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111');
INSERT INTO hoopcheck_deletion_private.worker_state VALUES('99999999-9999-4999-8999-999999999999','fixture',8,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111');
INSERT INTO hoopcheck_deletion_private.arena_erasure_receipts VALUES('99999999-9999-4999-8999-999999999999','fixture');
INSERT INTO public.native2_arena_checkins VALUES
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','11111111-1111-4111-8111-111111111111','verified'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','22222222-2222-4222-8222-222222222222','verified'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3','11111111-1111-4111-8111-111111111111','pending');
INSERT INTO public.native2_arena_attestations VALUES
 ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','11111111-1111-4111-8111-111111111111',repeat('a',64)),
 ('dddddddd-dddd-4ddd-8ddd-ddddddddddd2','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','22222222-2222-4222-8222-222222222222',repeat('b',64));
INSERT INTO public.native2_arena_attendance_decisions VALUES
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','dddddddd-dddd-4ddd-8ddd-ddddddddddd1','22222222-2222-4222-8222-222222222222','verified'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','dddddddd-dddd-4ddd-8ddd-ddddddddddd2','11111111-1111-4111-8111-111111111111','verified');
\ir ../candidates/native2_arena_replay_retention_review_only.sql
\ir ../candidates/appstore_deletion_arena_venue_review_only.sql
DO $test$ BEGIN
 IF has_function_privilege('authenticated','public.erase_approved_deletion_arena_venue(uuid,uuid,uuid)','EXECUTE') OR has_table_privilege('service_role','hoopcheck_deletion_private.arena_venue_erasure_approvals','INSERT') THEN RAISE EXCEPTION 'Unsafe grants'; END IF;
END $test$;
INSERT INTO hoopcheck_deletion_private.arena_venue_erasure_approvals VALUES('99999999-9999-4999-8999-999999999999','fixture',true,false);
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $test$ BEGIN
 BEGIN PERFORM public.erase_approved_deletion_arena_venue('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); RAISE EXCEPTION 'Retention approval bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.erase_approved_deletion_arena_venue('99999999-9999-4999-8999-999999999999','22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); RAISE EXCEPTION 'Foreign owner bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.arena_venue_erasure_approvals SET replay_retention_approved=true;
-- Missing replay reservation must block removal, preserving all records.
CREATE TEMP TABLE saved_reservations AS SELECT * FROM hoopcheck_arena_replay.reservations;
DELETE FROM hoopcheck_arena_replay.reservations;
SET ROLE service_role;
DO $test$ BEGIN
 BEGIN PERFORM public.erase_approved_deletion_arena_venue('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); RAISE EXCEPTION 'Missing reservation bypass'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Replay reservation missing' THEN RAISE; END IF; END;
END $test$;
RESET ROLE;
INSERT INTO hoopcheck_arena_replay.reservations SELECT * FROM saved_reservations;
SET ROLE service_role;
DO $test$ DECLARE receipt jsonb; BEGIN
 receipt:=public.erase_approved_deletion_arena_venue('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 IF receipt IS DISTINCT FROM '{"ok":true,"removed_checkins":2,"removed_attestations":1,"removed_decisions":1,"cleared_reviewer_links":1,"replay_registry_preserved":true}'::jsonb
 OR public.erase_approved_deletion_arena_venue('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'Receipt or retry failure'; END IF;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.native2_arena_checkins)<>1 OR (SELECT count(*) FROM public.native2_arena_attestations)<>1 OR (SELECT count(*) FROM hoopcheck_arena_replay.reservations)<>2
 OR NOT EXISTS(SELECT 1 FROM public.native2_arena_attendance_decisions WHERE checkin_id='cccccccc-cccc-4ccc-8ccc-ccccccccccc2' AND reviewer_id IS NULL AND decision='verified')
 OR (SELECT count(*) FROM public.native2_arena_attendance_decisions)<>1 THEN RAISE EXCEPTION 'Other account or replay evidence damaged'; END IF;
 BEGIN
 INSERT INTO public.native2_arena_attestations VALUES('dddddddd-dddd-4ddd-8ddd-ddddddddddd1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','22222222-2222-4222-8222-222222222222',repeat('a',64));
 RAISE EXCEPTION 'Erased event replay accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
END $test$;
\echo PASS: venue erasure, separate approval, replay prerequisite, idempotence and other-owner reviewer unlink

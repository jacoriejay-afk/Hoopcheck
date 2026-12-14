\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_reel_ingest_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN
  RAISE EXCEPTION 'Only the disposable Reel ingestion fixture database is permitted';
 END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role',current_setting('test.role',true)) $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,is_adult boolean,moderation_status text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
\ir ../candidates/hoopreels_test_ingest_reservation_review_only.sql
INSERT INTO public.profiles VALUES
 ('00000000-0000-4000-8000-000000000001','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000002','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000003','player',true,'normal'),
 ('00000000-0000-4000-8000-000000000004','fan',true,'normal');
INSERT INTO hoopcheck_reel_ingest_private.allowed_owners SELECT id FROM public.profiles WHERE account_type='player';
DO $$ BEGIN
 IF has_schema_privilege('authenticated','hoopcheck_reel_ingest_private','USAGE')
 OR has_function_privilege('authenticated','public.reserve_hoopreels_test_ingest(uuid,uuid,integer)','EXECUTE')
 OR has_function_privilege('anon','public.finish_hoopreels_test_ingest(uuid,uuid,text)','EXECUTE')
 OR has_table_privilege('service_role','hoopcheck_reel_ingest_private.attempts','SELECT')
 THEN RAISE EXCEPTION 'Ingest privilege regression';END IF;
END $$;
SET LOCAL ROLE service_role;
SELECT set_config('test.role','service_role',true);
DO $$ BEGIN
 IF public.reserve_hoopreels_test_ingest('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011',1024)
 THEN RAISE EXCEPTION 'Default hold bypassed';END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_reel_ingest_private.config SET enabled=true,max_attempts=2;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('00000000-0000-4000-8000-000000000003');
SET LOCAL ROLE service_role;
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002';
 c uuid:='00000000-0000-4000-8000-000000000003'; fan uuid:='00000000-0000-4000-8000-000000000004';
 x uuid:='00000000-0000-4000-8000-000000000011'; y uuid:='00000000-0000-4000-8000-000000000012'; z uuid:='00000000-0000-4000-8000-000000000013';
BEGIN
 IF public.reserve_hoopreels_test_ingest(a,x,10485761)
 OR public.reserve_hoopreels_test_ingest(c,z,1) OR public.reserve_hoopreels_test_ingest(fan,z,1)
 THEN RAISE EXCEPTION 'Ineligible or oversized fixture allowed';END IF;
 IF NOT public.reserve_hoopreels_test_ingest(a,x,1024) THEN RAISE EXCEPTION 'Approved fixture denied';END IF;
 IF public.reserve_hoopreels_test_ingest(a,y,1024) OR public.reserve_hoopreels_test_ingest(b,x,1024)
 THEN RAISE EXCEPTION 'Duplicate attempt allowed';END IF;
 IF public.finish_hoopreels_test_ingest(b,x,'upload_wrong_1') IS NOT NULL THEN RAISE EXCEPTION 'Foreign finish allowed';END IF;
 IF public.finish_hoopreels_test_ingest(a,x,NULL) IS DISTINCT FROM 'uncertain' THEN RAISE EXCEPTION 'Uncertain attempt not retained';END IF;
 IF public.finish_hoopreels_test_ingest(a,x,'upload_replay_1') IS NOT NULL OR public.reserve_hoopreels_test_ingest(a,z,1024)
 THEN RAISE EXCEPTION 'Uncertain attempt replayed';END IF;
 IF NOT public.reserve_hoopreels_test_ingest(b,y,1024) THEN RAISE EXCEPTION 'Second approved fixture denied';END IF;
END $test$;
RESET ROLE;
DELETE FROM hoopcheck_deletion_private.frozen_accounts;
INSERT INTO public.account_deletion_requests VALUES('00000000-0000-4000-8000-000000000002','pending');
SET LOCAL ROLE service_role;
DO $$ BEGIN
 IF public.finish_hoopreels_test_ingest('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','upload_known_1') IS DISTINCT FROM 'withheld'
 THEN RAISE EXCEPTION 'Revoked owner upload grant not withheld';END IF;
 IF public.reserve_hoopreels_test_ingest('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000013',1024)
 THEN RAISE EXCEPTION 'Lifetime budget exceeded';END IF;
 PERFORM set_config('test.role','authenticated',true);
 BEGIN
  PERFORM public.reserve_hoopreels_test_ingest('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000013',1024);
  RAISE EXCEPTION 'Nonservice JWT allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_reel_ingest_private.attempts)<>2
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_ingest_private.attempts WHERE state='uncertain' AND upload_id IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_ingest_private.attempts WHERE state='withheld' AND upload_id='upload_known_1')
 THEN RAISE EXCEPTION 'Ledger mismatch';END IF;
END $$;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_reel_ingest_private') IS NOT NULL OR to_regprocedure('public.reserve_hoopreels_test_ingest(uuid,uuid,integer)') IS NOT NULL THEN RAISE EXCEPTION 'Rollback incomplete';END IF;END $$;
\echo PASS: isolated Reel ingestion reservation and rollback

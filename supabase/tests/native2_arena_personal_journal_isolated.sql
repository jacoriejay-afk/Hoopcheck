\set ON_ERROR_STOP on
-- Disposable synthetic schema only: no user or production data.
DO $$ BEGIN
 IF current_database()<>'hoopcheck_arena_personal_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Only fresh local personal journal fixture permitted'; END IF;
END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('arena.test.owner',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role',current_setting('arena.test.role',true)) $$;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=auth.uid())
$$;
CREATE SCHEMA hoopcheck_security;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('arena.test.mfa',true)='yes' $$;
REVOKE ALL ON SCHEMA hoopcheck_deletion_private FROM PUBLIC;
GRANT USAGE ON SCHEMA auth,hoopcheck_deletion_private,hoopcheck_security TO authenticated;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.active_caller_session() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.active_caller_session() TO authenticated;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text NOT NULL,moderation_status text NOT NULL);
CREATE TABLE public.membership_entitlements(user_id uuid PRIMARY KEY,plan text,status text,current_period_end timestamptz);
GRANT SELECT ON public.profiles,public.membership_entitlements TO authenticated;
INSERT INTO public.profiles VALUES
 ('11111111-1111-4111-8111-111111111111','player','normal'),
 ('22222222-2222-4222-8222-222222222222','fan','normal'),
 ('33333333-3333-4333-8333-333333333333','player','normal'),
 ('44444444-4444-4444-8444-444444444444','player','normal');
INSERT INTO public.membership_entitlements VALUES
 ('11111111-1111-4111-8111-111111111111','pro','active',clock_timestamp()+interval '1 day'),
 ('22222222-2222-4222-8222-222222222222','premium','trialing',clock_timestamp()+interval '1 day'),
 ('33333333-3333-4333-8333-333333333333','free','active',clock_timestamp()+interval '1 day'),
 ('44444444-4444-4444-8444-444444444444','pro','active',clock_timestamp()+interval '1 day');
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('44444444-4444-4444-8444-444444444444');
\ir ../candidates/native2_arena_personal_journal_review_only.sql
DO $$ BEGIN
 IF to_regclass('public.fan_live_games') IS NOT NULL THEN RAISE EXCEPTION 'Personal journal must not need fixtures';END IF;
 IF has_function_privilege('anon','public.request_native2_arena_personal_checkin(date,text,text,boolean)','EXECUTE') OR has_function_privilege('service_role','public.request_native2_arena_personal_checkin(date,text,text,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.list_native2_arena_personal_checkins()','EXECUTE') OR has_function_privilege('service_role','public.list_native2_arena_personal_checkins()','EXECUTE')
 OR has_table_privilege('service_role','hoopcheck_arena_personal.entries','SELECT')
 OR has_column_privilege('authenticated','hoopcheck_arena_personal.entries','owner_id','INSERT')
 OR has_column_privilege('authenticated','hoopcheck_arena_personal.entries','recorded_at','INSERT')
 OR has_table_privilege('authenticated','hoopcheck_arena_personal.entries','UPDATE')
 OR NOT has_table_privilege('authenticated','hoopcheck_arena_personal.entries','DELETE')
 OR has_table_privilege('authenticated','hoopcheck_arena_personal.quota_receipts','SELECT')
 OR has_table_privilege('authenticated','hoopcheck_arena_personal.quota_receipts','UPDATE')
 OR has_table_privilege('service_role','hoopcheck_arena_personal.quota_receipts','SELECT')
 OR has_function_privilege('authenticated','hoopcheck_arena_personal.record_quota()','EXECUTE')
 OR has_function_privilege('anon','public.delete_native2_arena_personal_checkin(uuid)','EXECUTE')
 OR has_function_privilege('service_role','public.export_native2_arena_personal_checkins(timestamptz,uuid)','EXECUTE')
 OR has_table_privilege('service_role','hoopcheck_deletion_private.frozen_accounts','SELECT')
 THEN RAISE EXCEPTION 'Personal journal ACL regression'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('arena.test.role','authenticated',false);
SELECT set_config('arena.test.owner','11111111-1111-4111-8111-111111111111',false);
SELECT set_config('arena.test.mfa','yes',false);
DO $gate$ BEGIN
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin((clock_timestamp() AT TIME ZONE 'UTC')::date,'Disabled gate',NULL,true);
 RAISE EXCEPTION 'Default-off release gate bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $gate$;
RESET ROLE;
DO $gate$ BEGIN
 IF has_table_privilege('authenticated','hoopcheck_arena_personal.release_gate','UPDATE') OR has_table_privilege('service_role','hoopcheck_arena_personal.release_gate','UPDATE') OR has_table_privilege('anon','hoopcheck_arena_personal.release_gate','UPDATE') THEN RAISE EXCEPTION 'Release gate ACL regression'; END IF;
END $gate$;
UPDATE hoopcheck_arena_personal.release_gate SET enabled=true WHERE singleton;
SET ROLE authenticated;
DO $test$
DECLARE t date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; first_id uuid; second_id uuid; i int;
BEGIN
 first_id:=public.request_native2_arena_personal_checkin(t,'Local home vs away','Local court',true);
 second_id:=public.request_native2_arena_personal_checkin(t,' local HOME vs AWAY ','local COURT',true);
 IF first_id IS NULL OR second_id IS DISTINCT FROM first_id OR (SELECT count(*) FROM public.list_native2_arena_personal_checkins())<>1 THEN RAISE EXCEPTION 'Idempotency failed'; END IF;
 PERFORM public.request_native2_arena_personal_checkin(t,NULL,NULL,true);
 IF (SELECT count(*) FROM public.list_native2_arena_personal_checkins())<>2 THEN RAISE EXCEPTION 'Optional labels failed'; END IF;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin(t,'No consent',NULL,false);
 RAISE EXCEPTION 'Missing consent accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin(t-31,'Old',NULL,true);
 RAISE EXCEPTION 'Old date accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin(t+2,'Future',NULL,true);
 RAISE EXCEPTION 'Future date accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin(t,repeat('x',121),NULL,true);
 RAISE EXCEPTION 'Overlong label accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin(t,E'line\nline',NULL,true);
 RAISE EXCEPTION 'Control chars accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 FOR i IN 1..10 LOOP PERFORM public.request_native2_arena_personal_checkin(t,'Game '||i,NULL,true); END LOOP;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin(t,'Game overflow',NULL,true);
 RAISE EXCEPTION 'Rate limit failed';
 EXCEPTION WHEN SQLSTATE '54000' THEN NULL; END;
 IF public.request_native2_arena_personal_checkin(t,'Local home vs away','Local court',true) IS DISTINCT FROM first_id THEN RAISE EXCEPTION 'Duplicate failed at cap'; END IF;
END $test$;
SELECT set_config('arena.test.owner','22222222-2222-4222-8222-222222222222',false);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.list_native2_arena_personal_checkins()) OR EXISTS(SELECT 1 FROM hoopcheck_arena_personal.entries) THEN RAISE EXCEPTION 'Cross-account disclosure';END IF;
 IF public.request_native2_arena_personal_checkin((clock_timestamp() AT TIME ZONE 'UTC')::date,'Other owner',NULL,true) IS NULL THEN RAISE EXCEPTION 'Eligible fan denied'; END IF;
END $$;
SELECT set_config('arena.test.mfa','no',false);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.list_native2_arena_personal_checkins()) THEN RAISE EXCEPTION 'MFA read bypass';END IF;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin((clock_timestamp() AT TIME ZONE 'UTC')::date,'MFA denied',NULL,true);
 RAISE EXCEPTION 'MFA bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('arena.test.mfa','yes',false);
SELECT set_config('arena.test.owner','33333333-3333-4333-8333-333333333333',false);
DO $$ BEGIN
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin((clock_timestamp() AT TIME ZONE 'UTC')::date,'Free tier',NULL,true);
 RAISE EXCEPTION 'Free tier bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('arena.test.owner','44444444-4444-4444-8444-444444444444',false);
DO $$ BEGIN
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin((clock_timestamp() AT TIME ZONE 'UTC')::date,'Frozen owner',NULL,true);
 RAISE EXCEPTION 'Frozen owner bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_arena_personal.entries)<>13 THEN RAISE EXCEPTION 'Unexpected persisted fixture count'; END IF;
END $$;
SELECT set_config('arena.test.other_entry',(SELECT id::text FROM hoopcheck_arena_personal.entries WHERE owner_id='22222222-2222-4222-8222-222222222222'),false);
SET ROLE authenticated;
SELECT set_config('arena.test.owner','11111111-1111-4111-8111-111111111111',false);
DO $privacy$
DECLARE own_id uuid; own_at timestamptz;
BEGIN
 IF (SELECT count(*) FROM public.export_native2_arena_personal_checkins(NULL,NULL))<>12 THEN RAISE EXCEPTION 'Own export count mismatch'; END IF;
 SELECT id,recorded_at INTO own_id,own_at FROM public.export_native2_arena_personal_checkins(NULL,NULL) LIMIT 1;
 IF (SELECT count(*) FROM public.export_native2_arena_personal_checkins(own_at,own_id))<>11 THEN RAISE EXCEPTION 'Export cursor failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.export_native2_arena_personal_checkins(own_at,NULL)) THEN RAISE EXCEPTION 'Partial cursor accepted'; END IF;
 IF public.delete_native2_arena_personal_checkin(current_setting('arena.test.other_entry')::uuid) THEN RAISE EXCEPTION 'Cross-account deletion'; END IF;
 IF NOT public.delete_native2_arena_personal_checkin(own_id) THEN RAISE EXCEPTION 'Own delete failed'; END IF;
 IF public.delete_native2_arena_personal_checkin(own_id) OR (SELECT count(*) FROM public.export_native2_arena_personal_checkins(NULL,NULL))<>11 THEN RAISE EXCEPTION 'Deleted record retained'; END IF;
 BEGIN
 PERFORM public.request_native2_arena_personal_checkin((clock_timestamp() AT TIME ZONE 'UTC')::date,'Quota reset attempt',NULL,true);
 RAISE EXCEPTION 'Deletion reset the quota';
 EXCEPTION WHEN SQLSTATE '54000' THEN NULL; END;
END $privacy$;
RESET ROLE;
UPDATE public.membership_entitlements SET plan='free' WHERE user_id='11111111-1111-4111-8111-111111111111';
SET ROLE authenticated;
DO $privacy$
DECLARE own_id uuid;
BEGIN
 SELECT id INTO own_id FROM public.export_native2_arena_personal_checkins(NULL,NULL) LIMIT 1;
 IF own_id IS NULL OR NOT public.delete_native2_arena_personal_checkin(own_id) THEN RAISE EXCEPTION 'Privacy rights lost on membership lapse'; END IF;
END $privacy$;
RESET ROLE;
DELETE FROM public.profiles WHERE id='11111111-1111-4111-8111-111111111111';
DO $privacy$
BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_arena_personal.entries WHERE owner_id='11111111-1111-4111-8111-111111111111')
 OR EXISTS(SELECT 1 FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id='11111111-1111-4111-8111-111111111111')
 THEN RAISE EXCEPTION 'Account deletion cascade failed'; END IF;
END $privacy$;
\echo 'PASS: own export cursor, owner-only erasure, quota survives erasure, lapse access, profile cascade'

-- A fully expired quota can be removed, but a partly active quota cannot.
DO $cleanup_test$
BEGIN
 IF has_function_privilege('authenticated','hoopcheck_arena_personal.cleanup_expired_quota_receipts(integer)','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_arena_personal.cleanup_expired_quota_receipts(integer)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_arena_personal.cleanup_expired_quota_receipts(integer)','EXECUTE')
 THEN RAISE EXCEPTION 'Quota cleanup exposed to clients'; END IF;
 BEGIN
 PERFORM hoopcheck_arena_personal.cleanup_expired_quota_receipts(0);
 RAISE EXCEPTION 'Invalid cleanup limit accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $cleanup_test$;
INSERT INTO hoopcheck_arena_personal.quota_receipts(owner_id,recent)
VALUES
 ('33333333-3333-4333-8333-333333333333',ARRAY[clock_timestamp()-interval '25 hours']),
 ('44444444-4444-4444-8444-444444444444',ARRAY[clock_timestamp()-interval '48 hours',clock_timestamp()-interval '23 hours']);
DO $cleanup_test$
BEGIN
 IF hoopcheck_arena_personal.cleanup_expired_quota_receipts(1)<>1 THEN RAISE EXCEPTION 'Expired receipt cleanup failed'; END IF;
 IF EXISTS(SELECT 1 FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id='33333333-3333-4333-8333-333333333333')
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id='44444444-4444-4444-8444-444444444444')
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id='22222222-2222-4222-8222-222222222222')
 OR (SELECT count(*) FROM hoopcheck_arena_personal.entries)<>1
 THEN RAISE EXCEPTION 'Cleanup removed active receipts or journal content'; END IF;
 IF hoopcheck_arena_personal.cleanup_expired_quota_receipts(500)<>0 THEN RAISE EXCEPTION 'Cleanup not idempotent'; END IF;
END $cleanup_test$;
\echo 'PASS: bounded operator-only expiry, active quotas and journal preserved'

-- Teardown on the disposable database only. Live journal entries must never be dropped.
DROP FUNCTION public.list_native2_arena_personal_checkins();
DROP FUNCTION public.request_native2_arena_personal_checkin(date,text,text,boolean);
DROP FUNCTION public.delete_native2_arena_personal_checkin(uuid);
DROP FUNCTION public.export_native2_arena_personal_checkins(timestamptz,uuid);
DROP TABLE hoopcheck_arena_personal.entries;
DROP FUNCTION hoopcheck_arena_personal.record_quota();
DROP FUNCTION hoopcheck_arena_personal.cleanup_expired_quota_receipts(integer);
DROP TABLE hoopcheck_arena_personal.quota_receipts;
DROP FUNCTION hoopcheck_arena_personal.guard_insert();
DROP TABLE hoopcheck_arena_personal.release_gate;
DROP SCHEMA hoopcheck_arena_personal;
DO $$ BEGIN
 IF to_regnamespace('hoopcheck_arena_personal') IS NOT NULL OR to_regprocedure('public.request_native2_arena_personal_checkin(date,text,text,boolean)') IS NOT NULL OR to_regprocedure('public.list_native2_arena_personal_checkins()') IS NOT NULL OR to_regprocedure('public.delete_native2_arena_personal_checkin(uuid)') IS NOT NULL OR to_regprocedure('public.export_native2_arena_personal_checkins(timestamptz,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Rollback incomplete'; END IF;
END $$;
\echo 'PASS: isolated personal journal, quota, account separation, MFA, entitlement, freeze, ACL, teardown'

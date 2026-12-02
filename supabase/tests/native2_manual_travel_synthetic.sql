-- Synthetic PostgreSQL-only fixture. No hosted database, real Auth or customer data.
\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_travel_fixture' OR inet_server_addr() IS NOT NULL
 OR current_setting('server_version_num')::integer<>170012
 OR to_regclass('public.profiles') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable PG17.12 fixture required'; END IF;
END $$;
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_security;
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
INSERT INTO public.profiles VALUES
 ('a1111111-1111-4111-8111-111111111111'),
 ('b2222222-2222-4222-8222-222222222222');
-- Intentionally synthetic helpers, not a replacement for actual session/MFA verification.
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
 $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
 $$ SELECT (auth.jwt()->>'sub')::uuid $$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS
 $$ SELECT current_setting('fixture.session_allowed',true)='true' $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS
 $$ SELECT current_setting('fixture.mfa_allowed',true)='true' $$;
GRANT USAGE ON SCHEMA auth,hoopcheck_security TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid(),auth.jwt(),public.confirm_active_account_session(),hoopcheck_security.mfa_satisfied() TO authenticated;
-- Simulate inherited permissive defaults, which the candidate must revoke.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
\ir ../candidates/native2_manual_travel_reconciliation_review_only.sql
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","is_anonymous":false}',true);
SELECT set_config('fixture.session_allowed','true',true);
SELECT set_config('fixture.mfa_allowed','true',true);
DO $$ BEGIN
 INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES(auth.uid(),true,'AZ');
 INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES(auth.uid(),false,NULL)
 ON CONFLICT(user_id) DO UPDATE SET user_id=excluded.user_id,enabled=excluded.enabled,country_code=excluded.country_code,selection_mode=excluded.selection_mode;
 IF NOT EXISTS(SELECT FROM public.native2_travel_preferences WHERE user_id=auth.uid() AND NOT enabled AND country_code IS NULL) THEN RAISE EXCEPTION 'Opt-out did not clear country'; END IF;
 BEGIN UPDATE public.native2_travel_preferences SET enabled=true WHERE user_id=auth.uid(); RAISE EXCEPTION 'Enabled without country'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.native2_travel_preferences SET country_code='AZ' WHERE user_id=auth.uid(); RAISE EXCEPTION 'Disabled retained country'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.native2_travel_preferences SET selection_mode='foreground' WHERE user_id=auth.uid(); RAISE EXCEPTION 'Foreground allowed'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES('b2222222-2222-4222-8222-222222222222',true,'US'); RAISE EXCEPTION 'Foreign insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.native2_travel_preferences SET user_id='b2222222-2222-4222-8222-222222222222' WHERE user_id=auth.uid(); RAISE EXCEPTION 'Owner reassignment allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: owner upsert, manual-only and opt-out constraints';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'Foreign read allowed'; END IF;
 UPDATE public.native2_travel_preferences SET enabled=true,country_code='US';
 IF FOUND THEN RAISE EXCEPTION 'Foreign update allowed'; END IF;
 DELETE FROM public.native2_travel_preferences;
 IF FOUND THEN RAISE EXCEPTION 'Foreign delete allowed'; END IF;
 INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES(auth.uid(),true,'US');
 RAISE NOTICE 'PASS: two-owner isolation';
END $$;
SELECT set_config('fixture.mfa_allowed','false',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'MFA denial failed'; END IF;
 BEGIN INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES(auth.uid(),true,'US') ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled; RAISE EXCEPTION 'MFA upsert bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('fixture.mfa_allowed','true',true);
SELECT set_config('fixture.session_allowed','false',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'Session denial failed'; END IF;
END $$;
SELECT set_config('fixture.session_allowed','true',true);
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":true}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'Anonymous bypass'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","client_id":"fixture"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'OAuth bypass'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.native2_travel_preferences'::regclass AND relrowsecurity AND relforcerowsecurity)
 OR has_table_privilege('anon','public.native2_travel_preferences','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege('service_role','public.native2_travel_preferences','SELECT,INSERT,UPDATE,DELETE')
 OR (SELECT count(*) FROM public.native2_travel_preferences)<>2
 THEN RAISE EXCEPTION 'Grant/RLS/count mismatch'; END IF;
 RAISE NOTICE 'PASS: synthetic session/MFA denial and effective grants';
END $$;
ROLLBACK;
DO $$ BEGIN
 IF to_regclass('public.native2_travel_preferences') IS NOT NULL OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('hoopcheck_security') IS NOT NULL
 OR EXISTS(SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role'))
 THEN RAISE EXCEPTION 'Rollback left fixture objects'; END IF;
 RAISE NOTICE 'PASS: synthetic fixture rollback';
END $$;

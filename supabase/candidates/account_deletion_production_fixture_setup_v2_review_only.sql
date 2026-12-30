-- REVIEW / ROLLBACK ONLY. Auth Admin chooses the exact UUID at INSERT; custom app_metadata arrives later.
-- A deferred constraint independently validates the final server-owned metadata at commit.
-- Separate operator transaction may persist this empty gate after review and exact rollback.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user <> 'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR to_regclass('hoopcheck_deletion_private.production_ordinary_fixture_setup_expired_52765332155') IS NOT NULL
 OR to_regprocedure('hoopcheck_deletion_private.production_ordinary_fixture_setup_guard_expired_52765332155()') IS NOT NULL
 OR to_regprocedure('hoopcheck_deletion_private.production_ordinary_fixture_final_guard()') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_fixture_setup_expired_52760648231 s WHERE s.run_id='52760648231' AND s.consumed_owner IS NULL AND s.expires_at<=clock_timestamp())
 OR (SELECT count(*) FROM hoopcheck_deletion_private.production_ordinary_fixture_setup)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_fixture_setup s WHERE s.run_id='52765332155' AND s.run_sha='ed7aebac72db20697804b0312eb5d936ebdbb021' AND s.fixture_id='7d189404-6628-4981-9c6a-b69ef8e03880' AND s.consumed_owner IS NULL AND s.expires_at<=clock_timestamp())
 OR NOT EXISTS(SELECT FROM pg_proc p JOIN pg_trigger t ON t.tgfoid=p.oid WHERE t.tgrelid='hoopcheck_deletion_private.production_ordinary_fixture_setup'::regclass AND t.tgenabled='O' AND p.proname='production_ordinary_fixture_setup_guard' AND md5(p.prosrc)='2705323b4ab77c46a9e91ed8f0dc547f' AND p.proacl::text='{postgres=X/postgres}' AND p.proowner='postgres'::regrole)
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR hoopcheck_deletion_private.production_fixture_open()
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit)
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 OR EXISTS(SELECT FROM auth.users WHERE id='7d189404-6628-4981-9c6a-b69ef8e03880' OR email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.handle_new_user()'::regprocedure
  AND md5(p.prosrc)='b3284b5581cb69936edb4007076c07cc' AND p.proowner='postgres'::regrole
  AND p.prosecdef AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='auth.users'::regclass AND t.tgname='on_auth_user_created' AND t.tgfoid='public.handle_new_user()'::regprocedure AND t.tgenabled='O' AND NOT t.tgisinternal)
 THEN RAISE EXCEPTION 'Exact production synthetic setup preimage held'; END IF;
END $pre$;
LOCK TABLE hoopcheck_deletion_private.production_ordinary_fixture_setup IN ACCESS EXCLUSIVE MODE NOWAIT;
ALTER TABLE hoopcheck_deletion_private.production_ordinary_fixture_setup RENAME TO production_ordinary_fixture_setup_expired_52765332155;
ALTER FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_setup_guard() RENAME TO production_ordinary_fixture_setup_guard_expired_52765332155;
CREATE TABLE hoopcheck_deletion_private.production_ordinary_fixture_setup(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 fixture_id uuid NOT NULL UNIQUE CHECK(fixture_id='7d189404-6628-4981-9c6a-b69ef8e03880'),
 run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,19}$'),
 run_sha text NOT NULL CHECK(run_sha ~ '^[a-f0-9]{40}$'),
 approved_sha256 text NOT NULL CHECK(approved_sha256 ~ '^[a-f0-9]{64}$'),
 issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 consumed_owner uuid UNIQUE, consumed_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
 CHECK((consumed_owner IS NULL)=(consumed_at IS NULL)),
 CHECK(consumed_at IS NULL OR consumed_at BETWEEN issued_at AND expires_at)
);
ALTER TABLE hoopcheck_deletion_private.production_ordinary_fixture_setup ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.production_ordinary_fixture_setup FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.production_ordinary_fixture_setup FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_setup_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'One synthetic setup cannot be reset'; END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.consumed_owner IS NOT NULL OR NEW.consumed_at IS NOT NULL OR NEW.issued_at>clock_timestamp()
    OR NEW.expires_at<=clock_timestamp() OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
    OR hoopcheck_deletion_private.production_fixture_open()
    OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit)
    OR EXISTS(SELECT FROM public.account_deletion_requests)
    OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
    OR EXISTS(SELECT FROM auth.users WHERE id='7d189404-6628-4981-9c6a-b69ef8e03880' OR email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev')
   THEN RAISE EXCEPTION 'Synthetic setup issuance held'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.consumed_owner IS NOT NULL OR NEW.consumed_owner IS NULL OR NEW.consumed_at IS NULL
 OR (NEW.singleton,NEW.fixture_id,NEW.run_id,NEW.run_sha,NEW.approved_sha256,NEW.issued_at,NEW.expires_at)
  IS DISTINCT FROM (OLD.singleton,OLD.fixture_id,OLD.run_id,OLD.run_sha,OLD.approved_sha256,OLD.issued_at,OLD.expires_at)
 OR NEW.consumed_at>clock_timestamp() OR OLD.expires_at<=clock_timestamp()
 OR NEW.consumed_owner IS DISTINCT FROM OLD.fixture_id
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=NEW.consumed_owner
   AND u.email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev'
   AND u.raw_app_meta_data->>'provider'='email')
 THEN RAISE EXCEPTION 'Synthetic setup consumption held'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_setup_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER production_ordinary_fixture_setup_guard BEFORE INSERT OR UPDATE OR DELETE
ON hoopcheck_deletion_private.production_ordinary_fixture_setup
FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_setup_guard();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
begin
  -- Server-only Auth Admin ID at INSERT plus exact address and expiring permit.
  -- A deferred constraint checks final app_metadata and confirmation before commit.
  if new.id='7d189404-6628-4981-9c6a-b69ef8e03880'::uuid and new.email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev' then
    if new.raw_app_meta_data->>'provider' is distinct from 'email'
     or new.raw_user_meta_data ? 'ambassador_token'
     or not hoopcheck_deletion_private.production_fixture_settings_ok()
     or hoopcheck_deletion_private.production_fixture_open()
     or exists(select from hoopcheck_deletion_private.production_ordinary_qualification_permit)
     or exists(select from public.account_deletion_requests)
     or exists(select from hoopcheck_deletion_private.worker_state)
     or exists(select from public.profiles where id=new.id)
    then raise exception 'Exact synthetic setup held'; end if;
    update hoopcheck_deletion_private.production_ordinary_fixture_setup
       set consumed_owner=new.id,consumed_at=clock_timestamp()
     where singleton and consumed_owner is null and issued_at<=clock_timestamp() and expires_at>clock_timestamp()
       and fixture_id=new.id;
    if not found then raise exception 'Synthetic setup permit absent, expired or consumed'; end if;
    return new;
  end if;
  if new.raw_app_meta_data->>'provider' is distinct from 'google' and new.raw_app_meta_data->>'provider' is distinct from 'apple' then
    perform private.create_signup_profile(new.id, new.email, new.raw_user_meta_data);
  end if;
  return new;
end;
$function$;
-- GoTrue's admin create transaction inserts the Auth ID first and then applies
-- role, custom app_metadata, identities and email confirmation. Do not permit
-- a profileless committed identity unless all final server-owned values match.
CREATE FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_final_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.id IS DISTINCT FROM '7d189404-6628-4981-9c6a-b69ef8e03880'::uuid
 OR NEW.email IS DISTINCT FROM 'delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev'
 OR NOT EXISTS(SELECT FROM auth.users u JOIN hoopcheck_deletion_private.production_ordinary_fixture_setup s ON s.singleton
  AND s.fixture_id=u.id AND s.consumed_owner=u.id AND s.consumed_at BETWEEN s.issued_at AND s.expires_at
  WHERE u.id=NEW.id AND u.email=NEW.email AND u.role='authenticated' AND u.is_anonymous IS NOT TRUE
  AND u.email_confirmed_at IS NOT NULL AND u.raw_app_meta_data->>'provider'='email'
  AND u.raw_app_meta_data->>'d5_production_fixture'=s.fixture_id::text
  AND u.raw_app_meta_data->>'d5_setup_run'=s.run_id AND u.raw_app_meta_data->>'d5_setup_sha'=s.run_sha
  AND NOT coalesce(u.raw_user_meta_data ? 'ambassador_token',false))
 OR (SELECT count(*) FROM auth.identities WHERE user_id=NEW.id AND provider='email')<>1
 OR EXISTS(SELECT FROM auth.identities WHERE user_id=NEW.id AND provider<>'email')
 OR EXISTS(SELECT FROM public.profiles WHERE id=NEW.id)
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id=NEW.id)
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR hoopcheck_deletion_private.production_fixture_open()
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 THEN RAISE EXCEPTION 'Exact synthetic admin setup final marker held'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_final_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE CONSTRAINT TRIGGER production_ordinary_fixture_final_guard
AFTER INSERT ON auth.users DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN (NEW.id='7d189404-6628-4981-9c6a-b69ef8e03880'::uuid AND NEW.email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev')
EXECUTE FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_final_guard();
DO $post$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_fixture_setup)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit)
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role'))r(role)
  WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.production_ordinary_fixture_setup','SELECT,INSERT,UPDATE,DELETE')
     OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_ordinary_fixture_setup_guard()','EXECUTE')
     OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_ordinary_fixture_final_guard()','EXECUTE'))
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='auth.users'::regclass AND t.tgname='production_ordinary_fixture_final_guard' AND t.tgdeferrable AND t.tginitdeferred AND t.tgenabled='O')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.handle_new_user()'::regprocedure
  AND p.proowner='postgres'::regrole AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 THEN RAISE EXCEPTION 'Dormant synthetic setup postimage held'; END IF;
END $post$;
ROLLBACK;

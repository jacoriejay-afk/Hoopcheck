-- REVIEW / ROLLBACK ONLY. The approved exact identity is the only possible exception.
-- Separate operator transaction may persist this empty gate after review and exact rollback.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user <> 'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR to_regclass('hoopcheck_deletion_private.production_ordinary_fixture_setup') IS NOT NULL
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR hoopcheck_deletion_private.production_fixture_open()
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit)
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 OR EXISTS(SELECT FROM auth.users WHERE email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.handle_new_user()'::regprocedure
  AND md5(p.prosrc)='b3284b5581cb69936edb4007076c07cc' AND p.proowner='postgres'::regrole
  AND p.prosecdef AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='auth.users'::regclass AND t.tgname='on_auth_user_created' AND t.tgfoid='public.handle_new_user()'::regprocedure AND t.tgenabled='O' AND NOT t.tgisinternal)
 THEN RAISE EXCEPTION 'Exact production synthetic setup preimage held'; END IF;
END $pre$;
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
    OR EXISTS(SELECT FROM auth.users WHERE email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev')
   THEN RAISE EXCEPTION 'Synthetic setup issuance held'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.consumed_owner IS NOT NULL OR NEW.consumed_owner IS NULL OR NEW.consumed_at IS NULL
 OR (NEW.singleton,NEW.fixture_id,NEW.run_id,NEW.run_sha,NEW.approved_sha256,NEW.issued_at,NEW.expires_at)
  IS DISTINCT FROM (OLD.singleton,OLD.fixture_id,OLD.run_id,OLD.run_sha,OLD.approved_sha256,OLD.issued_at,OLD.expires_at)
 OR NEW.consumed_at>clock_timestamp() OR OLD.expires_at<=clock_timestamp()
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=NEW.consumed_owner
   AND u.email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev'
   AND u.raw_app_meta_data->>'d5_production_fixture'=OLD.fixture_id::text
   AND u.raw_app_meta_data->>'d5_setup_run'=OLD.run_id AND u.raw_app_meta_data->>'d5_setup_sha'=OLD.run_sha
   AND u.raw_app_meta_data->>'provider'='email' AND u.role='authenticated')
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
  -- Server-owned app_metadata, exact address, one expiring protected-run permit.
  -- Client-writable metadata never authorizes skipping ordinary onboarding.
  if new.email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev'
   and new.raw_app_meta_data->>'d5_production_fixture'='7d189404-6628-4981-9c6a-b69ef8e03880' then
    if new.raw_app_meta_data->>'provider' is distinct from 'email'
     or new.role is distinct from 'authenticated'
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
       and fixture_id::text=new.raw_app_meta_data->>'d5_production_fixture'
       and run_id=new.raw_app_meta_data->>'d5_setup_run' and run_sha=new.raw_app_meta_data->>'d5_setup_sha';
    if not found then raise exception 'Synthetic setup permit absent, expired or consumed'; end if;
    return new;
  end if;
  if new.raw_app_meta_data->>'provider' is distinct from 'google' and new.raw_app_meta_data->>'provider' is distinct from 'apple' then
    perform private.create_signup_profile(new.id, new.email, new.raw_user_meta_data);
  end if;
  return new;
end;
$function$;
DO $post$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_fixture_setup)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit)
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role'))r(role)
  WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.production_ordinary_fixture_setup','SELECT,INSERT,UPDATE,DELETE')
     OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_ordinary_fixture_setup_guard()','EXECUTE'))
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.handle_new_user()'::regprocedure
  AND p.proowner='postgres'::regrole AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 THEN RAISE EXCEPTION 'Dormant synthetic setup postimage held'; END IF;
END $post$;
ROLLBACK;

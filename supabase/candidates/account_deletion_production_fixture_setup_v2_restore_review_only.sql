-- REVIEW / ROLLBACK ONLY. Restore original production onboarding immediately
-- after the exact gate has been consumed, or after an unconsumed gate expires.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user<>'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR hoopcheck_deletion_private.production_fixture_open()
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.handle_new_user()'::regprocedure
   AND md5(p.prosrc)='22cc5ba7390109ffb732cbe37ba29b76' AND p.proowner='postgres'::regrole AND p.prosecdef
   AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='auth.users'::regclass AND t.tgname='production_ordinary_fixture_final_guard' AND t.tgdeferrable AND t.tginitdeferred AND t.tgfoid='hoopcheck_deletion_private.production_ordinary_fixture_final_guard()'::regprocedure)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_fixture_setup s WHERE singleton
   AND ((s.consumed_owner IS NOT NULL AND EXISTS(SELECT FROM auth.users u WHERE u.id=s.consumed_owner
    AND u.email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev'
    AND u.raw_app_meta_data->>'d5_production_fixture'=s.fixture_id::text))
    OR (s.consumed_owner IS NULL AND s.expires_at<=clock_timestamp()
      AND NOT EXISTS(SELECT FROM auth.users WHERE email='delivered+7d189404-6628-4981-9c6a-b69ef8e03880@resend.dev'))))
 THEN RAISE EXCEPTION 'Exact fixture setup restoration held'; END IF;
END $pre$;
DROP TRIGGER production_ordinary_fixture_final_guard ON auth.users;
DROP FUNCTION hoopcheck_deletion_private.production_ordinary_fixture_final_guard();
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.raw_app_meta_data->>'provider' is distinct from 'google' and new.raw_app_meta_data->>'provider' is distinct from 'apple' then
    perform private.create_signup_profile(new.id, new.email, new.raw_user_meta_data);
  end if;
  return new;
end;
$function$;
DO $post$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.handle_new_user()'::regprocedure
   AND md5(p.prosrc)='b3284b5581cb69936edb4007076c07cc' AND p.proowner='postgres'::regrole AND p.prosecdef
   AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 THEN RAISE EXCEPTION 'Original signup trigger restoration held'; END IF;
END $post$;
ROLLBACK;

-- Exact Test-only, source candidate, rollback-only. No new table grants, no
-- user creation, lease, enrollment or activation. Preserve ordinary callers.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='20s';
-- The registry is owned by a NOLOGIN/NOBYPASSRLS broker; postgres has SET
-- membership, not inherited write/lock rights. Use only that owner for locks.
DO $lock_owner_preflight$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT oid FROM pg_database WHERE datname=current_database())<>5
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_broker' AND NOT rolcanlogin AND NOT rolbypassrls)
 OR NOT pg_has_role(current_user,'hoopcheck_app_review_broker','SET')
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='hoopcheck_app_review_private' AND c.relname IN ('settings','subjects','enrollments','resources','sessions','lease_keys','apple_operations')
     AND c.relkind='r' AND c.relowner='hoopcheck_app_review_broker'::regrole)<>7
 THEN RAISE EXCEPTION 'Exact App Review registry lock owner held'; END IF;
END $lock_owner_preflight$;
SET LOCAL ROLE hoopcheck_app_review_broker;
LOCK TABLE hoopcheck_app_review_private.settings,hoopcheck_app_review_private.subjects,
 hoopcheck_app_review_private.enrollments,hoopcheck_app_review_private.resources,hoopcheck_app_review_private.sessions,
 hoopcheck_app_review_private.lease_keys,hoopcheck_app_review_private.apple_operations IN SHARE ROW EXCLUSIVE MODE NOWAIT;
RESET ROLE;
DO $preflight$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT oid FROM pg_database WHERE datname=current_database())<>5
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 OR to_regprocedure('public.app_review_own_profile_read()') IS NOT NULL
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.require_mfa_and_deletion_access()')) IS DISTINCT FROM 'a3edfdd8fa5b8398d0aed65cbd094f34'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_own_billing_read(text)')) IS DISTINCT FROM '60591cdc8e0a5ce5fb6cdd8307610b8a'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_resource_authorized(text,uuid,uuid)')) IS DISTINCT FROM 'daa613db85fe92f8360d4f45ef4dc059'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_is_subject()')) IS DISTINCT FROM '80536f0aa322db547e0447a57d3fd7cc'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.get_own_profile()')) IS DISTINCT FROM '8a49b88051237887f2049e16feaf732b'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.own_profile()')) IS DISTINCT FROM '8e561e3b249c54f5a53f511b760b5421'
 OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.get_own_profile()') AND NOT p.prosecdef
  AND p.proowner='postgres'::regrole AND p.prorettype='jsonb'::regtype AND NOT p.proretset
  AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_security.own_profile()') AND p.prosecdef
  AND p.proowner='postgres'::regrole AND p.prorettype='jsonb'::regtype AND NOT p.proretset
  AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.app_review_resource_authorized(text,uuid,uuid)')
  AND p.prosecdef AND p.proowner='hoopcheck_app_review_broker'::regrole
  AND p.proacl::text='{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}')
 OR NOT EXISTS(SELECT 1 FROM pg_db_role_setting s JOIN pg_roles role_row ON role_row.oid=s.setrole
   WHERE role_row.rolname='authenticator' AND s.setdatabase=0 AND
   'pgrst.db_pre_request=hoopcheck_security.require_mfa_and_deletion_access'=ANY(s.setconfig))
 OR (SELECT count(*) FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v WHERE split_part(v,'=',1)='pgrst.db_pre_request')<>1
 THEN RAISE EXCEPTION 'Exact App Review own profile preimage held'; END IF;
END $preflight$;

-- Existing own-only helper is not exposed directly to the review subject.
-- No target, arbitrary column, filter, resource selection, or raw relation.
-- Reproject only existing profile editor/display/language fields, no images,
-- moderation notes/staff IDs, external links, private peer data, or credentials.
CREATE FUNCTION public.app_review_own_profile_read()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $body$
DECLARE owner uuid:=auth.uid(); snapshot jsonb; projection jsonb;
BEGIN
 IF current_user<>'authenticated' OR owner IS NULL
 OR public.app_review_is_subject() IS DISTINCT FROM true
 OR public.app_review_resource_authorized('own-profile',owner,owner) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 snapshot:=public.get_own_profile();
 IF snapshot IS NULL OR jsonb_typeof(snapshot)<>'object' OR snapshot->>'id' IS DISTINCT FROM owner::text
 OR snapshot->>'account_type' IS DISTINCT FROM 'player'
 OR coalesce(snapshot->>'moderation_status','') IN ('suspended','banned','removed')
 OR public.app_review_resource_authorized('own-profile',owner,owner) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_object_agg(e.key,e.value) INTO projection FROM jsonb_each(snapshot) e
 WHERE e.key=ANY(ARRAY['id','account_type','display_name','bio','username','first_name','last_name',
  'years_pro','country','current_country','current_country_public','position','height','free_agent','current_team',
  'profile_visibility','hometown','nationality','interests','favorite_leagues','favorite_teams',
  'experience_summary','player_verified','player_verified_at','preferred_language']::text[])
 AND jsonb_typeof(e.value) IN ('string','number','boolean','null');
 RETURN projection;
END $body$;
REVOKE ALL ON FUNCTION public.app_review_own_profile_read() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_own_profile_read() TO authenticated;

CREATE OR REPLACE FUNCTION hoopcheck_security.require_mfa_and_deletion_access()
RETURNS void LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE request_headers jsonb;
BEGIN
 PERFORM hoopcheck_security.require_mfa();
 IF auth.jwt()->>'role'='authenticated' THEN
  IF NOT hoopcheck_deletion_private.active_caller_session() THEN
   RAISE EXCEPTION 'Account session is unavailable' USING ERRCODE='42501';
  END IF;
  IF public.app_review_is_subject() THEN
   request_headers:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
   IF current_setting('request.method',true) IS DISTINCT FROM 'POST'
    OR coalesce(request_headers->>'accept-profile','public')<>'public'
    OR coalesce(request_headers->>'content-profile','public')<>'public'
    OR coalesce(current_setting('request.path',true),'') NOT IN (
     '/rpc/confirm_active_account_session','/rpc/get_current_user_admin_role',
     '/rpc/app_review_bind_session_lease','/rpc/app_review_has_session_lease',
     '/rpc/app_review_begin_apple_operation','/rpc/app_review_commit_apple_operation',
     '/rpc/app_review_own_billing_read','/rpc/app_review_own_profile_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $function$;

DO $postimage$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='public.app_review_own_profile_read()'::regprocedure
   AND NOT p.prosecdef AND NOT p.proretset AND p.prorettype='jsonb'::regtype
   AND p.proconfig=ARRAY['search_path=""'] AND p.proowner='postgres'::regrole
   AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE p.proname='app_review_own_profile_read' AND has_schema_privilege('authenticated',n.oid,'USAGE')
  AND has_function_privilege('authenticated',p.oid,'EXECUTE'))<>1
 OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='hoopcheck_security.require_mfa_and_deletion_access()'::regprocedure
   AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""']
   AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'
   AND p.prosrc=$expected_hook$
DECLARE request_headers jsonb;
BEGIN
 PERFORM hoopcheck_security.require_mfa();
 IF auth.jwt()->>'role'='authenticated' THEN
  IF NOT hoopcheck_deletion_private.active_caller_session() THEN
   RAISE EXCEPTION 'Account session is unavailable' USING ERRCODE='42501';
  END IF;
  IF public.app_review_is_subject() THEN
   request_headers:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
   IF current_setting('request.method',true) IS DISTINCT FROM 'POST'
    OR coalesce(request_headers->>'accept-profile','public')<>'public'
    OR coalesce(request_headers->>'content-profile','public')<>'public'
    OR coalesce(current_setting('request.path',true),'') NOT IN (
     '/rpc/confirm_active_account_session','/rpc/get_current_user_admin_role',
     '/rpc/app_review_bind_session_lease','/rpc/app_review_has_session_lease',
     '/rpc/app_review_begin_apple_operation','/rpc/app_review_commit_apple_operation',
     '/rpc/app_review_own_billing_read','/rpc/app_review_own_profile_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $expected_hook$)
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.get_own_profile()')) IS DISTINCT FROM '8a49b88051237887f2049e16feaf732b'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.own_profile()')) IS DISTINCT FROM '8e561e3b249c54f5a53f511b760b5421'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_own_billing_read(text)')) IS DISTINCT FROM '60591cdc8e0a5ce5fb6cdd8307610b8a'
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 THEN RAISE EXCEPTION 'App Review own profile postimage held'; END IF;
END $postimage$;
ROLLBACK;

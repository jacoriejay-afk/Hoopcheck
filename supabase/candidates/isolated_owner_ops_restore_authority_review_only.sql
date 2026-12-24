-- REVIEW ONLY: after isolated Owner HQ permit closed and exact cleanup independently verified.
-- External operator must pin Test oibsppyngtbfaitlxlvl; never apply in production.
BEGIN;
DO $restore_guard$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_owner_qa_private.once r WHERE r.singleton AND r.project_ref='oibsppyngtbfaitlxlvl' AND r.state='closed' AND r.stopped_at IS NOT NULL AND r.user_id IS NOT NULL
 AND NOT EXISTS(SELECT FROM auth.users WHERE id=r.user_id)
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id=r.user_id)
 AND NOT EXISTS(SELECT FROM auth.identities WHERE user_id=r.user_id)
 AND NOT EXISTS(SELECT FROM auth.mfa_factors WHERE user_id=r.user_id)
 AND NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id=r.user_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_security.owner_accounts)
 AND NOT EXISTS(SELECT FROM cron.job WHERE jobid=r.expiry_job_id OR jobname='hc-owner-qa-expiry-'||r.permit_id::text)
 AND hoopcheck_owner_qa_private.no_business_reference(r.user_id)
 AND hoopcheck_owner_qa_private.dark())
 OR NOT EXISTS(SELECT FROM hoopcheck_owner_qa_private.guard_snapshot g WHERE g.singleton
 AND g.admin_digest=md5(pg_get_functiondef('public.get_current_user_admin_role()'::regprocedure))
 AND g.session_digest=md5(pg_get_functiondef('public.confirm_active_account_session()'::regprocedure))
 AND g.owner_digest=md5(pg_get_functiondef('hoopcheck_security.is_approved_owner()'::regprocedure))
 AND g.helper_digest=md5(pg_get_functiondef('public.hc_owner_qa_authority_live()'::regprocedure)))
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.get_current_user_admin_role()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.confirm_active_account_session()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='hoopcheck_security.is_approved_owner()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.is_approved_claim_owner()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='admin_roles' AND policyname='owner_qa_temporary_authority' AND permissive='RESTRICTIVE' AND roles=ARRAY['authenticated'::name] AND cmd='SELECT' AND qual='hc_owner_qa_authority_live()')
 THEN RAISE EXCEPTION 'Owner QA exact restore held'; END IF;
END $restore_guard$;
DROP POLICY owner_qa_temporary_authority ON public.admin_roles;
CREATE OR REPLACE FUNCTION public.get_current_user_admin_role()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select trim(lower(role))
  from public.admin_roles
  where user_id=(select auth.uid())
    and trim(lower(role)) in ('admin','moderator')
  order by case when trim(lower(role))='admin' then 0 else 1 end
  limit 1;
$function$;
CREATE OR REPLACE FUNCTION public.confirm_active_account_session()
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 SELECT hoopcheck_deletion_private.active_caller_session()
$function$;
CREATE OR REPLACE FUNCTION hoopcheck_security.is_approved_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from hoopcheck_security.owner_accounts o where o.user_id=(select auth.uid())) $function$;
DROP FUNCTION public.hc_owner_qa_authority_live();
REVOKE ALL ON FUNCTION public.hc_owner_ops_qa_step(text,uuid,text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $verify$ BEGIN
 IF md5(pg_get_functiondef('public.get_current_user_admin_role()'::regprocedure)) IS DISTINCT FROM '852fc7b7151ab5ea082585709f20a249'
 OR md5(pg_get_functiondef('public.confirm_active_account_session()'::regprocedure)) IS DISTINCT FROM 'd6f85c8c11635218e426131638268f52'
 OR md5(pg_get_functiondef('hoopcheck_security.is_approved_owner()'::regprocedure)) IS DISTINCT FROM '269ef43c8e13e9f8d5134dbcd0fa7d6c'
 OR md5(pg_get_functiondef('public.is_approved_claim_owner()'::regprocedure)) IS DISTINCT FROM '88b68d6ef6326fcc8f28510501679da3'
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.get_current_user_admin_role()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.confirm_active_account_session()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='hoopcheck_security.is_approved_owner()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.is_approved_claim_owner()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='admin_roles' AND policyname='owner_qa_temporary_authority')
 OR to_regprocedure('public.hc_owner_qa_authority_live()') IS NOT NULL
 OR has_function_privilege('authenticated','public.hc_owner_ops_qa_step(text,uuid,text,text,text,uuid)','EXECUTE')
 OR has_function_privilege('service_role','public.hc_owner_ops_qa_step(text,uuid,text,text,text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Owner QA original authority hash restore held'; END IF;
END $verify$;
ROLLBACK;

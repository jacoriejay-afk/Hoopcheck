-- Exact isolated Test only; source candidate, rollback-only. No enrollment,
-- provider, production write, runtime readiness or deployment authorization.
-- Prevent PostgREST embedding through raw relation endpoints: an enrolled or
-- retired reviewer is restricted to scalar, explicitly reviewed RPCs.
-- Storage, Realtime, Auth, and other feature scopes remain independently held.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='35s';
DO $preflight$
DECLARE r record;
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
 OR to_regprocedure('public.app_review_own_billing_read(text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Isolated App Review boundary preimage mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_db_role_setting s JOIN pg_roles role_row ON role_row.oid=s.setrole
  WHERE role_row.rolname='authenticator' AND s.setdatabase=0
  AND 'pgrst.db_pre_request=hoopcheck_security.require_mfa_and_deletion_access'=ANY(s.setconfig))
 OR (SELECT count(*) FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v
  WHERE split_part(v,'=',1)='pgrst.db_pre_request')<>1
 THEN RAISE EXCEPTION 'Existing PostgREST hook wiring drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='hoopcheck_security.require_mfa_and_deletion_access()'::regprocedure
  AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""']
  AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'
  AND md5(pg_get_functiondef(p.oid))='ab9e4dc1cc9bfc40a5a1556ae5fa6789')
 THEN RAISE EXCEPTION 'Existing MFA/deletion hook drift'; END IF;
 FOR r IN SELECT * FROM (VALUES
 ('public.confirm_active_account_session()','d6f85c8c11635218e426131638268f52'),
 ('public.get_current_user_admin_role()','852fc7b7151ab5ea082585709f20a249'),
 ('public.app_review_is_subject()','80536f0aa322db547e0447a57d3fd7cc'),
 ('public.app_review_resource_authorized(text,uuid,uuid)','daa613db85fe92f8360d4f45ef4dc059'),
 ('public.app_review_bind_session_lease(text)','5057a3805da416b7986947834a260ec7'),
 ('public.app_review_has_session_lease(text,bigint)','00cb1e77117c81977efb1de523930545'),
 ('public.app_review_begin_apple_operation(uuid,text,text,bigint)','abe50974102e9d10193a425ee55b7291'),
 ('public.app_review_commit_apple_operation(uuid,text,text)','f00422d625c1f0434a30f6bc9cf45129')
 ) v(signature,hash)
 LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.signature)
  AND NOT p.proretset AND p.prorettype IN ('boolean'::regtype,'text'::regtype,'jsonb'::regtype)
  AND has_function_privilege('authenticated',p.oid,'EXECUTE')
  AND md5(pg_get_functiondef(p.oid))=r.hash)
 THEN RAISE EXCEPTION 'Existing review scalar RPC drift: %',r.signature; END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE p.proname IN ('confirm_active_account_session','get_current_user_admin_role',
  'app_review_bind_session_lease','app_review_has_session_lease','app_review_begin_apple_operation',
  'app_review_commit_apple_operation','app_review_own_billing_read')
  AND has_schema_privilege('authenticated',n.oid,'USAGE') AND has_function_privilege('authenticated',p.oid,'EXECUTE'))<>6
 THEN RAISE EXCEPTION 'Review RPC overload or accessible schema drift'; END IF;
 IF (SELECT count(*) FROM pg_policy p JOIN pg_class c ON p.polrelid=c.oid
  JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
  AND c.relname IN ('profiles','subscriptions','apple_billing_config','apple_memberships','play_billing_config','play_memberships')
  AND p.polname IN ('app_review_resource_read','app_review_direct_insert_hold','app_review_direct_update_hold','app_review_direct_delete_hold')
  AND NOT p.polpermissive)<>24 THEN RAISE EXCEPTION 'Existing resource overlay drift'; END IF;
 FOR r IN SELECT * FROM (VALUES
 ('account_deletion_requests','r',true,false,'',NULL,'5f6f8b552e41d5721e63ff503aa0be5a','cbfcc8de2074bd6cb51f668d5ec10865'),
 ('apple_billing_config','r',true,false,'',NULL,'3242aca7148704116cac2928b8796b06','cecc4e3dd5c3bc3838890c4bf3f5b3de'),
 ('apple_memberships','r',true,false,'',NULL,'dbefea89700605eca9c7b8115a435239','d4c959c1da59d00708593862a67aa7fc'),
 ('membership_entitlements','v',false,false,'{security_invoker=true}','d42e3ff7ef6ffab8c3eab2e32f3a5716','d41d8cd98f00b204e9800998ecf8427e','b2ef7a321620b933048516ce9059a294'),
 ('membership_sources','v',false,false,'{security_invoker=true}','1e7ad8ca5cb944c4281ecd0ac7d132ef','d41d8cd98f00b204e9800998ecf8427e','b2ef7a321620b933048516ce9059a294'),
 ('play_billing_config','r',true,true,'',NULL,'74f3cb207f0fe3338dfd61b234ed0eee','cecc4e3dd5c3bc3838890c4bf3f5b3de'),
 ('play_memberships','r',true,true,'',NULL,'9e401a27e9051d1e93976c283f4e6d4c','8fdbe890165f25e2c52beb30a131ec81'),
 ('profiles','r',true,false,'',NULL,'6fdc9aa8b18b57c3b892624976bbc51f','2fbafaf391955e23dec700ce4eec30a1'),
 ('subscriptions','r',true,false,'',NULL,'5704ee647cc4d7e5037c9dd2ae9726ef','5aabfdfc4824e2c198a8cbf14605e282')
 ) v(name,kind,rls,forced,options,view_hash,policy_hash,select_hash)
 LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname=r.name AND c.relkind::text=r.kind
 AND c.relrowsecurity=r.rls AND c.relforcerowsecurity=r.forced AND coalesce(c.reloptions::text,'')=r.options
 AND (CASE WHEN c.relkind='v' THEN md5(pg_get_viewdef(c.oid)) END) IS NOT DISTINCT FROM r.view_hash
 AND md5(coalesce((SELECT string_agg(concat_ws('|',p.polname,p.polcmd,p.polpermissive,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)),';' ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid),''))=r.policy_hash
 AND md5(coalesce((SELECT string_agg(a.attname::text,',' ORDER BY a.attname) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege('authenticated',c.oid,a.attnum,'SELECT')),''))=r.select_hash)
 THEN RAISE EXCEPTION 'Exact reviewer relation preimage drift: %',r.name; END IF;
 END LOOP;
END $preflight$;

-- A scalar JSON result cannot be used as a foreign-key table embedding.
-- No caller-supplied owner, arbitrary column, query, or relation. The routine
-- is an invoker: the exact existing RLS and column grants remain authoritative.
CREATE FUNCTION public.app_review_own_billing_read(p_kind text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $body$
DECLARE uid uuid:=auth.uid(); result jsonb;
BEGIN
 IF current_user<>'authenticated' OR uid IS NULL
 OR public.app_review_is_subject() IS DISTINCT FROM true
 OR public.app_review_resource_authorized(
  CASE WHEN p_kind='profile' THEN 'own-profile' ELSE 'own-membership' END,uid,uid) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 CASE p_kind
 WHEN 'profile' THEN
  SELECT (SELECT jsonb_build_object('account_type',p.account_type,'display_name',p.display_name,
   'player_verified',p.player_verified,'moderation_status',p.moderation_status)
   FROM public.profiles p WHERE p.id=uid) INTO result;
 WHEN 'membership' THEN
  SELECT (SELECT jsonb_build_object('plan',m.plan,'status',m.status,'access_status',m.access_status,
   'current_period_end',m.current_period_end,'cancel_at_period_end',m.cancel_at_period_end,
   'billing_interval',m.billing_interval,'provider',m.provider)
   FROM public.membership_entitlements m WHERE m.user_id=uid) INTO result;
 WHEN 'config' THEN
  SELECT (SELECT jsonb_build_object('enabled',c.enabled,'environment',c.environment)
   FROM public.apple_billing_config c WHERE c.singleton) INTO result;
 WHEN 'deletion' THEN
  SELECT (SELECT jsonb_build_object('status',d.status) FROM public.account_deletion_requests d
   WHERE d.user_id=uid AND d.status IN ('pending','processing','failed') LIMIT 1) INTO result;
 WHEN 'stripe' THEN
  -- Synthetic reviewer accounts must never carry a real Stripe relationship.
  -- Fail closed instead of hiding historical identifiers or fabricating
  -- a clear trial history; preserve the existing fields only when unbound.
  IF EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.user_id=uid
    AND (s.stripe_subscription_id IS NOT NULL OR s.stripe_customer_id IS NOT NULL))
  THEN RAISE EXCEPTION 'Existing Stripe relationship requires independent review' USING ERRCODE='42501'; END IF;
  SELECT (SELECT jsonb_build_object('plan',s.plan,'status',s.status,'access_status',s.access_status,
   'current_period_end',s.current_period_end,'stripe_subscription_id',s.stripe_subscription_id,
   'stripe_customer_id',s.stripe_customer_id) FROM public.subscriptions s WHERE s.user_id=uid) INTO result;
 ELSE RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501';
 END CASE;
 RETURN result;
END $body$;
REVOKE ALL ON FUNCTION public.app_review_own_billing_read(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_own_billing_read(text) TO authenticated;

-- Preserve exact existing ordinary checks before the new reviewer boundary.
-- The auth-verified role and subject tombstone, not a client header, determine
-- applicability. Missing/malformed path, method or alternate schema denies.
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
     '/rpc/app_review_own_billing_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $function$;
DO $postimage$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='public.app_review_own_billing_read(text)'::regprocedure
   AND NOT p.prosecdef AND NOT p.proretset AND p.prorettype='jsonb'::regtype
   AND p.proconfig=ARRAY['search_path=""'] AND p.proowner='postgres'::regrole)
 OR NOT has_function_privilege('authenticated','public.app_review_own_billing_read(text)','EXECUTE')
 OR has_function_privilege('anon','public.app_review_own_billing_read(text)','EXECUTE')
 OR has_function_privilege('service_role','public.app_review_own_billing_read(text)','EXECUTE')
 OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='hoopcheck_security.require_mfa_and_deletion_access()'::regprocedure
   AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""']
   AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 THEN RAISE EXCEPTION 'Review boundary final invariant failed'; END IF;
END $postimage$;
-- No enrolled actor is created during rehearsal; real signed HTTP proof and
-- separate Storage/Realtime/feature scope are required before enrollment.
ROLLBACK;

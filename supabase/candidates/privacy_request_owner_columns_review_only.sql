-- Review-only exact production privacy-request owner-column correction.
-- Install only with matching admin RPC client under separately approved rollout.
BEGIN;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR to_regprocedure('public.admin_list_privacy_requests(text)') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.privacy_requests') AND c.relrowsecurity AND NOT c.relforcerowsecurity AND pg_get_userbyid(c.relowner)='postgres'
   AND c.relacl::text='{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=r/postgres}')
 OR (SELECT count(*) FROM pg_attribute a WHERE a.attrelid='public.privacy_requests'::regclass AND a.attnum>0 AND NOT a.attisdropped)<>10
 OR EXISTS(SELECT 1 FROM (VALUES ('id','uuid',NULL),('requester_id','uuid','{authenticated=a/postgres}'),('request_type','text','{authenticated=a/postgres}'),('details','text','{authenticated=a/postgres}'),('status','text','{authenticated=w/postgres}'),('admin_notes','text','{authenticated=w/postgres}'),('assigned_to','uuid','{authenticated=w/postgres}'),('created_at','timestamp with time zone',NULL),('updated_at','timestamp with time zone','{authenticated=w/postgres}'),('completed_at','timestamp with time zone','{authenticated=w/postgres}')) x(name,typ,acl)
 WHERE NOT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid='public.privacy_requests'::regclass AND a.attname=x.name AND a.atttypid::regtype::text=x.typ AND a.attacl::text IS NOT DISTINCT FROM x.acl))
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='privacy_requests')<>5
 OR EXISTS(SELECT 1 FROM (VALUES
 ('hoopcheck_deletion_freeze','ALL','RESTRICTIVE','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
 ('hoopcheck_opted_in_mfa','ALL','RESTRICTIVE','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)'),
 ('privacy request admin update','UPDATE','PERMISSIVE','is_current_user_admin_or_moderator()','is_current_user_admin_or_moderator()'),
 ('privacy request owner create','INSERT','PERMISSIVE',NULL,'(requester_id = ( SELECT auth.uid() AS uid))'),
 ('privacy request owner read','SELECT','PERMISSIVE','((requester_id = ( SELECT auth.uid() AS uid)) OR is_current_user_admin_or_moderator())',NULL)
 ) x(name,cmd,permissive,qual,check_expr)
 WHERE NOT EXISTS(SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename='privacy_requests' AND p.policyname=x.name AND p.cmd=x.cmd AND p.permissive=x.permissive AND p.roles=ARRAY['authenticated']::name[] AND p.qual IS NOT DISTINCT FROM x.qual AND p.with_check IS NOT DISTINCT FROM x.check_expr))
 OR NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.admin_roles') AND c.relrowsecurity AND NOT c.relforcerowsecurity AND pg_get_userbyid(c.relowner)='postgres' AND c.relacl::text='{postgres=arwdDxtm/postgres,anon=m/postgres,authenticated=rm/postgres,service_role=arwdDxtm/postgres}')
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='admin_roles')<>3
 OR EXISTS(SELECT 1 FROM (VALUES
 ('admin_roles_own_read','SELECT','PERMISSIVE','(user_id = ( SELECT auth.uid() AS uid))',NULL),
 ('hoopcheck_deletion_freeze','ALL','RESTRICTIVE','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
 ('hoopcheck_opted_in_mfa','ALL','RESTRICTIVE','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)')
 ) x(name,cmd,permissive,qual,check_expr)
 WHERE NOT EXISTS(SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename='admin_roles' AND p.policyname=x.name AND p.cmd=x.cmd AND p.permissive=x.permissive AND p.roles=ARRAY['authenticated']::name[] AND p.qual IS NOT DISTINCT FROM x.qual AND p.with_check IS NOT DISTINCT FROM x.check_expr))
 OR EXISTS(SELECT 1 FROM (VALUES
 ('public.is_current_user_admin_or_moderator()','4938dd42b4fc0837becc369fff266a01',false,ARRAY['search_path=public, pg_catalog']),
 ('hoopcheck_security.mfa_satisfied()','a33b1ec1ad58e5d6539e8ba490b1392e',true,ARRAY['search_path=""']),
 ('hoopcheck_deletion_private.active_caller_session()','1361ba8ef698c8941d96aafaa067a4e0',true,ARRAY['search_path=""'])
 ) x(sig,hash,definer,config) WHERE NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(x.sig) AND md5(p.prosrc)=x.hash AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=x.definer AND p.provolatile='s' AND p.proconfig=x.config))
 THEN RAISE EXCEPTION 'Privacy request owner-column prerequisite drift'; END IF;
END $guard$;
CREATE FUNCTION public.admin_list_privacy_requests(p_filter text)
RETURNS TABLE(id uuid,requester_id uuid,request_type text,details text,status text,admin_notes text,assigned_to uuid,created_at timestamptz,updated_at timestamptz,completed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $f$
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR auth.jwt()->>'aal' IS DISTINCT FROM 'aal2'
 OR hoopcheck_deletion_private.active_caller_session() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR public.is_current_user_admin_or_moderator() IS DISTINCT FROM true
 OR p_filter IS NULL OR p_filter NOT IN ('active','all','completed')
 THEN RAISE EXCEPTION 'Privacy request staff access unavailable' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT r.id,r.requester_id,r.request_type,r.details,r.status,r.admin_notes,r.assigned_to,r.created_at,r.updated_at,r.completed_at
 FROM public.privacy_requests r WHERE p_filter='all' OR
 (p_filter='active' AND r.status IN ('open','in_progress','waiting_on_user')) OR
 (p_filter='completed' AND r.status IN ('completed','denied'))
 ORDER BY r.created_at DESC,r.id DESC LIMIT 300;
END $f$;
REVOKE ALL ON FUNCTION public.admin_list_privacy_requests(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_privacy_requests(text) TO authenticated;
REVOKE SELECT ON TABLE public.privacy_requests FROM authenticated;
-- Exact owner projection plus updated_at for existing admin optimistic UPDATE.
GRANT SELECT(id,requester_id,request_type,details,status,created_at,updated_at) ON public.privacy_requests TO authenticated;
ROLLBACK;

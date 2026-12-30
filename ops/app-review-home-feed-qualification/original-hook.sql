CREATE OR REPLACE FUNCTION hoopcheck_security.require_mfa_and_deletion_access()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
     '/rpc/app_review_own_billing_read','/rpc/app_review_own_profile_read','/rpc/app_review_directory_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $function$

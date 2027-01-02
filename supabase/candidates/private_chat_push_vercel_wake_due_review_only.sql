-- REVIEW ONLY. Not a migration or activation. No network request or cron.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF current_user <> 'postgres' OR current_database() <> 'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR to_regprocedure('public.private_chat_push_wake_due()') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_push_private.eligible(uuid,uuid,uuid)')
  AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""']
  AND p.proacl::text='{postgres=X/postgres}' AND md5(pg_get_functiondef(p.oid))='d8f165bcf2340aaabffb3b7c66609a0f')
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM cron.job WHERE jobname LIKE 'hoopcheck-private-chat-push-edge-%'
  OR command ILIKE '%/functions/v1/private-chat-push-scheduler%')
 THEN RAISE EXCEPTION 'Exact dormant wake scope held'; END IF;
END $guard$;
CREATE FUNCTION public.private_chat_push_wake_due() RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $due$
DECLARE send_due boolean; receipt_due boolean;
BEGIN
 IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 THEN RAISE EXCEPTION 'Wake unavailable' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.deliveries d WHERE
   (d.state IN ('queued','retry') AND d.attempts<3 AND d.next_attempt<=clock_timestamp()
    AND hoopcheck_push_private.eligible(d.notice_id,d.device_id,d.device_revision))
   OR (d.state='leased' AND d.lease_until<=clock_timestamp()))
 INTO send_due;
 SELECT EXISTS(SELECT FROM hoopcheck_push_private.provider_tickets WHERE
  (state='pending' AND next_check<=clock_timestamp()) OR (state='leased' AND lease_until<=clock_timestamp()))
 INTO receipt_due;
 RETURN CASE WHEN send_due AND receipt_due THEN 'both' WHEN send_due THEN 'send'
 WHEN receipt_due THEN 'receipt' ELSE 'none' END;
END $due$;
REVOKE ALL ON FUNCTION public.private_chat_push_wake_due() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.private_chat_push_wake_due() TO service_role;
DO $acl$
BEGIN
 IF has_function_privilege('anon','public.private_chat_push_wake_due()','EXECUTE')
 OR has_function_privilege('authenticated','public.private_chat_push_wake_due()','EXECUTE')
 OR NOT has_function_privilege('service_role','public.private_chat_push_wake_due()','EXECUTE')
 THEN RAISE EXCEPTION 'Wake ACL held'; END IF;
END $acl$;
ROLLBACK;

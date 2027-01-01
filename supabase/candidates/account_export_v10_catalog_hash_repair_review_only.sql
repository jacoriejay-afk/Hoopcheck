-- REVIEW ONLY. Align the V10 Test catalog fence with the sponsor projection repair.
-- The original fence remains strict. Production and service-role grants stay unchanged.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_v10_qualification_private.dark_catalog(boolean)'::regprocedure) IS DISTINCT FROM 'c9179aa86f653174bfe4bc8af9fdc491'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_export_private.account_records_v10_owned(text,uuid)'::regprocedure) IS DISTINCT FROM '5e7fdfd9b0293cf3d0e0458614f0eb9d'
 OR has_function_privilege('service_role','public.account_export_v10_qualification_once(uuid,bigint,text,text,uuid,uuid,uuid,uuid)','EXECUTE')
 OR EXISTS(SELECT FROM hoopcheck_v10_qualification_private.permit WHERE state IN('reserved','bound','worked','disarmed') OR (state='prepared' AND expires_at>now()))
 THEN RAISE EXCEPTION 'Exact Test catalog repair precondition held'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION hoopcheck_v10_qualification_private.dark_catalog(expect_v10 boolean)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 SELECT (SELECT system_identifier::text FROM pg_control_system())='7720368535670470033'
 AND EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled AND scope_version='owned-records-v5-comment-checks')
 AND EXISTS(SELECT FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton AND enabled=expect_v10)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='released')
 AND NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>'sealed')
 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.v5_qualification_permit WHERE state NOT IN('qualified','failed'))
 AND NOT EXISTS(SELECT FROM hoopcheck_v9_provision_private.provenance_recovery WHERE sealed_at IS NULL)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_qualification.permit)
 AND EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 AND NOT EXISTS(SELECT FROM (VALUES
 ('hoopcheck_export_private.work_one()','3d52973c14ea26f21610ffce2048fe57'),
 ('hoopcheck_export_private.account_records_v10_owned(text,uuid)','5e7fdfd9b0293cf3d0e0458614f0eb9d'),
 ('hoopcheck_export_private.private_chat_v10_owned(text,uuid)','6d177368b7785ac24bd2df683035ce95'),
 ('hoopcheck_export_private.owner_action(text,uuid,bigint)','81485c8022914260ed76c429b8cd5af1'),
 ('public.account_export_job(text,uuid,bigint)','59e21dab6b802e7b2c3e4b581ac7fe40'),
 ('public.account_export_job_v10(text,uuid,bigint,text)','b65b34df85cefb6c6885b54dd1757bb1')
 ) v(sig,h) WHERE NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure(v.sig) AND md5(prosrc)=v.h AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""']))
$function$;
DO $verify$ BEGIN
 IF NOT coalesce(hoopcheck_v10_qualification_private.dark_catalog(false),false)
 THEN RAISE EXCEPTION 'Corrected Test catalog fence held'; END IF;
END $verify$;
ROLLBACK;

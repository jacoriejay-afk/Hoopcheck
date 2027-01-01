-- REVIEW ONLY. Production-specific held registration/removal of the existing
-- private-chat-push Edge wake, NOT activation, deployment or qualification.
-- The held operation does not provision pg_net, Vault/Edge credentials, invoke
-- Expo, change a notification gate, or change the existing GitHub worker.
-- Review exact current catalog before separately authorized persistent action.
BEGIN;
SET LOCAL search_path=pg_catalog,public;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';

DO $held$
DECLARE
 -- Edit only after separately approved exact-source review. Neither option
 -- can enable a job; the outer transaction always ends ROLLBACK.
 operation constant text:='install-held';
 job_name constant text:='hoopcheck-private-chat-push-edge-production-v1';
 expected_command constant text:=$job$
 WITH bound AS MATERIALIZED (
  SELECT 1 WHERE current_user='postgres' AND current_database()='postgres'
    AND (SELECT system_identifier::text FROM pg_catalog.pg_control_system())='7690937582311211359'
 ), due AS MATERIALIZED (
  SELECT EXISTS (SELECT 1 FROM hoopcheck_push_private.config WHERE singleton AND enabled)
    -- Identical current eligibility as the existing worker claim. Expired
    -- leases must still wake the worker for uncertain-outcome reconciliation.
    AND EXISTS (SELECT 1 FROM hoopcheck_push_private.deliveries d WHERE
       (d.state IN ('queued','retry') AND d.attempts<3 AND d.next_attempt<=clock_timestamp()
        AND hoopcheck_push_private.eligible(d.notice_id,d.device_id,d.device_revision))
       OR (d.state='leased' AND d.lease_until<=clock_timestamp())) AS send_due,
    EXISTS (SELECT 1 FROM hoopcheck_push_private.provider_tickets WHERE (state='pending' AND next_check<=clock_timestamp()) OR (state='leased' AND lease_until<=clock_timestamp())) AS receipt_due
  FROM bound
 ), signing AS MATERIALIZED (
   SELECT floor(extract(epoch FROM clock_timestamp()))::bigint::text AS ts, decrypted_secret AS secret,
     CASE WHEN send_due AND receipt_due THEN 'both' WHEN send_due THEN 'send' ELSE 'receipt' END AS mode
   FROM vault.decrypted_secrets,due
   WHERE (send_due OR receipt_due) AND name='hoopcheck_push_scheduler_production_v1' AND decrypted_secret ~ '^[0-9a-f]{64}$'
 )
 SELECT net.http_post(
  url:='https://ucbdceaieyenljcwlhnj.supabase.co/functions/v1/private-chat-push-scheduler',
  headers:=jsonb_build_object('Content-Type','application/json','x-hoopcheck-timestamp',ts,'x-hoopcheck-mode',mode,
    'x-hoopcheck-signature',encode(extensions.hmac(convert_to('v1:ucbdceaieyenljcwlhnj:'||mode||':'||ts,'UTF8'),convert_to(secret,'UTF8'),'sha256'),'hex')),
  body:='{}'::jsonb,timeout_milliseconds:=50000)
 FROM signing;
$job$;
 existing cron.job%ROWTYPE;
 job_id bigint;
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR operation NOT IN('install-held','remove-held') THEN
  RAISE EXCEPTION 'Exact production scheduler scope held';
 END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(job_name,0)) THEN
  RAISE EXCEPTION 'Concurrent reviewed scheduler operation held';
 END IF;
 IF EXISTS(SELECT FROM cron.job j WHERE (j.jobname LIKE 'hoopcheck-private-chat-push-edge-%' OR j.command ILIKE '%/functions/v1/private-chat-push-scheduler%')
  AND j.jobname IS DISTINCT FROM job_name) THEN
  RAISE EXCEPTION 'Another Edge push scheduler exists; reconcile independently';
 END IF;
 SELECT * INTO existing FROM cron.job j WHERE j.jobname=job_name;
 IF operation='remove-held' THEN
  -- Stop the Edge runtime and disarm the exact job independently first.
  -- Unknown/active job, drift, or delivery/receipt lease means hold.
  IF NOT FOUND OR (SELECT count(*) FROM cron.job j WHERE j.jobname=job_name)<>1
  OR existing.active IS DISTINCT FROM false OR existing.command IS DISTINCT FROM expected_command
  OR existing.username IS DISTINCT FROM 'postgres' OR existing.database IS DISTINCT FROM 'postgres'
  OR existing.schedule IS DISTINCT FROM '* * * * *'
  OR EXISTS(SELECT FROM hoopcheck_push_private.deliveries WHERE state='leased')
  OR EXISTS(SELECT FROM hoopcheck_push_private.provider_tickets WHERE state='leased')
  THEN RAISE EXCEPTION 'Exact inactive scheduler removal held'; END IF;
  IF NOT coalesce(cron.unschedule(existing.jobid),false) THEN RAISE EXCEPTION 'Scheduler unschedule held'; END IF;
  IF EXISTS(SELECT FROM cron.job j WHERE j.jobname=job_name) THEN RAISE EXCEPTION 'Scheduler removal readback held'; END IF;
  RAISE NOTICE 'Exact inactive scheduler removal rehearsed';
  RETURN;
 END IF;

 IF FOUND THEN RAISE EXCEPTION 'Reviewed scheduler already exists; do not reinstall'; END IF;
 -- pg_net is not installed in the observed production catalog. Do not
 -- install or grant it here; separately review managed ACL and Data API scope.
 IF NOT EXISTS(SELECT FROM pg_extension WHERE extname='pg_net')
 OR NOT EXISTS(SELECT FROM pg_extension WHERE extname='pg_cron')
 OR NOT EXISTS(SELECT FROM pg_extension WHERE extname='pgcrypto')
 OR NOT EXISTS(SELECT FROM pg_extension WHERE extname='supabase_vault')
 OR to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NULL
 OR to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NULL
 OR EXISTS(SELECT FROM vault.secrets WHERE name='hoopcheck_push_scheduler_production_v1')
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoopcheck_push_private.deliveries WHERE state='leased')
 OR EXISTS(SELECT FROM hoopcheck_push_private.provider_tickets WHERE state='leased')
 THEN RAISE EXCEPTION 'Held production scheduler prerequisites changed'; END IF;

 -- Preserve exact existing worker behavior, including every live send and
 -- receipt claim/resolve/finish function. No function is replaced.
 IF EXISTS(SELECT FROM (VALUES
 ('hoopcheck_push_private.eligible(uuid,uuid,uuid)','d8f165bcf2340aaabffb3b7c66609a0f',false,'{postgres=X/postgres}'),
 ('public.claim_private_chat_push()','00517c654c95acca98d8d60c263f6b35',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.claim_private_chat_push_receipt()','2df802e196a81e177e33cbb9e5389be7',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.private_chat_push_provider_ready()','2f074e7b2482ee7407ba6ccaab63c823',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.finish_private_chat_push_receipt(uuid,uuid,text)','8d96d3fd6143efce55b28b556495467d',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.finish_private_chat_push_ticket(uuid,uuid,uuid,uuid)','51b3772dbbf946a76a7db85e09c2e9c2',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.finish_private_chat_push(uuid,uuid,uuid,text)','02f51a2cfa02cfaa1d2a5c662eae7fea',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.resolve_private_chat_push(uuid,uuid,uuid)','2d9a432d883097afb31cf09037a20dd8',true,'{postgres=X/postgres,service_role=X/postgres}')
 ) v(signature,digest,is_definer,acl)
 WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(v.signature)
 AND p.proowner='postgres'::regrole AND p.prosecdef=v.is_definer AND p.proconfig=ARRAY['search_path=""']
 AND p.proacl::text=v.acl AND md5(pg_get_functiondef(p.oid))=v.digest))
 THEN RAISE EXCEPTION 'Exact production push worker catalog changed'; END IF;
 -- The extension registration and active=false transition share this single
 -- transaction: no other connection can observe an active scheduled job.
 job_id:=cron.schedule(job_name,'* * * * *',expected_command);
 PERFORM cron.alter_job(job_id:=job_id,active:=false);
 IF (SELECT count(*) FROM cron.job j WHERE j.jobname=job_name)<>1
 OR NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=job_id AND j.jobname=job_name
  AND NOT j.active AND j.username='postgres' AND j.database='postgres'
  AND j.schedule='* * * * *' AND j.command=expected_command)
 THEN RAISE EXCEPTION 'Exact inactive registration readback held'; END IF;
 RAISE NOTICE 'Exact inactive scheduler registration rehearsed';
END $held$;
ROLLBACK;

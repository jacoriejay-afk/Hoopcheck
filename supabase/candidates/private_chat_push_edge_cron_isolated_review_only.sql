-- REVIEW ONLY. No production activation. This is an isolated rehearsal candidate;
-- pg_net must be separately approved and installed in the isolated project.
-- Store a random 64 lowercase hex scheduler secret in Vault AND the isolated Edge
-- function secret with the same value. Never print it. No service-role key is
-- sent through pg_net; only a project-bound, short-lived HMAC is queued.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_net')
 OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron')
 OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname='pgcrypto')
 OR (SELECT count(*) FROM vault.decrypted_secrets WHERE name='hoopcheck_push_scheduler_isolated_v1' AND decrypted_secret ~ '^[0-9a-f]{64}$')<>1
 THEN RAISE EXCEPTION 'isolated scheduler prerequisites unavailable'; END IF;
 IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='hoopcheck-private-chat-push-edge-isolated-v1')
 THEN RAISE EXCEPTION 'scheduler job already exists; reconcile exact configuration'; END IF;
END $guard$;
SELECT cron.schedule('hoopcheck-private-chat-push-edge-isolated-v1','* * * * *',$job$
 WITH due AS MATERIALIZED (
  SELECT EXISTS (SELECT 1 FROM hoopcheck_push_private.config WHERE singleton AND enabled)
    AND EXISTS (SELECT 1 FROM hoopcheck_push_private.deliveries WHERE (state IN ('queued','retry') AND attempts<3 AND next_attempt<=clock_timestamp()) OR (state='leased' AND lease_until<=clock_timestamp())) AS send_due,
    EXISTS (SELECT 1 FROM hoopcheck_push_private.provider_tickets WHERE (state='pending' AND next_check<=clock_timestamp()) OR (state='leased' AND lease_until<=clock_timestamp())) AS receipt_due
 ), signing AS MATERIALIZED (
   SELECT floor(extract(epoch FROM clock_timestamp()))::bigint::text AS ts, decrypted_secret AS secret,
     CASE WHEN send_due AND receipt_due THEN 'both' WHEN send_due THEN 'send' ELSE 'receipt' END AS mode
   FROM vault.decrypted_secrets,due
   WHERE (send_due OR receipt_due) AND name='hoopcheck_push_scheduler_isolated_v1' AND decrypted_secret ~ '^[0-9a-f]{64}
 SELECT net.http_post(
  url:='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/private-chat-push-scheduler',
  headers:=jsonb_build_object('Content-Type','application/json','x-hoopcheck-timestamp',ts,'x-hoopcheck-mode',mode,
    'x-hoopcheck-signature',encode(extensions.hmac(convert_to('v1:oibsppyngtbfaitlxlvl:'||mode||':'||ts,'UTF8'),convert_to(secret,'UTF8'),'sha256'),'hex')),
  body:='{}'::jsonb,timeout_milliseconds:=50000)
 FROM signing;
$job$);
-- Check exact cron catalog, signature parity, restricted grants and fake-provider
-- test results before a reviewed isolated COMMIT is substituted. No auto-install.
ROLLBACK;

 )
 SELECT net.http_post(
  url:='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/private-chat-push-scheduler',
  headers:=jsonb_build_object('Content-Type','application/json','x-hoopcheck-timestamp',ts,
    'x-hoopcheck-signature',encode(extensions.hmac(convert_to('v1:oibsppyngtbfaitlxlvl:'||ts,'UTF8'),convert_to(secret,'UTF8'),'sha256'),'hex')),
  body:='{}'::jsonb,timeout_milliseconds:=50000)
 FROM signing;
$job$);
-- Check exact cron catalog, signature parity, restricted grants and fake-provider
-- test results before a reviewed isolated COMMIT is substituted. No auto-install.
ROLLBACK;

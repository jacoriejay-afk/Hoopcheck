-- HELD recovery-only operator arm template. No live authorization.
-- Exact isolated project oibsppyngtbfaitlxlvl; original held object stays sealed.
-- Replace only exact observed run/revision/fresh recovery UUID/proof SHA after
-- independent personal GitHub environment approval and explicit owner recovery GO.
-- No prior permit reset, no upload/actor/token, no raw path.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='12s';
SET LOCAL timezone='UTC';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config,hoopcheck_dm_provider_fixture_private.bootstrap,hoopcheck_dm_provider_fixture_private.permit,hoopcheck_dm_provider_fixture_private.write_once,storage.objects,storage.buckets IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_dm_provider_fixture_private.held_recovery IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres'
 OR '__RUN__' !~ '^[1-9][0-9]{0,19}$' OR '__RUN__' IN('51979857441','51985968736','51993152989')
 OR '__REVISION__' !~ '^[a-f0-9]{40}$' OR '__DIGEST__' !~ '^[a-f0-9]{64}$'
 OR '__RECOVERY__'::uuid IN('aed307a3-5e97-4c89-baa4-13a103807e24','cfc91b14-cb10-4d52-9e04-a159bd78928b','24f85076-fa78-4682-b58a-decf86beff2b')
 OR NOT hoopcheck_dm_provider_fixture_private.recovery_original_exact(true)
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.held_recovery)
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.recovery_original_exact(boolean)'::regprocedure) IS DISTINCT FROM '0bb584f8c379492baaab3efeca21fd9c'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_held_recovery_step(uuid,text,text,text,text)'::regprocedure) IS DISTINCT FROM '62ec1951b8f57c519a41d55310ca4ff4'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.held_recovery_guard()'::regprocedure) IS DISTINCT FROM '07ccd892286314c9d246f00d684b01cd'
 OR has_function_privilege('authenticated','public.dm_provider_held_recovery_step(uuid,text,text,text,text)','EXECUTE')
 OR has_function_privilege('anon','public.dm_provider_held_recovery_step(uuid,text,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.dm_provider_held_recovery_step(uuid,text,text,text,text)','EXECUTE')
 OR has_table_privilege('authenticated','hoopcheck_dm_provider_fixture_private.held_recovery','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege('service_role','hoopcheck_dm_provider_fixture_private.held_recovery','SELECT,INSERT,UPDATE,DELETE')
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='hoopcheck_dm_provider_fixture_private.held_recovery'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'exact held recovery guard failed; HOLD'; END IF;
END $g$;
WITH t AS(SELECT clock_timestamp() AS issued)
INSERT INTO hoopcheck_dm_provider_fixture_private.held_recovery(recovery_id,original_permit,run_id,revision,proof_sha256,issued_at,expires_at)
SELECT '__RECOVERY__'::uuid,'24f85076-fa78-4682-b58a-decf86beff2b'::uuid,'__RUN__','__REVISION__','__DIGEST__',issued,issued+interval '10 minutes' FROM t;
DO $v$
BEGIN
 IF NOT hoopcheck_dm_provider_fixture_private.recovery_original_exact(true)
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.held_recovery)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.held_recovery WHERE recovery_id='__RECOVERY__'::uuid AND original_permit='24f85076-fa78-4682-b58a-decf86beff2b'::uuid AND run_id='__RUN__' AND revision='__REVISION__' AND proof_sha256='__DIGEST__' AND phase='armed' AND delete_reserved_at IS NULL AND finished_at IS NULL)
 THEN RAISE EXCEPTION 'exact one-shot recovery arm mismatch; HOLD'; END IF;
END $v$;
SELECT 'one exact recovery armed; no upload, actor or deletion yet' AS result;
COMMIT;

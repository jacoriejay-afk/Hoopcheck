-- HELD TWO-TERMINAL-PAIR FRESH RETRY TEMPLATE ONLY; no live authorization.
-- Execute through connector project oibsppyngtbfaitlxlvl ONLY after Orion/D5
-- releases the exclusive isolated window, root GO, actual GitHub first-attempt
-- owner approval/readback and the freshly dispatched runner's PIN_REQUIRED log.
-- Before dispatch: collect fresh exact read-only terminal phase and row SHA256
-- fingerprints for BOTH complete historic pairs. Preserve all existing rows.
-- Replace only typed placeholders with exact new run metadata/digest from log
-- and both independently read historical permit IDs/phases/hashes; never invent
-- a pin, reuse or recover a spent/ambiguous permit, or weaken terminal checks.
-- Expiry alone is NOT terminal. Historical rows with unknown/partial actor
-- cleanup, missing/changed pins, active session, or nonterminal phase HOLD.
-- No raw proof, token or key; leave all unmatched template placeholders unrun.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='12s';
SET LOCAL timezone='UTC';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_dm_provider_fixture_private.bootstrap,hoopcheck_dm_provider_fixture_private.permit IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres'
 OR '__RUN__' !~ '^[1-9][0-9]{0,19}$'
 OR '__REVISION__' !~ '^[a-f0-9]{40}$'
 OR '__DIGEST__' !~ '^[a-f0-9]{64}$'
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>2
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>2
 OR '__HISTORIC_1_PERMIT__'::uuid='__HISTORIC_2_PERMIT__'::uuid
 OR '__PERMIT__'::uuid IN('__HISTORIC_1_PERMIT__'::uuid,'__HISTORIC_2_PERMIT__'::uuid)
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE permit_id='__PERMIT__'::uuid OR run_id='__RUN__' OR phase NOT IN('stopped','closed'))
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE permit_id='__PERMIT__'::uuid OR run_id='__RUN__' OR phase NOT IN('retired','finished'))
 OR (SELECT count(*) FROM (VALUES
  ('__HISTORIC_1_PERMIT__'::uuid,'__HISTORIC_1_BOOTSTRAP_PHASE__','__HISTORIC_1_PERMIT_PHASE__','__HISTORIC_1_BOOTSTRAP_SHA256__','__HISTORIC_1_PERMIT_SHA256__'),
  ('__HISTORIC_2_PERMIT__'::uuid,'__HISTORIC_2_BOOTSTRAP_PHASE__','__HISTORIC_2_PERMIT_PHASE__','__HISTORIC_2_BOOTSTRAP_SHA256__','__HISTORIC_2_PERMIT_SHA256__')
 ) AS h(permit_id,bootstrap_phase,permit_phase,bootstrap_sha,permit_sha)
 JOIN hoopcheck_dm_provider_fixture_private.bootstrap b USING(permit_id)
 JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE h.bootstrap_phase IN('stopped','closed') AND h.permit_phase IN('retired','finished')
 AND h.bootstrap_sha ~ '^[0-9a-f]{64}$' AND h.permit_sha ~ '^[0-9a-f]{64}$'
 AND b.phase=h.bootstrap_phase AND p.phase=h.permit_phase
 AND b.expires_at<=clock_timestamp() AND p.expires_at<=clock_timestamp()
 AND b.run_id=p.run_id AND b.revision=p.revision
 AND b.owner_id IS NOT NULL AND b.peer_id IS NOT NULL AND b.owner_id<>b.peer_id
 AND p.owner_id=b.owner_id AND p.peer_id=b.peer_id
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')=h.bootstrap_sha
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')=h.permit_sha
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'dm_provider_fixture_permit'=b.permit_id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))<>2
 OR EXISTS(SELECT FROM auth.users WHERE email IN('dm-provider-__PERMIT__-uploader@example.invalid','dm-provider-__PERMIT__-peer@example.invalid') OR raw_app_meta_data->>'dm_provider_fixture_permit'='__PERMIT__')
 OR (SELECT count(*) FROM pg_index WHERE indexrelid IN('hoopcheck_dm_provider_fixture_private.dm_provider_one_active_permit'::regclass,'hoopcheck_dm_provider_fixture_private.dm_provider_one_active_bootstrap'::regclass) AND indisunique AND indisvalid AND indpred IS NOT NULL)<>2
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof')
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoop-dm-media')
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%')<>42
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%')<>8
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 OR (SELECT count(*) FROM pg_trigger WHERE tgrelid='storage.objects'::regclass AND tgname='dm_provider_fixture_consume' AND tgenabled='O')<>1
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_fixture_advance(uuid,text,text,text)'::regprocedure) IS DISTINCT FROM '8fea8d8a1ed61014937dfce633f57bbe'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)'::regprocedure) IS DISTINCT FROM '6a2ba91b7cb619638d1023119ad592cd'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.consume_write()'::regprocedure) IS DISTINCT FROM '972434bd5c2a3db0ddfadf1301f5659a'
 OR has_table_privilege('authenticated','hoopcheck_dm_provider_fixture_private.permit','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege('service_role','hoopcheck_dm_provider_fixture_private.bootstrap','SELECT,INSERT,UPDATE,DELETE')
 OR has_function_privilege('authenticated','public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)','EXECUTE')
 THEN RAISE EXCEPTION 'exact provider fixture bootstrap guard failed; HOLD'; END IF;
END $g$;
WITH t AS (SELECT clock_timestamp() AS issued)
INSERT INTO hoopcheck_dm_provider_fixture_private.bootstrap(permit_id,run_id,revision,proof_sha256,issued_at,expires_at)
SELECT '__PERMIT__'::uuid,'__RUN__','__REVISION__','__DIGEST__',issued,issued+interval '10 minutes' FROM t;
DO $verify$
BEGIN
 IF (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE permit_id='__PERMIT__'::uuid AND run_id='__RUN__' AND revision='__REVISION__' AND proof_sha256='__DIGEST__' AND phase='armed' AND owner_id IS NULL AND peer_id IS NULL AND expires_at-issued_at=interval '10 minutes')<>1
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>2
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE permit_id='__PERMIT__'::uuid OR phase NOT IN('retired','finished'))
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>3
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE permit_id<>'__PERMIT__'::uuid AND phase NOT IN('stopped','closed'))
 OR (SELECT count(*) FROM (VALUES
  ('__HISTORIC_1_PERMIT__'::uuid,'__HISTORIC_1_BOOTSTRAP_PHASE__','__HISTORIC_1_PERMIT_PHASE__','__HISTORIC_1_BOOTSTRAP_SHA256__','__HISTORIC_1_PERMIT_SHA256__'),
  ('__HISTORIC_2_PERMIT__'::uuid,'__HISTORIC_2_BOOTSTRAP_PHASE__','__HISTORIC_2_PERMIT_PHASE__','__HISTORIC_2_BOOTSTRAP_SHA256__','__HISTORIC_2_PERMIT_SHA256__')
 ) AS h(permit_id,bootstrap_phase,permit_phase,bootstrap_sha,permit_sha)
 JOIN hoopcheck_dm_provider_fixture_private.bootstrap b USING(permit_id)
 JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE h.bootstrap_phase IN('stopped','closed') AND h.permit_phase IN('retired','finished')
 AND h.bootstrap_sha ~ '^[0-9a-f]{64}$' AND h.permit_sha ~ '^[0-9a-f]{64}$'
 AND b.phase=h.bootstrap_phase AND p.phase=h.permit_phase
 AND b.expires_at<=clock_timestamp() AND p.expires_at<=clock_timestamp()
 AND b.run_id=p.run_id AND b.revision=p.revision
 AND b.owner_id IS NOT NULL AND b.peer_id IS NOT NULL AND b.owner_id<>b.peer_id
 AND p.owner_id=b.owner_id AND p.peer_id=b.peer_id
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')=h.bootstrap_sha
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')=h.permit_sha
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'dm_provider_fixture_permit'=b.permit_id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))<>2
 THEN RAISE EXCEPTION 'exact one-shot arm mismatch; HOLD'; END IF;
END $verify$;
SELECT 'one exact bootstrap armed; no actor or media permit yet' AS result;
COMMIT;

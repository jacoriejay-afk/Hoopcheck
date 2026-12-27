-- HELD WRITE-ONCE FOURTH-RUN TEMPLATE ONLY; no live authorization. Exact recovery receipt required. Execute through connector project oibsppyngtbfaitlxlvl
-- after exact GitHub first-attempt owner approval/readback and root GO.
-- Replace only typed placeholders with exact new run metadata/digest from log.
-- Never recover/reuse a spent or ambiguous permit. No raw proof, token or key.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='12s';
SET LOCAL timezone='UTC';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_dm_provider_fixture_private.bootstrap,hoopcheck_dm_provider_fixture_private.permit,hoopcheck_dm_provider_fixture_private.write_once,hoopcheck_dm_provider_fixture_private.held_recovery IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres'
 OR '__RUN__' !~ '^[1-9][0-9]{0,19}$'
 OR '__REVISION__' !~ '^[a-f0-9]{40}$'
 OR '__DIGEST__' !~ '^[a-f0-9]{64}$'
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>3
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>3
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='aed307a3-5e97-4c89-baa4-13a103807e24' AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87'
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'dm_provider_fixture_permit'=b.permit_id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b' AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9'
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'dm_provider_fixture_permit'=b.permit_id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='24f85076-fa78-4682-b58a-decf86beff2b'::uuid AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='2be652ba241e173c1b6344d0cd085d0d351eb99cfe3931c640e5e5e12271d86e'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='d5e5dffc2edfec8b194e2195c0a524324793ec8e1614d3ac30a633ab671bf7d2'
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'dm_provider_fixture_permit'=b.permit_id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.write_once)<>1
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.held_recovery)<>1
 OR (SELECT encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.held_recovery r WHERE recovery_id='4d640860-7306-47d7-81eb-26d973bd440b') IS DISTINCT FROM '5d375b451a99b8eeed950c1fcb20224ab62f2efb8d036e856dd7bda892429fc9'
 OR NOT (NOT EXISTS(
  SELECT FROM hoopcheck_dm_provider_fixture_private.write_once h
  WHERE h.state<>'finished' AND NOT EXISTS(
   SELECT FROM hoopcheck_dm_provider_fixture_private.held_recovery r
   WHERE h.permit_id='24f85076-fa78-4682-b58a-decf86beff2b'::uuid
   AND h.state='held'
   AND encode(sha256(convert_to(to_jsonb(h)::text,'UTF8')),'hex')='550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58'
   AND r.recovery_id='4d640860-7306-47d7-81eb-26d973bd440b'::uuid
   AND r.original_permit=h.permit_id AND r.original_held_sha256='550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58'
   AND r.phase='finished' AND (r.object_id,r.object_version,r.digest)=(h.object_id,h.object_version,h.digest)
   AND r.run_id='51998930430' AND r.revision='e6853b78eead9e2882f8a051f6fdbfb7a0063d91'
   AND r.delete_reserved_at IS NOT NULL AND r.finished_at>=r.delete_reserved_at)))
 OR '__PERMIT__'::uuid IN('aed307a3-5e97-4c89-baa4-13a103807e24'::uuid,'cfc91b14-cb10-4d52-9e04-a159bd78928b'::uuid,'24f85076-fa78-4682-b58a-decf86beff2b'::uuid,'4d640860-7306-47d7-81eb-26d973bd440b'::uuid)
 OR '__RUN__' IN('51979857441','51985968736','51993152989','51998930430')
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
 OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='storage.objects'::regclass AND tgname='dm_provider_fixture_consume')
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.allowed(text,text,text)'::regprocedure) IS DISTINCT FROM 'c60cd567446fd320510dab6724ef920b'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)'::regprocedure) IS DISTINCT FROM 'fd37e535b56c5b16998f2328c21a76b3'
 OR has_function_privilege('authenticated','public.dm_provider_fixture_advance(uuid,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)','EXECUTE')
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
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>3
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE phase NOT IN('retired','finished'))
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>4
 OR (SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.bootstrap b WHERE permit_id='aed307a3-5e97-4c89-baa4-13a103807e24') IS DISTINCT FROM 'eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 OR (SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.permit p WHERE permit_id='aed307a3-5e97-4c89-baa4-13a103807e24') IS DISTINCT FROM '662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87'
 OR (SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.bootstrap b WHERE permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b') IS DISTINCT FROM '88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0'
 OR (SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.permit p WHERE permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b') IS DISTINCT FROM '6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9'
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='24f85076-fa78-4682-b58a-decf86beff2b'::uuid AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='2be652ba241e173c1b6344d0cd085d0d351eb99cfe3931c640e5e5e12271d86e'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='d5e5dffc2edfec8b194e2195c0a524324793ec8e1614d3ac30a633ab671bf7d2'
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'dm_provider_fixture_permit'=b.permit_id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.write_once)<>1
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.held_recovery)<>1
 OR (SELECT encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.held_recovery r WHERE recovery_id='4d640860-7306-47d7-81eb-26d973bd440b') IS DISTINCT FROM '5d375b451a99b8eeed950c1fcb20224ab62f2efb8d036e856dd7bda892429fc9'
 OR NOT (NOT EXISTS(
  SELECT FROM hoopcheck_dm_provider_fixture_private.write_once h
  WHERE h.state<>'finished' AND NOT EXISTS(
   SELECT FROM hoopcheck_dm_provider_fixture_private.held_recovery r
   WHERE h.permit_id='24f85076-fa78-4682-b58a-decf86beff2b'::uuid
   AND h.state='held'
   AND encode(sha256(convert_to(to_jsonb(h)::text,'UTF8')),'hex')='550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58'
   AND r.recovery_id='4d640860-7306-47d7-81eb-26d973bd440b'::uuid
   AND r.original_permit=h.permit_id AND r.original_held_sha256='550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58'
   AND r.phase='finished' AND (r.object_id,r.object_version,r.digest)=(h.object_id,h.object_version,h.digest)
   AND r.run_id='51998930430' AND r.revision='e6853b78eead9e2882f8a051f6fdbfb7a0063d91'
   AND r.delete_reserved_at IS NOT NULL AND r.finished_at>=r.delete_reserved_at)))
 THEN RAISE EXCEPTION 'exact one-shot arm mismatch; HOLD'; END IF;
END $verify$;
SELECT 'one exact bootstrap armed; no actor or media permit yet' AS result;
-- Rollback-only rehearsal. A separately approved reviewed operator run is required for COMMIT.
ROLLBACK;

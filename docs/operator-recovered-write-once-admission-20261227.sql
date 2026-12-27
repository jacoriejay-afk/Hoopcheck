-- Review-only exact isolated successor after recovered fixture. Project oibsppyngtbfaitlxlvl only.
-- No execution, fresh permit or production authority. Never reset an old held row.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='12s';
SET LOCAL timezone='UTC';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_dm_provider_fixture_private.bootstrap,hoopcheck_dm_provider_fixture_private.permit,hoopcheck_dm_provider_fixture_private.write_once,hoopcheck_dm_provider_fixture_private.held_recovery IN SHARE ROW EXCLUSIVE MODE NOWAIT;
LOCK TABLE storage.objects,storage.buckets IN SHARE MODE NOWAIT;
DO $preflight$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres'
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)'::regprocedure AND md5(prosrc)='e3f56b561fca6ef6b299d157b2a436db' AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""']::text[] AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='aed307a3-5e97-4c89-baa4-13a103807e24'::uuid AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87'
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b'::uuid AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9'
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
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>3
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>3
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id IN('hoopcheck-dm-version-proof','hoop-dm-media'))
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 THEN RAISE EXCEPTION 'recovered provider fixture exact baseline drift; hold'; END IF;
END $preflight$;
CREATE OR REPLACE FUNCTION public.dm_provider_write_once_step(p_permit uuid, p_run text, p_revision text, p_proof text, p_action text, p_object uuid DEFAULT NULL::uuid, p_version text DEFAULT NULL::text, p_digest text DEFAULT NULL::text, p_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p hoopcheck_dm_provider_fixture_private.permit; b hoopcheck_dm_provider_fixture_private.bootstrap; w hoopcheck_dm_provider_fixture_private.write_once; o storage.objects;
 path text; n integer; other integer; info jsonb;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR p_proof !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 SELECT * INTO b FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE permit_id=p_permit AND run_id=p_run AND revision=p_revision AND proof_sha256=encode(sha256(convert_to(p_proof,'UTF8')),'hex') FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p_action='close' AND b.phase='stopped' AND p_object IS NULL AND p_version IS NULL AND p_digest IS NULL AND p_path IS NULL
 AND b.expires_at>clock_timestamp()
 AND EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit x JOIN hoopcheck_dm_provider_fixture_private.write_once y USING(permit_id) WHERE x.permit_id=p_permit AND x.phase='retired' AND y.state='finished' AND x.owner_id=b.owner_id AND x.peer_id=b.peer_id)
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id))
 AND NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof')
 THEN
 UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='closed' WHERE permit_id=p_permit;
 RETURN jsonb_build_object('permit_id',p_permit,'run_id',p_run,'revision',p_revision,'phase','closed','deadline',floor(extract(epoch FROM b.expires_at)*1000)::bigint);
 END IF;
 IF b.phase<>'active' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_dm_provider_fixture_private.permit WHERE permit_id=p_permit AND run_id=p_run AND revision=p_revision AND phase='prepared' FOR UPDATE;
 IF NOT FOUND OR p.owner_id IS DISTINCT FROM b.owner_id OR p.peer_id IS DISTINCT FROM b.peer_id THEN RETURN NULL; END IF;
 SELECT * INTO w FROM hoopcheck_dm_provider_fixture_private.write_once WHERE permit_id=p_permit FOR UPDATE;
 -- Hold remains available after permit expiry but cannot reopen or perform effects.
 IF p_action='hold' AND p_object IS NULL AND p_version IS NULL AND p_digest IS NULL AND p_path IS NULL THEN
 UPDATE hoopcheck_dm_provider_fixture_private.write_once SET state='held' WHERE permit_id=p_permit AND state NOT IN('finished','held');
 RETURN jsonb_build_object('state','held'); END IF;
 IF p_action='begin' THEN
  IF p_path IS NULL OR p_path !~ '^[a-f0-9]{64}/tiny[.]png$' THEN RETURN NULL; END IF;
  path:=p_path;
 ELSE
  IF p_path IS NOT NULL OR w.active_path IS NULL THEN RETURN NULL; END IF;
  path:=w.active_path;
 END IF;
 IF least(p.expires_at,b.expires_at)<=clock_timestamp()
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT hoopcheck_dm_provider_fixture_private.participant_eligible(p.owner_id,p.owner_session_id)
 OR NOT hoopcheck_dm_provider_fixture_private.participant_eligible(p.peer_id,p.peer_session_id)
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND public IS FALSE AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 THEN RETURN NULL; END IF;
 SELECT count(*) FILTER(WHERE name=path),count(*) FILTER(WHERE name IS DISTINCT FROM path) INTO n,other FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof';
 IF other<>0 OR n>1 THEN RETURN NULL; END IF;
 IF n=1 THEN
 SELECT * INTO o FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof' AND name=path;
 IF o.owner_id IS DISTINCT FROM p.owner_id::text OR o.version IS NULL OR length(o.version) NOT BETWEEN 1 AND 256 OR o.version !~ '^[A-Za-z0-9._:-]+$' OR o.archived_at IS NOT NULL OR o.is_delete_marker IS DISTINCT FROM false OR o.is_versioned IS DISTINCT FROM false OR o.metadata->>'size' IS DISTINCT FROM '69' OR o.metadata->>'mimetype' IS DISTINCT FROM 'image/png' OR coalesce(length(o.metadata->>'eTag'),0) NOT BETWEEN 1 AND 256 THEN RETURN NULL; END IF;
 info:=jsonb_build_object('id',o.id,'version',o.version,'owner_id',o.owner_id,'path',o.name,'size',69,'mime','image/png','etag',o.metadata->>'eTag','archived_at',o.archived_at,'is_delete_marker',o.is_delete_marker,'is_versioned',o.is_versioned);
 END IF;
 IF p_action='begin' AND w.permit_id IS NULL AND n=0 AND p_object IS NULL AND p_version IS NULL AND p_digest IS NULL
 AND NOT EXISTS(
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
   AND r.delete_reserved_at IS NOT NULL AND r.finished_at>=r.delete_reserved_at)) THEN
 INSERT INTO hoopcheck_dm_provider_fixture_private.write_once(permit_id,path_sha256,active_path) VALUES(p_permit,encode(sha256(convert_to(path,'UTF8')),'hex'),path);
 ELSIF p_action='fence' AND w.state='uploading' AND n=1 AND o.id=p_object AND p_version IS NULL AND p_digest IS NULL THEN
 UPDATE hoopcheck_dm_provider_fixture_private.write_once SET state='fenced',object_id=o.id,object_version=o.version,object_etag=o.metadata->>'eTag' WHERE permit_id=p_permit;
 ELSIF p_action='verify' AND w.state='fenced' AND n=1 AND (o.id,o.version,o.metadata->>'eTag')=(w.object_id,w.object_version,w.object_etag) AND (p_object,p_version)=(w.object_id,w.object_version) AND p_digest='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20' THEN
 UPDATE hoopcheck_dm_provider_fixture_private.write_once SET state='verified',digest=p_digest WHERE permit_id=p_permit;
 ELSIF p_action='beginCleanup' AND w.state='verified' AND n=1 AND (o.id,o.version,o.metadata->>'eTag')=(w.object_id,w.object_version,w.object_etag) AND (p_object,p_version)=(w.object_id,w.object_version) AND p_digest IS NULL THEN
 UPDATE hoopcheck_dm_provider_fixture_private.write_once SET state='deleting' WHERE permit_id=p_permit;
 ELSIF p_action='finish' AND w.state='deleting' AND n=0 AND (p_object,p_version)=(w.object_id,w.object_version) AND p_digest IS NULL THEN
 UPDATE hoopcheck_dm_provider_fixture_private.write_once SET state='finished',active_path=NULL WHERE permit_id=p_permit;
 ELSE RETURN NULL; END IF;
 SELECT * INTO w FROM hoopcheck_dm_provider_fixture_private.write_once WHERE permit_id=p_permit;
 RETURN jsonb_build_object('permit_id',p_permit,'run_id',p_run,'revision',p_revision,'project_ref','oibsppyngtbfaitlxlvl','bucket','hoopcheck-dm-version-proof','owner_id',p.owner_id,'owner_session_id',p.owner_session_id,'peer_id',p.peer_id,'peer_session_id',p.peer_session_id,'path',path,'path_sha256',w.path_sha256,'deadline',floor(extract(epoch FROM least(p.expires_at,b.expires_at))*1000)::bigint,'private',true,'versioning_status','DISABLED','other_count',other,'object',info,'state',w.state,'digest',w.digest,'writers_fenced',w.state<>'uploading','catalog_absent',n=0);
END $function$;
DO $readback$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid='public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)'::regprocedure AND md5(prosrc)='fd37e535b56c5b16998f2328c21a76b3' AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""']::text[] AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='aed307a3-5e97-4c89-baa4-13a103807e24'::uuid AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87'
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b'::uuid AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9'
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
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>3
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>3
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id IN('hoopcheck-dm-version-proof','hoop-dm-media'))
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 THEN RAISE EXCEPTION 'recovered provider fixture readback drift; hold'; END IF;
END $readback$;
SELECT 'recovered proof admission rehearsal only; no historical receipt mutation' AS result;
ROLLBACK;

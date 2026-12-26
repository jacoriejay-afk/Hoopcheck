-- REVIEW ONLY, ROLLBACK. Exact isolated one-object recovery. No upload/actors,
-- no original row reset or mutation, no Storage catalog DML, no hosted action.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='25s';
SET LOCAL timezone='UTC';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_dm_provider_fixture_private.bootstrap,hoopcheck_dm_provider_fixture_private.permit,hoopcheck_dm_provider_fixture_private.write_once,storage.objects,storage.buckets IN SHARE MODE NOWAIT;

-- Exact immutable original receipt and catalog proof. No private path returned
-- by this helper. Old three bootstrap/permit rows and held allocation unchanged.
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.recovery_original_exact(p_present boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
 SELECT coalesce(
 (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)=3
 AND (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)=3
 AND (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.write_once)=1
 AND NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE phase NOT IN('stopped','closed'))
 AND NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE phase NOT IN('retired','finished'))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND NOT EXISTS(SELECT FROM auth.sessions s JOIN hoopcheck_dm_provider_fixture_private.permit p ON s.user_id IN(p.owner_id,p.peer_id))
 AND NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoop-dm-media')
 AND EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 AND EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='hoop_dm_media_emergency_hold' AND permissive='RESTRICTIVE')
 AND EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND public IS FALSE AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 AND (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%')='6c6d019d72067d774d7c670a9ab77c13'
 AND (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%')='32e218a65fbcc682c25eb23fec918669'
 AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='storage.objects'::regclass AND tgname='dm_provider_fixture_consume')
 AND NOT has_function_privilege('authenticated','public.dm_provider_fixture_advance(uuid,text,text,text)','EXECUTE')
 AND (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.allowed(text,text,text)'::regprocedure)='c60cd567446fd320510dab6724ef920b'
 AND (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)'::regprocedure)='e3f56b561fca6ef6b299d157b2a436db'
 AND NOT has_function_privilege('authenticated','public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)','EXECUTE')
 AND EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='aed307a3-5e97-4c89-baa4-13a103807e24' AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87')
 AND EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b' AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9')
 AND EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 JOIN hoopcheck_dm_provider_fixture_private.write_once w USING(permit_id)
 WHERE b.permit_id='24f85076-fa78-4682-b58a-decf86beff2b' AND b.phase='stopped' AND p.phase='retired' AND w.state='held'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='2be652ba241e173c1b6344d0cd085d0d351eb99cfe3931c640e5e5e12271d86e'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='d5e5dffc2edfec8b194e2195c0a524324793ec8e1614d3ac30a633ab671bf7d2'
 AND encode(sha256(convert_to(to_jsonb(w)::text,'UTF8')),'hex')='550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58'
 AND w.object_id='107a8c42-8608-4657-b0e2-b4bf9f50ba86'::uuid AND w.object_version='f3f6df3c-2fd9-418e-aca5-96f79f326f45'
 AND w.digest='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'
 AND w.active_path ~ '^[a-f0-9]{64}/tiny[.]png$' AND w.path_sha256=encode(sha256(convert_to(w.active_path,'UTF8')),'hex')
 AND encode(sha256(convert_to(w.object_etag,'UTF8')),'hex')='68ed15879114a478ca975eba8a90b8136022212bd728c81718177a5ea0b1a0fe'
 AND CASE WHEN p_present THEN
 (SELECT count(*) FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof')=1
 AND EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id='hoopcheck-dm-version-proof' AND o.name=w.active_path AND o.id=w.object_id AND o.version=w.object_version AND o.owner_id=p.owner_id::text AND o.metadata->>'size'='69' AND o.metadata->>'mimetype'='image/png' AND o.metadata->>'eTag'=w.object_etag AND o.archived_at IS NULL AND o.is_versioned IS FALSE AND o.is_delete_marker IS FALSE)
 ELSE NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof') END)
 AND p_present IS NOT NULL,false)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_dm_provider_fixture_private.recovery_original_exact(boolean) FROM PUBLIC,anon,authenticated,service_role;
DO $g$
BEGIN
 IF NOT hoopcheck_dm_provider_fixture_private.recovery_original_exact(true)
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.allowed(text,text,text)'::regprocedure) IS DISTINCT FROM 'c60cd567446fd320510dab6724ef920b'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)'::regprocedure) IS DISTINCT FROM 'e3f56b561fca6ef6b299d157b2a436db'
 OR has_function_privilege('authenticated','public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'exact held recovery baseline changed; HOLD'; END IF;
END $g$;
CREATE TABLE hoopcheck_dm_provider_fixture_private.held_recovery(
 recovery_id uuid PRIMARY KEY,
 original_permit uuid NOT NULL UNIQUE REFERENCES hoopcheck_dm_provider_fixture_private.write_once(permit_id) CHECK(original_permit='24f85076-fa78-4682-b58a-decf86beff2b'::uuid),
 run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,19}$' AND run_id NOT IN('51979857441','51985968736','51993152989')),
 revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),
 proof_sha256 text NOT NULL CHECK(proof_sha256 ~ '^[a-f0-9]{64}$'),
 original_held_sha256 text NOT NULL DEFAULT '550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58' CHECK(original_held_sha256='550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58'),
 object_id uuid NOT NULL DEFAULT '107a8c42-8608-4657-b0e2-b4bf9f50ba86' CHECK(object_id='107a8c42-8608-4657-b0e2-b4bf9f50ba86'::uuid),
 object_version text NOT NULL DEFAULT 'f3f6df3c-2fd9-418e-aca5-96f79f326f45' CHECK(object_version='f3f6df3c-2fd9-418e-aca5-96f79f326f45'),
 digest text NOT NULL DEFAULT '2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20' CHECK(digest='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '10 minutes'),
 phase text NOT NULL DEFAULT 'armed' CHECK(phase IN('armed','claimed','delete_started','finished','held')),
 delete_reserved_at timestamptz, finished_at timestamptz,
 CHECK((phase='finished')=(finished_at IS NOT NULL)),
 CHECK(phase NOT IN('delete_started','finished') OR delete_reserved_at IS NOT NULL),
 CHECK(delete_reserved_at IS NULL OR (delete_reserved_at>=issued_at AND delete_reserved_at<expires_at)),
 CHECK(finished_at IS NULL OR (finished_at>=delete_reserved_at AND finished_at<expires_at))
);
ALTER TABLE hoopcheck_dm_provider_fixture_private.held_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_dm_provider_fixture_private.held_recovery FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.held_recovery_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'recovery never reset or replayed'; END IF;
 IF TG_OP='INSERT' THEN
 IF NEW.phase<>'armed' OR NEW.delete_reserved_at IS NOT NULL OR NEW.finished_at IS NOT NULL OR NEW.issued_at>clock_timestamp() OR NEW.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'recovery must start armed'; END IF;
 RETURN NEW; END IF;
 IF (OLD.recovery_id,OLD.original_permit,OLD.run_id,OLD.revision,OLD.proof_sha256,OLD.original_held_sha256,OLD.object_id,OLD.object_version,OLD.digest,OLD.issued_at,OLD.expires_at)
 IS DISTINCT FROM (NEW.recovery_id,NEW.original_permit,NEW.run_id,NEW.revision,NEW.proof_sha256,NEW.original_held_sha256,NEW.object_id,NEW.object_version,NEW.digest,NEW.issued_at,NEW.expires_at)
 OR OLD.phase IN('finished','held')
 OR NOT ((OLD.phase,NEW.phase) IN(('armed','claimed'),('claimed','delete_started'),('delete_started','finished')) OR NEW.phase='held')
 OR OLD.delete_reserved_at IS NOT NULL AND OLD.delete_reserved_at IS DISTINCT FROM NEW.delete_reserved_at
 OR OLD.delete_reserved_at IS NULL AND NEW.delete_reserved_at IS NOT NULL AND NEW.phase<>'delete_started'
 OR NEW.finished_at IS NOT NULL AND NEW.phase<>'finished'
 THEN RAISE EXCEPTION 'nonmonotonic recovery'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dm_held_recovery_guard BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_dm_provider_fixture_private.held_recovery FOR EACH ROW EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.held_recovery_guard();
CREATE TRIGGER dm_held_recovery_no_truncate BEFORE TRUNCATE ON hoopcheck_dm_provider_fixture_private.held_recovery FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.held_recovery_guard();
REVOKE ALL ON FUNCTION hoopcheck_dm_provider_fixture_private.held_recovery_guard() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.dm_provider_held_recovery_step(p_recovery uuid,p_run text,p_revision text,p_proof text,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE r hoopcheck_dm_provider_fixture_private.held_recovery; w hoopcheck_dm_provider_fixture_private.write_once; p hoopcheck_dm_provider_fixture_private.permit; t timestamptz:=clock_timestamp();
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR NOT coalesce(p_proof ~ '^[a-f0-9]{64}$',false) THEN RETURN NULL; END IF;
 SELECT * INTO r FROM hoopcheck_dm_provider_fixture_private.held_recovery WHERE recovery_id=p_recovery AND run_id=p_run AND revision=p_revision AND proof_sha256=encode(sha256(convert_to(p_proof,'UTF8')),'hex') FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p_action='hold' AND r.phase NOT IN('finished','held') THEN
 UPDATE hoopcheck_dm_provider_fixture_private.held_recovery SET phase='held' WHERE recovery_id=p_recovery;
 RETURN jsonb_build_object('phase','held');
 END IF;
 IF r.issued_at>t OR r.expires_at<=t THEN RETURN NULL; END IF;
 IF p_action='claim' AND r.phase='armed' AND hoopcheck_dm_provider_fixture_private.recovery_original_exact(true) THEN
 UPDATE hoopcheck_dm_provider_fixture_private.held_recovery SET phase='claimed' WHERE recovery_id=p_recovery;
 ELSIF p_action='beginDelete' AND r.phase='claimed' AND hoopcheck_dm_provider_fixture_private.recovery_original_exact(true) THEN
 UPDATE hoopcheck_dm_provider_fixture_private.held_recovery SET phase='delete_started',delete_reserved_at=t WHERE recovery_id=p_recovery;
 ELSIF p_action='finish' AND r.phase='delete_started' AND hoopcheck_dm_provider_fixture_private.recovery_original_exact(false) THEN
 UPDATE hoopcheck_dm_provider_fixture_private.held_recovery SET phase='finished',finished_at=t WHERE recovery_id=p_recovery;
 ELSE RETURN NULL; END IF;
 SELECT * INTO r FROM hoopcheck_dm_provider_fixture_private.held_recovery WHERE recovery_id=p_recovery;
 IF r.phase='finished' THEN RETURN jsonb_build_object('phase','finished','recovery_id',r.recovery_id,'original_permit',r.original_permit,'run_id',r.run_id,'revision',r.revision,'object_id',r.object_id,'object_version',r.object_version,'digest',r.digest,'catalog_absent',true,'path_disclosed',false); END IF;
 SELECT * INTO w FROM hoopcheck_dm_provider_fixture_private.write_once WHERE permit_id=r.original_permit;
 SELECT * INTO p FROM hoopcheck_dm_provider_fixture_private.permit WHERE permit_id=r.original_permit;
 -- Only the trusted Edge receives the opaque path inside its internal scope.
 -- Never include this scope in OIDC output or logged receipt.
 RETURN jsonb_build_object('phase',r.phase,'recovery_id',r.recovery_id,'original_permit',r.original_permit,'run_id',r.run_id,'revision',r.revision,'project_ref','oibsppyngtbfaitlxlvl','bucket','hoopcheck-dm-version-proof','object_id',r.object_id,'object_version',r.object_version,'digest',r.digest,'path',w.active_path,'path_sha256',w.path_sha256,'etag',w.object_etag,'owner_id',p.owner_id,'deadline',floor(extract(epoch FROM r.expires_at)*1000)::bigint);
END $f$;
REVOKE ALL ON FUNCTION public.dm_provider_held_recovery_step(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.dm_provider_held_recovery_step(uuid,text,text,text,text) TO service_role;
ROLLBACK;

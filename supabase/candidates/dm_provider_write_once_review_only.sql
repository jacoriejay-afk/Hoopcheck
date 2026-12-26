-- REVIEW ONLY; ROLLBACK. No hosted installation authorized.
-- Apply only after exact catalog/terminal receipt hash reconciliation.
-- Existing synthetic bucket only. Existing DM and 42 external policies untouched.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='25s';
SET LOCAL timezone='UTC';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_dm_provider_fixture_private.permit,hoopcheck_dm_provider_fixture_private.bootstrap IN ACCESS EXCLUSIVE MODE NOWAIT;
LOCK TABLE storage.objects,storage.buckets IN SHARE MODE NOWAIT;
DO $g$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>2
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>2
 OR (SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.bootstrap b WHERE permit_id='aed307a3-5e97-4c89-baa4-13a103807e24') IS DISTINCT FROM 'eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 OR (SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.permit p WHERE permit_id='aed307a3-5e97-4c89-baa4-13a103807e24') IS DISTINCT FROM '662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87'
 OR (SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.bootstrap b WHERE permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b') IS DISTINCT FROM '88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0'
 OR (SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.permit p WHERE permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b') IS DISTINCT FROM '6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9'
 OR EXISTS(SELECT FROM auth.sessions s JOIN hoopcheck_dm_provider_fixture_private.permit p ON s.user_id IN(p.owner_id,p.peer_id))
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE phase NOT IN('finished','retired'))
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE phase NOT IN('stopped','closed'))
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id IN('hoopcheck-dm-version-proof','hoop-dm-media'))
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND public IS FALSE AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='hoop_dm_media_emergency_hold' AND permissive='RESTRICTIVE')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='storage.objects'::regclass AND tgname='dm_provider_fixture_consume' AND tgfoid='hoopcheck_dm_provider_fixture_private.consume_write()'::regprocedure AND tgtype=29 AND tgenabled='O' AND NOT tgisinternal AND NOT tgdeferrable AND NOT tginitdeferred AND tgnargs=0 AND tgqual IS NULL)
 OR EXISTS(SELECT FROM (VALUES
 ('hoopcheck_dm_provider_fixture_private.consume_write()'::regprocedure,'972434bd5c2a3db0ddfadf1301f5659a'),
 ('public.dm_provider_fixture_advance(uuid,text,text,text)'::regprocedure,'8fea8d8a1ed61014937dfce633f57bbe'),
 ('public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)'::regprocedure,'6a2ba91b7cb619638d1023119ad592cd'),
 ('hoopcheck_dm_provider_fixture_private.allowed(text,text,text)'::regprocedure,'0a1daa25e89544f3013a15fb770ba634'),
 ('hoopcheck_dm_provider_fixture_private.valid_actor(hoopcheck_dm_provider_fixture_private.permit)'::regprocedure,'94118f3aee5f220bbdb92b35b8b4ff7c'),
 ('hoopcheck_dm_provider_fixture_private.participant_eligible(uuid,uuid)'::regprocedure,'2eccda6b93092ce98700045dc0e4ec22')
 ) x(oid,h) LEFT JOIN pg_proc f ON f.oid=x.oid WHERE f.oid IS NULL OR md5(f.prosrc) IS DISTINCT FROM x.h OR f.proowner::regrole::text IS DISTINCT FROM 'postgres' OR NOT f.prosecdef OR NOT coalesce(f.proconfig @> ARRAY['search_path=""']::text[],false))
 OR has_table_privilege('authenticated','hoopcheck_dm_provider_fixture_private.permit','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege('service_role','hoopcheck_dm_provider_fixture_private.bootstrap','SELECT,INSERT,UPDATE,DELETE')
 OR has_function_privilege('authenticated','public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)','EXECUTE')
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 THEN RAISE EXCEPTION 'fixture baseline drift; hold'; END IF;
END $g$;

-- Edge generates a random 256-bit opaque path unknown to the protected runner.
-- The exact path exists only while active or held; confirmed removal clears it
-- and leaves a unique, nonpersonal path SHA256 tombstone. No owner/session/email in this ledger.
-- Historical permits remain sealed; current provenance remains in their existing
-- exact scoped synthetic ledger (retire accounts only under separate D5 review).
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.seal_second_provider_receipt()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF OLD.permit_id='cfc91b14-cb10-4d52-9e04-a159bd78928b'::uuid THEN RAISE EXCEPTION 'sealed second provider receipt'; END IF;
 IF TG_OP='UPDATE' THEN RETURN NEW; END IF; RETURN OLD;
END $f$;
CREATE TRIGGER dm_provider_second_permit_sealed BEFORE UPDATE OR DELETE ON hoopcheck_dm_provider_fixture_private.permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.seal_second_provider_receipt();
CREATE TRIGGER dm_provider_second_bootstrap_sealed BEFORE UPDATE OR DELETE ON hoopcheck_dm_provider_fixture_private.bootstrap FOR EACH ROW EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.seal_second_provider_receipt();
REVOKE ALL ON FUNCTION hoopcheck_dm_provider_fixture_private.seal_second_provider_receipt() FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_dm_provider_fixture_private.write_once(
 permit_id uuid PRIMARY KEY REFERENCES hoopcheck_dm_provider_fixture_private.permit(permit_id) ON DELETE RESTRICT,
 state text NOT NULL DEFAULT 'uploading' CHECK(state IN('uploading','fenced','verified','deleting','finished','held')),
 path_sha256 text NOT NULL UNIQUE CHECK(path_sha256 ~ '^[a-f0-9]{64}$'),
 active_path text,
 CHECK((state='finished')=(active_path IS NULL)),
 CHECK(active_path IS NULL OR (active_path ~ '^[a-f0-9]{64}/tiny[.]png$' AND encode(sha256(convert_to(active_path,'UTF8')),'hex')=path_sha256)),
 object_id uuid, object_version text, object_etag text, digest text,
 CHECK((object_id IS NULL)=(object_version IS NULL) AND (object_id IS NULL)=(object_etag IS NULL)),
 CHECK(object_etag IS NULL OR length(object_etag) BETWEEN 1 AND 256),
 CHECK(object_version IS NULL OR length(object_version) BETWEEN 1 AND 256 AND object_version ~ '^[A-Za-z0-9._:-]+$'),
 CHECK(digest IS NULL OR digest='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'),
 CHECK(state IN('uploading','held') OR object_id IS NOT NULL),
 CHECK(state NOT IN('verified','deleting','finished') OR digest IS NOT NULL)
);
ALTER TABLE hoopcheck_dm_provider_fixture_private.write_once ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_dm_provider_fixture_private.write_once FROM PUBLIC,anon,authenticated,service_role;
CREATE UNIQUE INDEX dm_provider_write_once_active ON hoopcheck_dm_provider_fixture_private.write_once((true)) WHERE state NOT IN('finished','held');
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.write_once_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'no allocation reuse'; END IF;
 IF TG_OP='INSERT' THEN
 IF NEW.state<>'uploading' OR NEW.object_id IS NOT NULL OR NEW.digest IS NOT NULL THEN RAISE EXCEPTION 'invalid allocation'; END IF;
 RETURN NEW; END IF;
 IF OLD.permit_id IS DISTINCT FROM NEW.permit_id OR OLD.path_sha256 IS DISTINCT FROM NEW.path_sha256
 OR (OLD.active_path IS DISTINCT FROM NEW.active_path AND NOT (OLD.state='deleting' AND NEW.state='finished' AND NEW.active_path IS NULL)) OR OLD.state IN('finished','held')
 OR NOT ((OLD.state,NEW.state) IN(('uploading','fenced'),('fenced','verified'),('verified','deleting'),('deleting','finished')) OR NEW.state='held')
 OR OLD.object_id IS NOT NULL AND (OLD.object_id,OLD.object_version,OLD.object_etag) IS DISTINCT FROM (NEW.object_id,NEW.object_version,NEW.object_etag)
 OR OLD.digest IS NOT NULL AND OLD.digest IS DISTINCT FROM NEW.digest
 OR OLD.object_id IS NULL AND NEW.object_id IS NOT NULL AND NEW.state<>'fenced'
 OR OLD.digest IS NULL AND NEW.digest IS NOT NULL AND NEW.state<>'verified'
 THEN RAISE EXCEPTION 'nonmonotonic allocation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dm_write_once_guard BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_dm_provider_fixture_private.write_once FOR EACH ROW EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.write_once_guard();
CREATE TRIGGER dm_write_once_no_truncate BEFORE TRUNCATE ON hoopcheck_dm_provider_fixture_private.write_once FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.write_once_guard();

-- No provider final Storage trigger. Standard signed POST RLS only, ordinary
-- authenticated token with current exact permit owner/session/AAL2, never upsert.
-- Probe metadata can be partial; no unverified object is deliverable to anyone.
-- Existing eight fixture policies all call this helper; retain their exact DDL.
-- Both UPDATE and DELETE are false for clients, even when broad policies exist.
DROP TRIGGER dm_provider_fixture_consume ON storage.objects;
REVOKE ALL ON FUNCTION public.dm_provider_fixture_advance(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_dm_provider_fixture_private.allowed(p_name text,p_owner text,p_cmd text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT
 FROM hoopcheck_dm_provider_fixture_private.write_once w
 JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 JOIN hoopcheck_dm_provider_fixture_private.bootstrap b USING(permit_id)
 WHERE p.phase='prepared' AND b.phase='active' AND p.run_id=b.run_id AND p.revision=b.revision
 AND p_name=w.active_path AND p_owner=p.owner_id::text
 AND encode(sha256(convert_to(p_name,'UTF8')),'hex')=w.path_sha256
 -- Exact opaque name is known only to the trusted Edge, no custom header,
 -- token forwarding assumption, or privileged final-role dependency.
 AND hoopcheck_dm_provider_fixture_private.valid_actor(p)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND public IS FALSE AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 AND NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof' AND name IS DISTINCT FROM p_name)
 AND CASE p_cmd
 WHEN 'insert' THEN w.state='uploading' AND storage.allow_any_operation(ARRAY['storage.object.upload']) IS TRUE
 WHEN 'select' THEN w.state='uploading' AND storage.allow_any_operation(ARRAY['storage.object.upload']) IS TRUE
 -- No signed client read/mint/list is needed; trusted server verifies bytes.
 ELSE false END)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_dm_provider_fixture_private.allowed(text,text,text) FROM PUBLIC,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_dm_provider_fixture_private.allowed(text,text,text) TO anon,authenticated;

-- Only current trusted Edge service_role may step this ledger: its existing
-- one-use OIDC/bootstrap proof, run/revision, exact current sessions and
-- trusted transport are required. No new key, no table grant. It accepts
-- only the server's independent observations, not caller assertions.
CREATE FUNCTION public.dm_provider_write_once_step(p_permit uuid,p_run text,p_revision text,p_proof text,p_action text,p_object uuid DEFAULT NULL,p_version text DEFAULT NULL,p_digest text DEFAULT NULL,p_path text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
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
 AND NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.write_once WHERE state<>'finished') THEN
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
END $f$;
REVOKE ALL ON FUNCTION public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.dm_provider_write_once_step(uuid,text,text,text,text,uuid,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION hoopcheck_dm_provider_fixture_private.write_once_guard() FROM PUBLIC,anon,authenticated,service_role;
-- No active allocation/permit at installation. Old run rows untouched.
ROLLBACK;

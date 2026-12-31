-- REVIEW ONLY. Install after dm_media_immutable_access_review_only on a
-- disposable, reconciled schema. Does not enable media or perform content scans.
-- Bind each attachment to the exact private Storage object version at send time.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoop_dm_private.config IN ACCESS EXCLUSIVE MODE;
LOCK TABLE storage.objects IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoop_dm_private.message_attachments IN SHARE ROW EXCLUSIVE MODE;
DO $guard$ BEGIN
 IF to_regprocedure('hoop_dm_private.capture_media_object(text,uuid,text,bigint)') IS NULL
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled)
 OR EXISTS(SELECT FROM hoop_dm_private.message_attachments)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoop-dm-media')
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
 AND policyname='hoop_dm_media_emergency_hold' AND permissive='RESTRICTIVE' AND cmd='ALL'
 AND roles=ARRAY['anon','authenticated']::name[]
 AND qual='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)'
 AND with_check='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)')
 THEN RAISE EXCEPTION 'Private DM media baseline changed; reconcile first'; END IF;
END $guard$;
CREATE TABLE hoop_dm_private.media_object_bindings(
 attachment_id uuid PRIMARY KEY REFERENCES hoop_dm_private.message_attachments(id) ON DELETE CASCADE,
 source_id uuid NOT NULL, source_version text NOT NULL CHECK(length(source_version) BETWEEN 1 AND 256),
 rendition_id uuid, rendition_version text CHECK(length(rendition_version) BETWEEN 1 AND 256),
 CHECK((rendition_id IS NULL)=(rendition_version IS NULL))
);
ALTER TABLE hoop_dm_private.media_object_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.media_object_bindings FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoop_dm_private.bind_private_media()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE src record; rend record; rid uuid; rv text;
BEGIN
 IF NEW.size_bytes IS NULL OR NEW.size_bytes NOT BETWEEN 1 AND 104857600 THEN
  RAISE EXCEPTION 'Invalid private attachment size' USING ERRCODE='22023'; END IF;
 SELECT * INTO src FROM hoop_dm_private.capture_media_object(NEW.storage_path,NEW.sender_id,NEW.kind,NEW.size_bytes);
 IF NOT FOUND THEN RAISE EXCEPTION 'Private attachment unavailable' USING ERRCODE='42501'; END IF;
 IF NEW.rendition_path IS NOT NULL THEN
  SELECT * INTO rend FROM hoop_dm_private.capture_media_object(NEW.rendition_path,NEW.sender_id,NEW.kind,NULL);
  IF NOT FOUND THEN RAISE EXCEPTION 'Private rendition unavailable' USING ERRCODE='42501'; END IF;
  rid:=rend.object_id; rv:=rend.object_version;
 END IF;
 INSERT INTO hoop_dm_private.media_object_bindings VALUES(NEW.id,src.object_id,src.object_version,rid,rv);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.bind_private_media() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER bind_private_media AFTER INSERT ON hoop_dm_private.message_attachments
 FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.bind_private_media();
CREATE FUNCTION hoop_dm_private.immutable_private_media()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF (NEW.id,NEW.message_id,NEW.conversation_id,NEW.sender_id,NEW.kind,NEW.storage_path,NEW.rendition_path,NEW.size_bytes)
 IS DISTINCT FROM (OLD.id,OLD.message_id,OLD.conversation_id,OLD.sender_id,OLD.kind,OLD.storage_path,OLD.rendition_path,OLD.size_bytes)
 THEN RAISE EXCEPTION 'Private attachment identity is immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.immutable_private_media() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER immutable_private_media BEFORE UPDATE ON hoop_dm_private.message_attachments
 FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.immutable_private_media();
CREATE OR REPLACE FUNCTION hoop_dm_private.media_read_ok(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid; att hoop_dm_private.message_attachments; binding hoop_dm_private.media_object_bindings; src record; rend record;
BEGIN
 IF NOT hoop_dm_private.valid_media_path(p_name) THEN RETURN false; END IF;
 a:=hoop_dm_private.actor();
 SELECT * INTO att FROM hoop_dm_private.message_attachments x WHERE x.storage_path=p_name OR x.rendition_path=p_name;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM hoop_dm_private.peer(att.conversation_id,a);
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND media_enabled
 AND (att.kind<>'video' OR media_video_enabled))
 OR EXISTS(SELECT FROM hoop_dm_private.message_hidden h WHERE h.message_id=att.message_id AND h.member_id=a)
 THEN RETURN false; END IF;
 SELECT * INTO binding FROM hoop_dm_private.media_object_bindings WHERE attachment_id=att.id;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO src FROM hoop_dm_private.capture_media_object(att.storage_path,att.sender_id,att.kind,att.size_bytes);
 IF NOT FOUND OR (src.object_id,src.object_version) IS DISTINCT FROM (binding.source_id,binding.source_version) THEN RETURN false; END IF;
 IF att.rendition_path IS NOT NULL THEN
  SELECT * INTO rend FROM hoop_dm_private.capture_media_object(att.rendition_path,att.sender_id,att.kind,NULL);
  IF NOT FOUND OR (rend.object_id,rend.object_version) IS DISTINCT FROM (binding.rendition_id,binding.rendition_version) THEN RETURN false; END IF;
 END IF;
 RETURN true;
EXCEPTION WHEN insufficient_privilege OR invalid_text_representation THEN RETURN false;
END $f$;
CREATE OR REPLACE FUNCTION hoop_dm_private.media_read_bound_ok(p_name text,p_id uuid,p_version text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoop_dm_private.media_read_ok(p_name) AND EXISTS(
 SELECT FROM hoop_dm_private.message_attachments a JOIN hoop_dm_private.media_object_bindings b ON b.attachment_id=a.id
 WHERE (a.storage_path=p_name AND b.source_id=p_id AND b.source_version=p_version)
 OR (a.rendition_path=p_name AND b.rendition_id=p_id AND b.rendition_version=p_version))
$f$;
-- Restrictive policies prevent other permissive bucket policies from bypassing
-- the participant and immutable-version checks. Keep media_enabled false.
CREATE POLICY dm_private_media_insert_fence ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(bucket_id IS DISTINCT FROM 'hoop-dm-media' OR
 (owner_id=auth.uid()::text AND hoop_dm_private.media_upload_ok(name)));
CREATE POLICY dm_private_media_read_fence ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
 USING(bucket_id IS DISTINCT FROM 'hoop-dm-media' OR
 (archived_at IS NULL AND NOT is_delete_marker AND NOT is_versioned AND hoop_dm_private.media_read_bound_ok(name,id,version)));
CREATE POLICY dm_private_media_anon_fence ON storage.objects AS RESTRICTIVE FOR ALL TO anon
 USING(bucket_id IS DISTINCT FROM 'hoop-dm-media') WITH CHECK(bucket_id IS DISTINCT FROM 'hoop-dm-media');
CREATE POLICY dm_private_media_update_fence ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(bucket_id IS DISTINCT FROM 'hoop-dm-media') WITH CHECK(bucket_id IS DISTINCT FROM 'hoop-dm-media');
CREATE POLICY dm_private_media_delete_fence ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING(bucket_id IS DISTINCT FROM 'hoop-dm-media');
DROP POLICY hoop_dm_media_emergency_hold ON storage.objects;
COMMIT;

-- REVIEW ONLY. No hosted execution authorized. Preserve text DM/request and
-- all switch values; no scan is performed or marked clean by this candidate.
-- Requires exact Storage contract and isolated fixture before promotion.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '20s';
DO $guard$
DECLARE x record;
BEGIN
 FOR x IN SELECT * FROM (VALUES
 ('hoop_dm_private.media_upload_ok(text)'::regprocedure,'48c6cc6c25fb405589432e6bf63b4ee1'),
 ('hoop_dm_private.media_read_ok(text)'::regprocedure,'19ca3b21e60ef123990603b9f751ed83'),
 ('hoop_dm_private.media_delete_ok(text)'::regprocedure,'0a643cf9cf88d877e0744922cfef2606'),
 ('hoop_dm_private.claim_dm_media_scan(uuid)'::regprocedure,'e827e1ffb99fbc87d660b33d16c2a113'),
 ('hoop_dm_private.finish_dm_media_scan(uuid,uuid,text,text)'::regprocedure,'c15808ccd8eb8aff7b0a3e12bdbfdee3'),
 ('public.hoop_dm_media_access(uuid)'::regprocedure,'101c0fcc461e46f28a2ce338872ba032')) v(fn,h)
 LOOP
  IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=x.fn AND md5(p.prosrc)=x.h
       AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND pg_get_userbyid(p.proowner)='postgres')
  THEN RAISE EXCEPTION 'DM immutable access baseline changed'; END IF;
 END LOOP;
 -- #1798 containment is now installed; this candidate may never reopen
 -- the bucket or flip media on. Exact live policy + active text/master guard.
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled)
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
 AND policyname='hoop_dm_media_emergency_hold' AND permissive='RESTRICTIVE' AND cmd='ALL'
 AND roles=ARRAY['anon','authenticated']::name[]
 AND qual='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)'
 AND with_check='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)')
 THEN RAISE EXCEPTION 'DM emergency containment missing or changed'; END IF;
 -- No backfill from a mutable path. Existing work requires separate review.
 IF EXISTS(SELECT FROM hoop_dm_private.machine_scans)
 OR EXISTS(SELECT FROM hoop_dm_private.message_attachments)
 THEN RAISE EXCEPTION 'DM existing attachments/scans require independent reconciliation'; END IF;
END $guard$;
ALTER TABLE hoop_dm_private.machine_scans
 ADD COLUMN source_id uuid NOT NULL,
 ADD COLUMN source_version text NOT NULL CHECK(length(source_version) BETWEEN 1 AND 256),
 ADD COLUMN rendition_id uuid,
 ADD COLUMN rendition_version text CHECK(length(rendition_version) BETWEEN 1 AND 256),
 ADD CHECK((rendition_id IS NULL)=(rendition_version IS NULL));

-- Exact path grammar, not just UUID substring or client-supplied address.
CREATE FUNCTION hoop_dm_private.valid_media_path(p_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $f$
 SELECT coalesce(p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[A-Za-z0-9_.-]{1,200}$' AND strpos(p_name,'..')=0,false)
$f$;

-- Upload is only for eligible sender drafts, not paths/attachment IDs already
-- referenced by messages. No implicit publication or overwrite.
CREATE OR REPLACE FUNCTION hoop_dm_private.media_upload_ok(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid; b uuid; parts text[]; cid uuid; aid uuid;
BEGIN
 IF NOT hoop_dm_private.valid_media_path(p_name) THEN RETURN false; END IF;
 a:=hoop_dm_private.actor(); parts:=hoop_dm_private.media_path_parts(p_name);
 IF parts[2]<>a::text THEN RETURN false; END IF;
 cid:=parts[1]::uuid; aid:=parts[3]::uuid;
 b:=hoop_dm_private.peer(cid,a);
 RETURN EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND media_enabled)
 AND EXISTS(SELECT FROM public.profiles WHERE id=a AND moderation_status='normal')
 AND EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id=cid AND (c.status='accepted' OR (c.status='pending' AND c.started_by=a)))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_attachments att WHERE att.id=aid OR att.storage_path=p_name OR att.rendition_path=p_name);
EXCEPTION WHEN insufficient_privilege OR invalid_text_representation THEN RETURN false;
END $f$;

-- Client may not remove or replace a referenced item. Cleanup of unreferenced
-- own draft is permitted only to a current eligible sender by this helper;
-- Storage API's separate SELECT requirement may still refuse draft removal.
CREATE OR REPLACE FUNCTION hoop_dm_private.media_delete_ok(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid; parts text[]; cid uuid; aid uuid;
BEGIN
 IF NOT hoop_dm_private.valid_media_path(p_name) THEN RETURN false; END IF;
 a:=hoop_dm_private.actor(); parts:=hoop_dm_private.media_path_parts(p_name);
 IF parts[2]<>a::text THEN RETURN false; END IF;
 cid:=parts[1]::uuid; aid:=parts[3]::uuid;
 PERFORM hoop_dm_private.peer(cid,a);
 RETURN NOT EXISTS(SELECT FROM hoop_dm_private.message_attachments att WHERE att.id=aid OR att.storage_path=p_name OR att.rendition_path=p_name);
EXCEPTION WHEN insufficient_privilege OR invalid_text_representation THEN RETURN false;
END $f$;

-- Metadata-only lookup. No Storage writes. Require exact owner and unique
-- active object, allowed MIME, actual bounded size and matching declared size
-- for primary source. Refuse ambiguous or incomplete Storage metadata.
CREATE FUNCTION hoop_dm_private.capture_media_object(p_path text,p_owner uuid,p_kind text,p_size bigint)
RETURNS TABLE(object_id uuid,object_version text)
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT o.id,o.version FROM storage.objects o JOIN storage.buckets b ON b.id=o.bucket_id
 WHERE o.bucket_id='hoop-dm-media' AND b.public=false AND o.name=p_path AND o.owner_id=p_owner::text
 AND o.archived_at IS NULL AND NOT o.is_delete_marker AND NOT o.is_versioned
 AND length(o.version) BETWEEN 1 AND 256
 AND CASE WHEN o.metadata->>'size' ~ '^[0-9]{1,9}$' THEN (o.metadata->>'size')::bigint BETWEEN 1 AND 104857600 AND (p_size IS NULL OR (o.metadata->>'size')::bigint=p_size) ELSE false END
 AND CASE p_kind WHEN 'photo' THEN o.metadata->>'mimetype' IN ('image/jpeg','image/png','image/webp')
 WHEN 'video' THEN o.metadata->>'mimetype' IN ('video/mp4','video/webm','video/quicktime')
 WHEN 'voice' THEN o.metadata->>'mimetype' IN ('audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm') ELSE false END
 AND 1=(SELECT count(*) FROM storage.objects x WHERE x.bucket_id=o.bucket_id AND x.name=o.name AND x.archived_at IS NULL AND NOT x.is_delete_marker AND NOT x.is_versioned)
$f$;

CREATE FUNCTION hoop_dm_private.scan_objects_match(p_attachment uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoop_dm_private.message_attachments a
 JOIN hoop_dm_private.machine_scans s ON s.attachment_id=a.id
 CROSS JOIN LATERAL hoop_dm_private.capture_media_object(a.storage_path,a.sender_id,a.kind,a.size_bytes) v
 WHERE a.id=p_attachment AND s.storage_path=a.storage_path AND a.size_bytes BETWEEN 1 AND 104857600
 AND (v.object_id,v.object_version)=(s.source_id,s.source_version)
 AND ((a.rendition_path IS NULL AND s.rendition_id IS NULL AND s.rendition_version IS NULL)
 OR (a.rendition_path IS NOT NULL AND EXISTS(SELECT FROM hoop_dm_private.capture_media_object(a.rendition_path,a.sender_id,a.kind,NULL) r WHERE (r.object_id,r.object_version)=(s.rendition_id,s.rendition_version)))))
$f$;

-- The merged legacy #1805 CLI uses ordinary path reads and an unapproved public API.
-- Keep its DB contract permanently inert on this candidate, even if its flag is stale.
CREATE OR REPLACE FUNCTION hoop_dm_private.claim_dm_media_scan(p_attachment_id uuid)
 RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT jsonb_build_object('state','disabled')
$f$;
CREATE OR REPLACE FUNCTION hoop_dm_private.finish_dm_media_scan(p_attachment_id uuid,p_scan_id uuid,p_evidence_sha256 text,p_decision text)
 RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$ SELECT false $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.claim_dm_media_scan(uuid),hoop_dm_private.finish_dm_media_scan(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_machine_moderator;
CREATE ROLE hoopcheck_dm_immutable_moderator NOLOGIN NOINHERIT;
GRANT USAGE ON SCHEMA hoop_dm_private TO hoopcheck_dm_immutable_moderator;

CREATE FUNCTION hoop_dm_private.claim_dm_media_scan_v2(p_attachment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE att hoop_dm_private.message_attachments;s hoop_dm_private.machine_scans;src record;rend record;rid uuid;rv text;now_at timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_dm_immutable_moderator' THEN RETURN NULL; END IF;
 PERFORM FROM hoop_dm_private.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','disabled'); END IF;
 SELECT * INTO att FROM hoop_dm_private.message_attachments WHERE id=p_attachment_id AND moderation_state='pending' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND media_enabled AND (att.kind<>'video' OR media_video_enabled))
 OR att.size_bytes IS NULL OR NOT hoop_dm_private.member_ok(att.sender_id)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id=att.conversation_id AND att.sender_id IN(c.participant_a_id,c.participant_b_id)
 AND hoop_dm_private.member_ok(c.participant_a_id) AND hoop_dm_private.member_ok(c.participant_b_id) AND NOT hoop_dm_private.blocked(c.participant_a_id,c.participant_b_id))
 THEN RETURN jsonb_build_object('state','held'); END IF;
 SELECT * INTO src FROM hoop_dm_private.capture_media_object(att.storage_path,att.sender_id,att.kind,att.size_bytes);
 IF NOT FOUND THEN RETURN jsonb_build_object('state','held'); END IF;
 IF att.rendition_path IS NOT NULL THEN
  SELECT * INTO rend FROM hoop_dm_private.capture_media_object(att.rendition_path,att.sender_id,att.kind,NULL);
  IF NOT FOUND THEN RETURN jsonb_build_object('state','held'); END IF;
  rid:=rend.object_id;rv:=rend.object_version;
 END IF;
 now_at:=clock_timestamp();
 INSERT INTO hoop_dm_private.machine_scans(attachment_id,storage_path,source_id,source_version,rendition_id,rendition_version,claimed_at,expires_at)
 VALUES(att.id,att.storage_path,src.object_id,src.object_version,rid,rv,now_at,now_at+interval '5 minutes')
 ON CONFLICT (attachment_id) DO NOTHING RETURNING * INTO s;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','held'); END IF;
 RETURN jsonb_build_object('state','claimed','evidence_contract','immutable-dm-v2','attachment_id',att.id,'scan_id',s.scan_id,'kind',att.kind,'owner_id',att.sender_id,
 'storage_path',att.storage_path,'source_id',s.source_id,'source_version',s.source_version,
 'rendition_path',att.rendition_path,'rendition_id',s.rendition_id,'rendition_version',s.rendition_version,
 'size_bytes',att.size_bytes,'duration_seconds',att.duration_seconds,'expires_at',s.expires_at);
END $f$;

-- The v2 machine-role-only signature refuses stale legacy finish calls.
-- Exact bound object identities and the verified classifier receipt hash are mandatory. No worker or verdict
-- fabrication is introduced here. Any actual classifier must cover both source
-- and rendition and bind their byte digests into its evidence document.
CREATE FUNCTION hoop_dm_private.finish_dm_media_scan_v2(p_attachment_id uuid,p_scan_id uuid,p_evidence_sha256 text,p_decision text,p_contract text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE s hoop_dm_private.machine_scans;att hoop_dm_private.message_attachments;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_dm_immutable_moderator'
 OR p_contract IS DISTINCT FROM 'immutable-dm-v2'
 OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[a-f0-9]{64}$'
 OR p_decision IS NULL OR p_decision NOT IN('clean','held','rejected') THEN RETURN false; END IF;
 PERFORM FROM hoop_dm_private.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO att FROM hoop_dm_private.message_attachments WHERE id=p_attachment_id AND moderation_state='pending' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO s FROM hoop_dm_private.machine_scans WHERE attachment_id=p_attachment_id AND scan_id=p_scan_id AND decision='claimed' FOR UPDATE;
 IF NOT FOUND OR s.expires_at<=clock_timestamp() OR NOT hoop_dm_private.scan_objects_match(p_attachment_id)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND media_enabled AND (att.kind<>'video' OR media_video_enabled))
 OR NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id=att.conversation_id
 AND hoop_dm_private.member_ok(c.participant_a_id) AND hoop_dm_private.member_ok(c.participant_b_id) AND NOT hoop_dm_private.blocked(c.participant_a_id,c.participant_b_id))
 THEN RETURN false; END IF;
 UPDATE hoop_dm_private.machine_scans SET decision=p_decision,evidence_sha256=p_evidence_sha256,finished_at=clock_timestamp()
 WHERE attachment_id=p_attachment_id AND scan_id=p_scan_id AND decision='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE hoop_dm_private.message_attachments SET moderation_state=p_decision WHERE id=p_attachment_id;
 RETURN true;
END $f$;

REVOKE ALL ON FUNCTION hoop_dm_private.claim_dm_media_scan_v2(uuid),hoop_dm_private.finish_dm_media_scan_v2(uuid,uuid,text,text,text)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_machine_moderator;
GRANT EXECUTE ON FUNCTION hoop_dm_private.claim_dm_media_scan_v2(uuid),hoop_dm_private.finish_dm_media_scan_v2(uuid,uuid,text,text,text) TO hoopcheck_dm_immutable_moderator;

CREATE OR REPLACE FUNCTION hoop_dm_private.media_read_ok(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid;att hoop_dm_private.message_attachments;
BEGIN
 IF NOT hoop_dm_private.valid_media_path(p_name) THEN RETURN false; END IF;
 a:=hoop_dm_private.actor();
 SELECT * INTO att FROM hoop_dm_private.message_attachments x WHERE (x.storage_path=p_name OR x.rendition_path=p_name) AND x.moderation_state='clean';
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM hoop_dm_private.peer(att.conversation_id,a);
 RETURN EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND media_enabled AND (att.kind<>'video' OR media_video_enabled))
 AND EXISTS(SELECT FROM hoop_dm_private.machine_scans s WHERE s.attachment_id=att.id AND s.decision='clean' AND s.evidence_sha256 IS NOT NULL)
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_hidden h WHERE h.message_id=att.message_id AND h.member_id=a)
 AND hoop_dm_private.scan_objects_match(att.id);
EXCEPTION WHEN insufficient_privilege OR invalid_text_representation THEN RETURN false;
END $f$;

CREATE OR REPLACE FUNCTION public.hoop_dm_media_access(p_attachment_id uuid)
RETURNS TABLE(storage_path text,rendition_path text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE att hoop_dm_private.message_attachments;
BEGIN
 SELECT * INTO att FROM hoop_dm_private.message_attachments WHERE id=p_attachment_id;
 IF NOT FOUND OR NOT hoop_dm_private.media_read_ok(att.storage_path)
 OR (att.rendition_path IS NOT NULL AND NOT hoop_dm_private.media_read_ok(att.rendition_path))
 THEN RAISE EXCEPTION 'Attachment unavailable' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT att.storage_path,att.rendition_path;
END $f$;

-- Extra object-level bound proof: neither archive nor mismatching row with a
-- reused path may satisfy the Storage policy, independent of URL mint route.
CREATE FUNCTION hoop_dm_private.media_read_bound_ok(p_name text,p_id uuid,p_version text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoop_dm_private.media_read_ok(p_name) AND EXISTS(
 SELECT FROM hoop_dm_private.message_attachments a JOIN hoop_dm_private.machine_scans s ON s.attachment_id=a.id
 WHERE s.decision='clean' AND ((a.storage_path=p_name AND s.source_id=p_id AND s.source_version=p_version)
 OR (a.rendition_path=p_name AND s.rendition_id=p_id AND s.rendition_version=p_version)))
$f$;
-- Existing helper checks sender path; add physical Storage owner check.
-- Storage owner_id is populated by the reviewed signed upload transport.
-- Exact hosted trajectory still requires signed Storage acceptance; this
-- candidate does not remove the emergency restrictive policy.
DROP POLICY hoop_dm_media_insert ON storage.objects;
CREATE POLICY hoop_dm_media_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='hoop-dm-media' AND owner_id=auth.uid()::text AND hoop_dm_private.media_upload_ok(name));
DROP POLICY hoop_dm_media_delete ON storage.objects;
CREATE POLICY hoop_dm_media_delete ON storage.objects FOR DELETE TO authenticated
 USING(bucket_id='hoop-dm-media' AND owner_id=auth.uid()::text AND hoop_dm_private.media_delete_ok(name));
DROP POLICY hoop_dm_media_select ON storage.objects;
CREATE POLICY hoop_dm_media_select ON storage.objects FOR SELECT TO authenticated
 USING (bucket_id='hoop-dm-media' AND archived_at IS NULL AND NOT is_delete_marker AND NOT is_versioned AND hoop_dm_private.media_read_bound_ok(name,id,version));
REVOKE ALL ON FUNCTION hoop_dm_private.valid_media_path(text),hoop_dm_private.capture_media_object(text,uuid,text,bigint),hoop_dm_private.scan_objects_match(uuid),hoop_dm_private.media_read_bound_ok(text,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_machine_moderator;
GRANT EXECUTE ON FUNCTION hoop_dm_private.media_read_bound_ok(text,uuid,text) TO authenticated;
-- Refuse completion if the separately installed hold is not still exact.
DO $hold_guard$ BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled)
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
 AND policyname='hoop_dm_media_emergency_hold' AND permissive='RESTRICTIVE' AND cmd='ALL'
 AND roles=ARRAY['anon','authenticated']::name[]
 AND qual='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)'
 AND with_check='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)')
 THEN RAISE EXCEPTION 'DM emergency containment must remain exact'; END IF;
END $hold_guard$;
COMMIT;

-- REVIEW ONLY. Exact inline comment media appendix to a future job scope.
-- Existing scopes/worker/manifest/download routes unchanged. No live grants,
-- flags, schedules, or policy change. Depends on the detached BYTEA candidate.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF to_regclass('hoopcheck_export_private.jobs') IS NULL
 OR to_regclass('hoopcheck_export_private.policy') IS NULL
 OR to_regprocedure('hoopcheck_export_private.verified_owner()') IS NULL
 OR to_regclass('hoopcheck_comment_attachment_private.inline_media') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regprocedure('hoopcheck_comment_attachment_private.inline_owned_export(uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Inline comment export prerequisites unavailable'; END IF;
END $guard$;
CREATE TABLE hoopcheck_export_private.inline_comment_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 accepted_scope text CHECK(accepted_scope='owned-records-v9-comment-media'),
 max_objects integer CHECK(max_objects BETWEEN 1 AND 200),
 CHECK(NOT enabled OR (accepted_scope IS NOT NULL AND max_objects IS NOT NULL))
);
INSERT INTO hoopcheck_export_private.inline_comment_policy DEFAULT VALUES;
CREATE TABLE hoopcheck_export_private.inline_comment_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 job_id uuid NOT NULL REFERENCES hoopcheck_export_private.jobs(id) ON DELETE CASCADE,
 attachment_id uuid NOT NULL,
 post_id uuid NOT NULL,
 comment_id uuid NOT NULL,
 media_type text NOT NULL CHECK(media_type IN ('image/jpeg','image/png','image/gif')),
 canonical_sha text NOT NULL CHECK(canonical_sha ~ '^[0-9a-f]{64}$'),
 byte_count integer NOT NULL CHECK(byte_count BETWEEN 1 AND 2097152),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(job_id,attachment_id)
);
CREATE INDEX inline_comment_items_page ON hoopcheck_export_private.inline_comment_items(job_id,id);
ALTER TABLE hoopcheck_export_private.inline_comment_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_export_private.inline_comment_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.inline_comment_items FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_export_private.inline_comment_job(p_owner uuid,p_job uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p_owner IS NOT NULL AND p_job IS NOT NULL
 AND EXISTS(SELECT FROM hoopcheck_export_private.jobs j
  JOIN hoopcheck_export_private.policy p ON p.singleton AND p.enabled AND p.scope_version=j.scope_version
  JOIN hoopcheck_export_private.inline_comment_policy q ON q.singleton AND q.enabled AND q.accepted_scope=j.scope_version
  WHERE j.id=p_job AND j.owner_id=p_owner AND j.scope_version='owned-records-v9-comment-media' AND j.state='ready' AND j.expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.inline_comment_job(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Exact isolated adapter only: the reviewed future worker provides p_owner
-- from the verified job and p_attachment from independently reviewed data.
CREATE FUNCTION hoopcheck_export_private.record_inline_comment_approval(p_owner uuid,p_job uuid,p_attachment uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE cap integer; receipt uuid; binding record; n integer;
BEGIN
 IF p_owner IS NULL OR p_attachment IS NULL OR p_job IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT hoopcheck_export_private.inline_comment_job(p_owner,p_job) THEN RETURN NULL; END IF;
 SELECT max_objects INTO cap FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND enabled FOR SHARE;
 IF cap IS NULL THEN RETURN NULL; END IF;
 SELECT m.* INTO binding FROM hoopcheck_comment_attachment_private.inline_owned_export(p_owner,p_attachment) m;
 IF NOT FOUND OR binding.attachment_id IS DISTINCT FROM p_attachment OR binding.post_id IS NULL OR binding.comment_id IS NULL
 OR binding.canonical_sha IS NULL OR binding.canonical_sha !~ '^[0-9a-f]{64}$'
 OR binding.media_type IS NULL OR binding.media_type NOT IN ('image/jpeg','image/png','image/gif')
 OR binding.media_base64 IS NULL OR length(binding.media_base64) NOT BETWEEN 4 AND 2835000 THEN RETURN NULL; END IF;
 n:=octet_length(decode(binding.media_base64,'base64'));
 IF n NOT BETWEEN 1 AND 2097152 THEN RETURN NULL; END IF;
 SELECT i.id INTO receipt FROM hoopcheck_export_private.inline_comment_items i
 WHERE i.job_id=p_job AND i.attachment_id=p_attachment AND i.post_id=binding.post_id AND i.comment_id=binding.comment_id
  AND i.media_type=binding.media_type AND i.canonical_sha=binding.canonical_sha AND i.byte_count=n;
 IF FOUND THEN RETURN receipt; END IF;
 IF EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=p_job AND i.attachment_id=p_attachment)
 OR (SELECT count(*) FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=p_job)>=cap
 OR NOT hoopcheck_export_private.inline_comment_job(p_owner,p_job) THEN RETURN NULL; END IF;
 INSERT INTO hoopcheck_export_private.inline_comment_items(job_id,attachment_id,post_id,comment_id,media_type,canonical_sha,byte_count)
 VALUES(p_job,p_attachment,binding.post_id,binding.comment_id,binding.media_type,binding.canonical_sha,n) RETURNING id INTO receipt;
 RETURN receipt;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.record_inline_comment_approval(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Opaque approved item. A future private bounded download transport must verify
-- caller account before and after and verify all returned bytes against SHA-256.
-- Scope/version, job status, author ownership and all receipt fields are live.
CREATE FUNCTION hoopcheck_export_private.resolve_inline_comment_export(p_owner uuid,p_job uuid,p_item uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE i hoopcheck_export_private.inline_comment_items; d timestamptz; binding record;
BEGIN
 IF p_item IS NULL OR NOT hoopcheck_export_private.inline_comment_job(p_owner,p_job) THEN RETURN NULL; END IF;
 SELECT * INTO i FROM hoopcheck_export_private.inline_comment_items x WHERE x.id=p_item AND x.job_id=p_job;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT m.* INTO binding FROM hoopcheck_comment_attachment_private.inline_owned_export(p_owner,i.attachment_id) m;
 IF NOT FOUND OR binding.attachment_id IS DISTINCT FROM i.attachment_id OR binding.post_id IS DISTINCT FROM i.post_id
 OR binding.comment_id IS DISTINCT FROM i.comment_id OR binding.media_type IS DISTINCT FROM i.media_type
 OR binding.canonical_sha IS DISTINCT FROM i.canonical_sha OR binding.media_base64 IS NULL
 OR length(binding.media_base64) NOT BETWEEN 4 AND 2835000 OR octet_length(decode(binding.media_base64,'base64'))<>i.byte_count
 OR NOT hoopcheck_export_private.inline_comment_job(p_owner,p_job) THEN RETURN NULL; END IF;
 SELECT expires_at INTO d FROM hoopcheck_export_private.jobs j WHERE j.id=p_job AND j.owner_id=p_owner AND j.expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('item_id',p_item,'owner_id',p_owner,'job_id',p_job,'attachment_id',i.attachment_id,
   'comment_id',i.comment_id,'post_id',i.post_id,'media_type',i.media_type,'canonical_sha',i.canonical_sha,
   'bytes',i.byte_count,'expires_at',d,'media_base64',binding.media_base64);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.resolve_inline_comment_export(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Caller-bound private manifest using the existing verified-owner contract.
-- No bytes, digest, source coordinates, object key or identifying media ID.
CREATE FUNCTION hoopcheck_export_private.inline_comment_manifest(p_job uuid,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=hoopcheck_export_private.verified_owner(); page jsonb; last_id uuid; has_more boolean;
BEGIN
 IF NOT hoopcheck_export_private.inline_comment_job(uid,p_job)
 THEN RAISE EXCEPTION 'Export media unavailable' USING ERRCODE='42501'; END IF;
 WITH reviewed AS (
  SELECT i.id,i.media_type,i.byte_count FROM hoopcheck_export_private.inline_comment_items i
  JOIN hoopcheck_comment_attachment_private.journal j ON j.object_id=i.attachment_id
   AND j.owner=uid AND j.stage='committed' AND j.comment_id=i.comment_id AND j.inline_transport
  JOIN hoopcheck_comment_attachment_private.inline_media m ON m.admission_id=j.admission_id
   AND m.owner=uid AND m.comment_id=i.comment_id AND m.post_id=i.post_id
   AND m.canonical_sha=i.canonical_sha AND m.media_type=i.media_type AND pg_catalog.octet_length(m.media)=i.byte_count
  JOIN public.feed_post_comments c ON c.id=m.comment_id AND c.author_id=uid
   AND c.post_id=m.post_id AND c.parent_id IS NOT DISTINCT FROM m.parent_id
  WHERE i.job_id=p_job AND (p_after IS NULL OR i.id>p_after)
  ORDER BY i.id LIMIT 51
 ), first_page AS (
  SELECT * FROM reviewed ORDER BY id LIMIT 50
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'media_type',media_type,'bytes',byte_count) ORDER BY id),'[]'::jsonb),
        (SELECT f.id FROM first_page f ORDER BY f.id DESC LIMIT 1), (SELECT count(*)>50 FROM reviewed)
 INTO page,last_id,has_more FROM first_page;
 IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
 OR NOT hoopcheck_export_private.inline_comment_job(uid,p_job)
 THEN RAISE EXCEPTION 'Export media unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('version','inline-comment-media-v1','job_id',p_job,'complete',false,
   'items',page,'next_after',CASE WHEN has_more THEN last_id ELSE NULL END);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.inline_comment_manifest(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Existing lifecycle retains the job row after expiry/cancel. Scrub this
-- private sidecar when the verified existing transition revokes the job.
CREATE FUNCTION hoopcheck_export_private.scrub_inline_comment_job()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 DELETE FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=NEW.id;
 RETURN NEW;
END $f$;
CREATE TRIGGER scrub_inline_comment_job AFTER UPDATE OF state ON hoopcheck_export_private.jobs
FOR EACH ROW WHEN (OLD.state IS DISTINCT FROM NEW.state AND NEW.state IN ('cancelled','expired','failed'))
EXECUTE FUNCTION hoopcheck_export_private.scrub_inline_comment_job();
REVOKE ALL ON FUNCTION hoopcheck_export_private.scrub_inline_comment_job() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;


-- REVIEW ONLY. Apply after exact target and disabled attachment journal
-- candidates, and prove export/erasure before enabling either readiness flag.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$ BEGIN
 IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL
 OR to_regclass('hoopcheck_comment_attachment_private.journal') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regprocedure('public.hoopfeed_exact_comment(uuid,uuid)') IS NULL
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid=to_regclass('storage.objects') AND relrowsecurity)
 THEN RAISE EXCEPTION 'Exact comment/storage/erasure baseline missing'; END IF;
END $guard$;
ALTER TABLE hoopcheck_comment_attachment_private.policy ADD COLUMN lifecycle_accepted boolean NOT NULL DEFAULT false;
ALTER TABLE hoopcheck_comment_attachment_private.journal ADD COLUMN comment_id uuid UNIQUE,
 ADD COLUMN reviewed_text_sha text CHECK(reviewed_text_sha ~ '^[0-9a-f]{64}$');
ALTER TABLE hoopcheck_comment_attachment_private.journal DROP CONSTRAINT journal_stage_check,
 ADD CONSTRAINT journal_stage_check CHECK(stage IN ('admitted','claimed','stored','sealed','committed','abandoned','removed'));
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('hoopfeed-private-comment-media','hoopfeed-private-comment-media',false,2097152,ARRAY['image/jpeg','image/png','image/gif']);
CREATE POLICY comment_private_no_client_objects ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated,anon
 USING(bucket_id<>'hoopfeed-private-comment-media')
 WITH CHECK(bucket_id<>'hoopfeed-private-comment-media');
CREATE FUNCTION hoopcheck_comment_attachment_private.publishing_allowed()
RETURNS boolean LANGUAGE sql VOLATILE SET search_path='' AS $f$
 SELECT coalesce((SELECT p.enabled AND p.lifecycle_accepted FROM hoopcheck_comment_attachment_private.policy p WHERE singleton FOR SHARE),false)
$f$;
CREATE FUNCTION hoopcheck_comment_attachment_private.object_key(p_owner uuid,p_object uuid,p_type text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $f$
 SELECT p_owner::text||'/comments/'||p_object::text||CASE p_type WHEN 'image/jpeg' THEN '.jpg' WHEN 'image/png' THEN '.png' WHEN 'image/gif' THEN '.gif' END
$f$;
CREATE FUNCTION hoopcheck_comment_attachment_private.object_identity(p_key text,p_type text)
RETURNS text LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT o.id::text||':'||o.version::text FROM storage.objects o
 WHERE o.bucket_id='hoopfeed-private-comment-media' AND o.name=p_key AND o.version IS NOT NULL
 AND o.metadata->>'mimetype'=p_type
 AND CASE WHEN o.metadata->>'size' ~ '^[0-9]{1,7}$' THEN (o.metadata->>'size')::int BETWEEN 1 AND 2097152 ELSE false END
$f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.publishing_allowed(),hoopcheck_comment_attachment_private.object_key(uuid,uuid,text),
 hoopcheck_comment_attachment_private.object_identity(text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.hoopfeed_comment_attachment_ready()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoopcheck_comment_attachment_private.publishing_allowed()
$f$;

-- The trusted reviewer binds precisely the text it scanned to an existing
-- original/canonical proof; the text itself is not retained in staging.
CREATE FUNCTION public.hoopfeed_comment_attachment_record_text(p_owner uuid,p_admission uuid,p_proof uuid,p_text_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF p_owner IS NULL OR p_proof IS NULL OR p_text_sha IS NULL OR p_text_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_comment_attachment_private.publishing_allowed()
 OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR j.stage<>'claimed' OR j.review_proof IS DISTINCT FROM p_proof OR j.expires_at<=statement_timestamp() THEN RETURN false; END IF;
 IF j.reviewed_text_sha IS NOT NULL THEN RETURN j.reviewed_text_sha=p_text_sha; END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET reviewed_text_sha=p_text_sha WHERE w.admission_id=j.admission_id;
 RETURN true;
END $f$;

-- Only the backend gets staging locators. There are no user-provided paths.
CREATE FUNCTION public.hoopfeed_comment_attachment_worker_locator(p_owner uuid,p_admission uuid)
RETURNS TABLE(stage text,object_id uuid,object_key text,media_type text,media_sha text,storage_version text,reviewed_text_sha text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT w.stage,w.object_id,k.path,w.media_type,w.canonical_sha,
 hoopcheck_comment_attachment_private.object_identity(k.path,w.media_type),w.reviewed_text_sha
 FROM hoopcheck_comment_attachment_private.journal w
 CROSS JOIN LATERAL (SELECT hoopcheck_comment_attachment_private.object_key(w.owner,w.object_id,w.media_type) path) k
 WHERE w.owner=p_owner AND w.admission_id=p_admission AND w.stage IN ('claimed','stored','sealed')
 AND w.review_proof IS NOT NULL AND w.reviewed_text_sha IS NOT NULL AND w.expires_at>statement_timestamp()
 AND hoopcheck_comment_attachment_private.publishing_allowed() AND hoopcheck_comment_attachment_private.live(w.owner,w.session_id)
$f$;

-- Exactly one comment and its durable visibility binding share a transaction.
-- An ambiguous HTTP response can replay only the original persisted receipt.
CREATE FUNCTION public.hoopfeed_comment_attachment_publish(p_admission uuid,p_post uuid,p_parent uuid,p_submission_sha text,p_text text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); j hoopcheck_comment_attachment_private.journal; new_comment uuid; object_version text;
BEGIN
 IF actor IS NULL OR p_text IS NULL OR char_length(p_text) NOT BETWEEN 1 AND 1000 OR btrim(p_text)=''
 OR p_post IS NULL OR p_submission_sha IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=actor AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_comment_attachment_private.publishing_allowed()
 OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR (auth.jwt()->>'session_id') IS DISTINCT FROM j.session_id::text
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=actor AND u.email_confirmed_at IS NOT NULL)
 OR j.post_id<>p_post OR j.parent_id IS DISTINCT FROM p_parent OR j.submitted_sha<>p_submission_sha
 OR j.reviewed_text_sha IS DISTINCT FROM pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text,'UTF8')),'hex')
 OR public.hoopfeed_comment_attachment_target(j.post_id,j.parent_id) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 IF j.stage='committed' THEN
  IF EXISTS(SELECT FROM public.hoopfeed_exact_comment(j.post_id,j.comment_id)) THEN RETURN j.comment_id; END IF;
  RETURN NULL;
 END IF;
 IF j.stage NOT IN ('stored','sealed') OR j.expires_at<=statement_timestamp() OR j.review_proof IS NULL OR j.comment_id IS NOT NULL THEN RETURN NULL; END IF;
 object_version:=hoopcheck_comment_attachment_private.object_identity(
   hoopcheck_comment_attachment_private.object_key(j.owner,j.object_id,j.media_type),j.media_type);
 IF object_version IS NULL OR object_version IS DISTINCT FROM j.storage_version THEN RETURN NULL; END IF;
 INSERT INTO public.feed_post_comments(post_id,author_id,parent_id,body) VALUES(j.post_id,j.owner,j.parent_id,p_text) RETURNING id INTO new_comment;
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='committed',comment_id=new_comment WHERE w.admission_id=j.admission_id;
 RETURN new_comment;
END $f$;

-- A caller sees only authorized opaque receipt IDs. No storage paths are
-- accessible from authenticated RPC. The backend resolves after that check.
CREATE FUNCTION public.hoopfeed_comment_attachment_presence(p_post uuid,p_ids uuid[])
RETURNS TABLE(comment_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT w.comment_id FROM hoopcheck_comment_attachment_private.journal w
 JOIN LATERAL public.hoopfeed_exact_comment(p_post,w.comment_id) c ON c.author_id=w.owner AND c.parent_id IS NOT DISTINCT FROM w.parent_id
 WHERE p_post IS NOT NULL AND cardinality(p_ids) BETWEEN 1 AND 100 AND w.comment_id=ANY(p_ids)
 AND hoopcheck_comment_attachment_private.publishing_allowed()
 AND w.stage='committed' AND w.post_id=p_post AND public.hoopfeed_comment_attachment_target(p_post,w.parent_id) IS TRUE
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=w.owner)
$f$;
CREATE FUNCTION public.hoopfeed_comment_attachment_committed_locator(p_post uuid,p_comment uuid)
RETURNS TABLE(object_key text,media_type text,media_sha text,storage_version text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT k.path,w.media_type,w.canonical_sha,w.storage_version FROM hoopcheck_comment_attachment_private.journal w
 CROSS JOIN LATERAL (SELECT hoopcheck_comment_attachment_private.object_key(w.owner,w.object_id,w.media_type) path) k
 WHERE w.stage='committed' AND w.post_id=p_post AND w.comment_id=p_comment AND hoopcheck_comment_attachment_private.publishing_allowed()
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=w.owner)
 AND w.storage_version=hoopcheck_comment_attachment_private.object_identity(k.path,w.media_type)
$f$;
-- No upload was claimed for a rejected intake. Keep the throttling tombstone
-- but never manufacture a storage receipt or enter the object cleanup queue.
CREATE FUNCTION public.hoopfeed_comment_attachment_close_unclaimed(p_owner uuid,p_admission uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF p_owner IS NULL OR p_admission IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='removed'
 WHERE w.owner=p_owner AND w.admission_id=p_admission AND w.stage='admitted' AND w.review_proof IS NULL;
 RETURN FOUND;
END $f$;
CREATE FUNCTION public.hoopfeed_comment_attachment_receipt_status(p_admission uuid)
RETURNS text LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT CASE WHEN w.stage='removed' OR (w.expires_at<=statement_timestamp() AND w.stage<>'committed') THEN 'closed' ELSE 'pending' END
 FROM hoopcheck_comment_attachment_private.journal w
 WHERE w.owner=auth.uid() AND w.admission_id=p_admission AND w.session_id::text=auth.jwt()->>'session_id'
 AND hoopcheck_comment_attachment_private.publishing_allowed() AND public.hoopfeed_comment_attachment_target(w.post_id,w.parent_id) IS TRUE
$f$;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_close_unclaimed(uuid,uuid),public.hoopfeed_comment_attachment_receipt_status(uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_close_unclaimed(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_receipt_status(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_ready(),public.hoopfeed_comment_attachment_record_text(uuid,uuid,uuid,text),
 public.hoopfeed_comment_attachment_worker_locator(uuid,uuid),public.hoopfeed_comment_attachment_publish(uuid,uuid,uuid,text,text),
 public.hoopfeed_comment_attachment_presence(uuid,uuid[]),public.hoopfeed_comment_attachment_committed_locator(uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_publish(uuid,uuid,uuid,text,text),public.hoopfeed_comment_attachment_presence(uuid,uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_ready(),public.hoopfeed_comment_attachment_record_text(uuid,uuid,uuid,text),
 public.hoopfeed_comment_attachment_worker_locator(uuid,uuid),public.hoopfeed_comment_attachment_committed_locator(uuid,uuid) TO service_role;
COMMIT;

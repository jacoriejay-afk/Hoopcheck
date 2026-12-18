-- Review-only privacy companion for #1537. No live grants, bucket, provider
-- calls, scheduler, migration, cutover, or version activation.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF to_regclass('hoopcheck_comment_attachment_private.journal') IS NULL
 OR to_regclass('hoopcheck_comment_attachment_private.policy') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regclass('public.feed_post_comments') IS NULL
 THEN RAISE EXCEPTION 'Comment attachment privacy prerequisites unavailable'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy WHERE enabled)
 THEN RAISE EXCEPTION 'Comment media must be disabled before privacy review'; END IF;
END $guard$;

-- The journal deliberately survives comment, account and session loss until
-- exact provider removal is proved; only this linked sub-journal cascades.
CREATE TABLE hoopcheck_comment_attachment_private.privacy_teardown (
 admission_id uuid PRIMARY KEY REFERENCES hoopcheck_comment_attachment_private.journal(admission_id) ON DELETE CASCADE,
 provider_fence uuid NOT NULL UNIQUE,
 lease uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 provider_proof uuid UNIQUE
);
ALTER TABLE hoopcheck_comment_attachment_private.privacy_teardown ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_comment_attachment_private.privacy_teardown FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_comment_attachment_private.privacy_object_key(
 p_owner uuid,p_object uuid,p_type text
) RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p_owner::text||'/comments/'||p_object::text||
  CASE p_type WHEN 'image/jpeg' THEN '.jpg' WHEN 'image/png' THEN '.png' WHEN 'image/gif' THEN '.gif' END
$f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.privacy_object_key(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Canonical metadata only. A future verified worker pins p_owner from its
-- claimed job. Sealed without exact committed comment identity is not data
-- for an export. to_jsonb keeps the candidate usable during staged rollout:
-- without the reviewed comment_id association this projection returns none.
CREATE FUNCTION hoopcheck_comment_attachment_private.owned_binding(p_owner uuid)
RETURNS TABLE(comment_id uuid, post_id uuid, attachment_id uuid, media_type text, object_key text, storage_version text, canonical_sha text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT c.id,j.post_id,j.object_id,j.media_type,
        hoopcheck_comment_attachment_private.privacy_object_key(j.owner,j.object_id,j.media_type),j.storage_version,j.canonical_sha
 FROM hoopcheck_comment_attachment_private.journal j
 JOIN public.feed_post_comments c ON c.id=CASE
   WHEN (to_jsonb(j)->>'comment_id') ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   THEN (to_jsonb(j)->>'comment_id')::uuid END
   AND c.author_id=j.owner AND c.post_id=j.post_id
   AND c.parent_id IS NOT DISTINCT FROM j.parent_id
 WHERE p_owner IS NOT NULL AND j.owner=p_owner AND j.stage='committed'
   AND j.media_type IS NOT NULL AND j.storage_version IS NOT NULL AND j.canonical_sha IS NOT NULL AND j.review_proof IS NOT NULL
   AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
   AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.privacy_teardown t WHERE t.admission_id=j.admission_id)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.owned_binding(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_comment_attachment_private.owned_export_projection(p_owner uuid)
RETURNS TABLE(section text,payload jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT 'own_comment_attachments',jsonb_build_object('comment_id',b.comment_id,'post_id',b.post_id,
   'attachment_id',b.attachment_id,'media_type',b.media_type)
 FROM hoopcheck_comment_attachment_private.owned_binding(p_owner) b
$f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.owned_export_projection(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Internal locator only, not a downloadable URL or a public RPC.
CREATE FUNCTION hoopcheck_comment_attachment_private.owned_original_locator(p_owner uuid,p_attachment uuid)
RETURNS TABLE(bucket text,object_key text,storage_version text,canonical_sha text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT 'hoopfeed-private-comment-media',b.object_key,b.storage_version,b.canonical_sha
 FROM hoopcheck_comment_attachment_private.owned_binding(p_owner) b WHERE b.attachment_id=p_attachment
$f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.owned_original_locator(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- No generic sealed deletion. For verified account erasure only: freeze must
-- already be durable, and an external provider must have definitively fenced
-- the exact admitted immutable object/version/digest before claiming a lease.
-- Timeout, 404 alone, or a client-generated proof cannot satisfy that adapter.
CREATE FUNCTION hoopcheck_comment_attachment_private.claim_frozen_teardown(
 p_owner uuid,p_admission uuid,p_object uuid,p_version text,p_sha text,p_fence uuid
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal; work hoopcheck_comment_attachment_private.privacy_teardown;
BEGIN
 IF p_owner IS NULL OR p_admission IS NULL OR p_object IS NULL OR p_version IS NULL OR p_sha IS NULL OR p_fence IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner) THEN RETURN NULL; END IF;
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal r WHERE r.owner=p_owner AND r.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR j.object_id IS DISTINCT FROM p_object OR j.storage_version IS DISTINCT FROM p_version
 OR j.canonical_sha IS DISTINCT FROM p_sha OR j.review_proof IS NULL
 OR hoopcheck_comment_attachment_private.privacy_object_key(j.owner,j.object_id,j.media_type) IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO work FROM hoopcheck_comment_attachment_private.privacy_teardown w WHERE w.admission_id=p_admission FOR UPDATE;
 IF FOUND THEN
  IF j.stage IN ('sealed','committed','removed') AND work.provider_fence=p_fence THEN RETURN work.lease; END IF;
  RETURN NULL;
 END IF;
 IF j.stage NOT IN ('sealed','committed') THEN RETURN NULL; END IF;
 INSERT INTO hoopcheck_comment_attachment_private.privacy_teardown(admission_id,provider_fence)
 VALUES (p_admission,p_fence) RETURNING * INTO work;
 RETURN work.lease;
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.claim_frozen_teardown(uuid,uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_comment_attachment_private.settle_frozen_teardown(
 p_owner uuid,p_admission uuid,p_object uuid,p_version text,p_sha text,p_lease uuid,p_removal_proof uuid
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal; work hoopcheck_comment_attachment_private.privacy_teardown;
BEGIN
 IF p_owner IS NULL OR p_admission IS NULL OR p_object IS NULL OR p_version IS NULL OR p_sha IS NULL OR p_lease IS NULL OR p_removal_proof IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner) THEN RETURN false; END IF;
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal r WHERE r.owner=p_owner AND r.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR j.object_id IS DISTINCT FROM p_object OR j.storage_version IS DISTINCT FROM p_version
 OR j.canonical_sha IS DISTINCT FROM p_sha OR j.review_proof IS NULL THEN RETURN false; END IF;
 SELECT * INTO work FROM hoopcheck_comment_attachment_private.privacy_teardown w WHERE w.admission_id=p_admission AND w.lease=p_lease FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF j.stage='removed' THEN RETURN coalesce(work.provider_proof=p_removal_proof AND j.cleanup_proof=p_removal_proof,false); END IF;
 IF j.stage NOT IN ('sealed','committed') THEN RETURN false; END IF;
 UPDATE hoopcheck_comment_attachment_private.privacy_teardown w SET provider_proof=p_removal_proof WHERE w.admission_id=p_admission;
 UPDATE hoopcheck_comment_attachment_private.journal r
  SET stage='removed',storage_fence=work.provider_fence,cleanup_lease=p_lease,cleanup_proof=p_removal_proof
  WHERE r.admission_id=p_admission;
 RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.settle_frozen_teardown(uuid,uuid,uuid,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Purge owned journal metadata only in the future finalizer's frozen-owner
-- erasure transaction. Exact settled receipts or admissions that provably
-- never acquired a moderation/storage claim are retained until then.
CREATE FUNCTION hoopcheck_comment_attachment_private.frozen_erasure_preflight(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE pending bigint; ready bigint;
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'Frozen owner required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
 THEN RAISE EXCEPTION 'Frozen owner required' USING ERRCODE='42501'; END IF;
 SELECT count(*) FILTER(WHERE NOT complete),count(*) FILTER(WHERE complete) INTO pending,ready
 FROM (SELECT
   (j.stage='admitted' AND j.review_proof IS NULL AND j.canonical_sha IS NULL AND j.storage_version IS NULL
    AND (to_jsonb(j)->>'comment_id') IS NULL AND j.media_type IS NULL AND j.storage_fence IS NULL AND j.cleanup_lease IS NULL AND j.cleanup_proof IS NULL)
   OR (j.stage='removed' AND j.storage_version IS NOT NULL AND j.storage_fence IS NOT NULL
    AND j.cleanup_lease IS NOT NULL AND j.cleanup_proof IS NOT NULL) AS complete
  FROM hoopcheck_comment_attachment_private.journal j WHERE j.owner=p_owner) q;
 RETURN jsonb_build_object('unresolved_objects',pending,'purgeable_receipts',ready);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.frozen_erasure_preflight(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_comment_attachment_private.purge_frozen_receipts(p_owner uuid)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE report jsonb; n bigint;
BEGIN
 report:=hoopcheck_comment_attachment_private.frozen_erasure_preflight(p_owner);
 IF report->>'unresolved_objects' IS DISTINCT FROM '0'
 THEN RAISE EXCEPTION 'Comment attachment provider cleanup incomplete' USING ERRCODE='55000'; END IF;
 DELETE FROM hoopcheck_comment_attachment_private.journal j WHERE j.owner=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.purge_frozen_receipts(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

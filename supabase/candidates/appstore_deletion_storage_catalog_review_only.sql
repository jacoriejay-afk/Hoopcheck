-- REVIEW ONLY; no Storage DELETE, worker registration, approvals or activation.
-- Provider deletion uses the Storage API, not deletion of storage.objects rows.
BEGIN;
CREATE TABLE hoopcheck_deletion_private.storage_cleanup_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 legal_hold_cleared boolean NOT NULL DEFAULT false,
 legacy_ownership_reconciled boolean NOT NULL DEFAULT false
);
ALTER TABLE hoopcheck_deletion_private.storage_cleanup_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.storage_cleanup_approvals FROM PUBLIC,anon,authenticated,service_role;

-- Exact historical linkage is allowed only for approved private-group assets.
-- A UUID-looking path or direct-message path alone never proves ownership.
CREATE FUNCTION hoopcheck_deletion_private.legacy_group_attachment_owner(p_id uuid,p_path text,p_owner uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $legacy$
BEGIN
 IF to_regclass('hoopcheck_private_group.media') IS NULL THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM hoopcheck_private_group.media a JOIN hoopcheck_private_group.messages m
  ON m.group_id=a.group_id AND m.id=a.message_id
  WHERE a.object_id=p_id AND a.path=p_path AND a.owner_id=p_owner AND m.sender_id=p_owner AND a.state='approved'
   AND a.path=p_owner::text||'/'||a.id::text||'.'||CASE a.mime WHEN 'image/jpeg' THEN 'jpg' WHEN 'audio/mp4' THEN 'm4a' WHEN 'application/pdf' THEN 'pdf' END
   AND NOT EXISTS(SELECT FROM hoopcheck_private_group.media x WHERE x.object_id=a.object_id AND x.id<>a.id));
END $legacy$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.legacy_group_attachment_owner(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Exact journal linkage is likewise the only ownership proof for comment
-- media: the object must be the attachment journal's admitted object for
-- this owner under the attachment system's own key derivation
-- (hoopfeed_comment_attachment_privacy_review_only.sql). A UUID-looking
-- path or the owner path prefix alone never proves ownership.
CREATE FUNCTION hoopcheck_deletion_private.comment_attachment_owner(p_id uuid,p_path text,p_owner uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $comment$
BEGIN
 IF to_regclass('hoopcheck_comment_attachment_private.journal') IS NULL THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM hoopcheck_comment_attachment_private.journal j
  WHERE j.owner=p_owner AND j.object_id=p_id
   AND hoopcheck_comment_attachment_private.privacy_object_key(j.owner,j.object_id,j.media_type)=p_path);
END $comment$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.comment_attachment_owner(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.read_approved_deletion_storage(
 p_request uuid,p_owner uuid,p_fence uuid,p_action text,p_bucket text DEFAULT NULL,p_path text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $storage$
DECLARE scoped_policy text; found_object jsonb; found_count integer;
 allowed constant text[]:=ARRAY['fan-group-images','feed-images','feed-videos','hoopfeed-private-images','hoopfeed-private-videos','hoopchat-attachments','hoopchat-group-private','hoopfeed-private-comment-media','player-verification-documents','profile-avatars','profile-claim-proofs','profile-private-covers'];
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_action IS NULL OR p_action NOT IN ('plan','object','absent','pre_auth_absent','final_absent','retire_group_media')
 OR (p_action<>'object' AND (p_bucket IS NOT NULL OR p_path IS NOT NULL))
 OR (p_action='object' AND (p_bucket IS NULL OR NOT (p_bucket=ANY(allowed)) OR p_path IS NULL OR length(p_path) NOT BETWEEN 1 AND 1024))
 THEN RAISE EXCEPTION 'Storage cleanup unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO scoped_policy
 FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 JOIN hoopcheck_deletion_private.storage_cleanup_approvals a ON a.request_id=w.request_id AND a.policy_version=w.policy_version
 WHERE w.request_id=p_request AND w.fence=p_fence AND w.next_step=CASE p_action WHEN 'final_absent' THEN 10 WHEN 'pre_auth_absent' THEN 9 ELSE 7 END AND r.user_id=p_owner
 AND a.legal_hold_cleared AND a.legacy_ownership_reconciled
 AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 FOR SHARE OF a;
 IF NOT FOUND OR public.assert_account_deletion_worker(p_request,p_owner,p_fence) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Frozen reviewed Storage cleanup required' USING ERRCODE='42501';END IF;

 IF to_regclass('hoopcheck_private_group.media') IS NULL
 AND EXISTS(SELECT FROM storage.buckets WHERE id='hoopchat-group-private')
 THEN RAISE EXCEPTION 'Private group Storage ownership catalog unavailable'; END IF;

 IF to_regclass('hoopcheck_comment_attachment_private.journal') IS NULL
 AND EXISTS(SELECT FROM storage.buckets WHERE id='hoopfeed-private-comment-media')
 THEN RAISE EXCEPTION 'Comment attachment Storage ownership catalog unavailable'; END IF;

 IF p_action='object' AND NOT EXISTS(
  SELECT 1 FROM storage.buckets b WHERE b.id=p_bucket AND b.type::text='STANDARD' AND b.versioning_status='DISABLED'
 ) THEN RAISE EXCEPTION 'Storage version history must be reconciled separately'; END IF;

 -- Refuse divergence between group metadata and current provider identity
 -- before returning any removal plan, including a competing foreign claim.
 IF to_regclass('hoopcheck_private_group.media') IS NOT NULL THEN
  IF EXISTS(
   SELECT FROM hoopcheck_private_group.media a JOIN storage.objects o
    ON o.bucket_id='hoopchat-group-private' AND (o.name=a.path OR o.id=a.object_id)
   LEFT JOIN hoopcheck_private_group.messages m ON m.group_id=a.group_id AND m.id=a.message_id
   WHERE (a.owner_id=p_owner OR o.owner_id=p_owner::text OR o.owner=p_owner
    OR pg_catalog.split_part(o.name,'/',1)=p_owner::text)
   AND (a.owner_id IS DISTINCT FROM p_owner OR m.sender_id IS DISTINCT FROM p_owner OR a.path IS DISTINCT FROM o.name
    OR (a.object_id IS NOT NULL AND a.object_id IS DISTINCT FROM o.id)
    OR (o.owner_id IS NOT NULL AND o.owner_id<>p_owner::text) OR (o.owner IS NOT NULL AND o.owner<>p_owner)
    OR EXISTS(SELECT FROM hoopcheck_private_group.media x WHERE x.object_id=a.object_id AND x.id<>a.id))
  ) THEN RAISE EXCEPTION 'Private group attachment records require reconciliation'; END IF;
 END IF;

 -- An out-of-scope bucket, disagreement between owner columns, or a versioned
 -- entry holds the entire cleanup. Never silently skip an unknown object.
 IF EXISTS(
  SELECT 1 FROM storage.objects o LEFT JOIN storage.buckets b ON b.id=o.bucket_id
  WHERE (o.owner_id=p_owner::text OR o.owner=p_owner
    OR (o.bucket_id='hoopchat-group-private' AND pg_catalog.split_part(o.name,'/',1)=p_owner::text)
    OR (o.bucket_id='hoopfeed-private-comment-media' AND pg_catalog.split_part(o.name,'/',1)=p_owner::text)
    OR (o.bucket_id='hoopchat-attachments' AND EXISTS(
      SELECT FROM public.player_contact_messages m WHERE m.attachment_path=o.name AND m.sender_id=p_owner))
    OR (p_action='object' AND o.bucket_id=p_bucket AND o.name=p_path))
  AND ((o.owner_id IS NULL AND o.owner IS NULL AND NOT (
      (o.bucket_id='hoopchat-group-private' AND hoopcheck_deletion_private.legacy_group_attachment_owner(o.id,o.name,p_owner))
      OR (o.bucket_id='hoopfeed-private-comment-media' AND hoopcheck_deletion_private.comment_attachment_owner(o.id,o.name,p_owner))))
    OR (o.bucket_id='hoopchat-attachments' AND EXISTS(
      SELECT FROM public.player_contact_messages m WHERE m.attachment_path=o.name AND m.sender_id IS DISTINCT FROM p_owner))
    OR (o.owner_id IS NOT NULL AND o.owner_id<>p_owner::text)
    OR (o.owner IS NOT NULL AND o.owner<>p_owner)
    OR (o.bucket_id='hoopchat-group-private' AND (
      pg_catalog.split_part(o.name,'/',1) IS DISTINCT FROM p_owner::text OR
      (o.owner_id IS DISTINCT FROM p_owner::text AND NOT (
       o.owner_id IS NULL AND o.owner IS NULL AND hoopcheck_deletion_private.legacy_group_attachment_owner(o.id,o.name,p_owner)))))
    OR (o.bucket_id='hoopfeed-private-comment-media' AND (
      pg_catalog.split_part(o.name,'/',1) IS DISTINCT FROM p_owner::text OR
      (o.owner_id IS DISTINCT FROM p_owner::text AND NOT (
       o.owner_id IS NULL AND o.owner IS NULL AND hoopcheck_deletion_private.comment_attachment_owner(o.id,o.name,p_owner)))))
    OR (o.bucket_id IN ('hoopchat-attachments','hoopchat-group-private') AND b.public IS DISTINCT FROM false)
    OR o.bucket_id IS NULL OR NOT (o.bucket_id=ANY(allowed)) OR o.name IS NULL
    OR b.type::text IS DISTINCT FROM 'STANDARD' OR b.versioning_status IS DISTINCT FROM 'DISABLED'
    OR o.archived_at IS NOT NULL OR o.is_delete_marker IS DISTINCT FROM false OR o.is_versioned IS DISTINCT FROM false)
 ) THEN RAISE EXCEPTION 'Storage ownership or version history requires review'; END IF;

 IF p_action IN ('absent','pre_auth_absent','final_absent','retire_group_media') THEN
  -- All proof stages independently query current provider catalog metadata.
  -- Never substitute the prior stage's receipt or claim backup erasure.
  IF EXISTS(SELECT FROM storage.objects o WHERE o.owner_id=p_owner::text OR o.owner=p_owner
    OR (o.bucket_id='hoopchat-group-private' AND pg_catalog.split_part(o.name,'/',1)=p_owner::text)
    OR (o.bucket_id='hoopfeed-private-comment-media' AND pg_catalog.split_part(o.name,'/',1)=p_owner::text)
    OR (o.bucket_id='hoopchat-attachments' AND EXISTS(
     SELECT FROM public.player_contact_messages m WHERE m.attachment_path=o.name AND m.sender_id=p_owner))) THEN
   RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'policyVersion',scoped_policy,'action',p_action,'absent',false);
  END IF;
  IF to_regclass('hoopcheck_private_group.media') IS NOT NULL AND p_action<>'absent' THEN
   IF EXISTS(SELECT FROM hoopcheck_private_group.media a WHERE a.owner_id=p_owner) THEN
    IF p_action<>'retire_group_media' THEN
     RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'policyVersion',scoped_policy,'action',p_action,'absent',false);
    END IF;
    IF EXISTS(SELECT FROM hoopcheck_private_group.media a LEFT JOIN hoopcheck_private_group.messages m
       ON m.group_id=a.group_id AND m.id=a.message_id
       WHERE a.owner_id=p_owner AND (m.sender_id IS DISTINCT FROM p_owner
        OR a.path IS DISTINCT FROM p_owner::text||'/'||a.id::text||'.'||CASE a.mime WHEN 'image/jpeg' THEN 'jpg' WHEN 'audio/mp4' THEN 'm4a' WHEN 'application/pdf' THEN 'pdf' END
        OR EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id='hoopchat-group-private' AND (o.name=a.path OR o.id=a.object_id))
        OR EXISTS(SELECT FROM hoopcheck_private_group.media x WHERE x.object_id=a.object_id AND x.id<>a.id)))
    THEN RAISE EXCEPTION 'Private group attachment records require reconciliation'; END IF;
    IF (SELECT count(*) FROM (SELECT 1 FROM hoopcheck_private_group.media a WHERE a.owner_id=p_owner LIMIT 10001) x)>10000
    THEN RAISE EXCEPTION 'Private group attachment scope exceeds reviewed bounds'; END IF;
    DELETE FROM hoopcheck_private_group.media a WHERE a.owner_id=p_owner;
   END IF;
  END IF;
  IF public.assert_account_deletion_worker(p_request,p_owner,p_fence) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Storage cleanup lease expired' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'policyVersion',scoped_policy,'action',p_action,'absent',true);
 END IF;
 SELECT jsonb_agg(to_jsonb(q) ORDER BY q.id),count(*) INTO found_object,found_count
 FROM (
  SELECT o.id,o.bucket_id AS bucket,o.name AS path,p_owner AS "ownerId",o.version
  FROM storage.objects o
  WHERE (o.owner_id=p_owner::text OR o.owner=p_owner OR
   (o.bucket_id='hoopchat-group-private' AND o.owner_id IS NULL AND o.owner IS NULL
    AND pg_catalog.split_part(o.name,'/',1)=p_owner::text AND hoopcheck_deletion_private.legacy_group_attachment_owner(o.id,o.name,p_owner)) OR
   (o.bucket_id='hoopfeed-private-comment-media' AND o.owner_id IS NULL AND o.owner IS NULL
    AND pg_catalog.split_part(o.name,'/',1)=p_owner::text AND hoopcheck_deletion_private.comment_attachment_owner(o.id,o.name,p_owner)))
  AND (p_action='plan' OR (o.bucket_id=p_bucket AND o.name=p_path))
  ORDER BY o.id LIMIT 10001
 ) q;
 IF found_count>10000 OR (p_action='object' AND found_count>1)
 THEN RAISE EXCEPTION 'Storage scope exceeds reviewed bounds'; END IF;
 IF p_action='object' THEN RETURN coalesce(found_object->0,'null'::jsonb); END IF;
 RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'policyVersion',scoped_policy,'objects',coalesce(found_object,'[]'::jsonb));
END $storage$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text) TO service_role;
CREATE FUNCTION public.read_approved_deletion_storage(
 p_request uuid,p_owner uuid,p_fence uuid,p_action text,p_bucket text DEFAULT NULL,p_path text DEFAULT NULL
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.read_approved_deletion_storage(p_request,p_owner,p_fence,p_action,p_bucket,p_path)
$wrapper$;
REVOKE ALL ON FUNCTION public.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text) TO service_role;
COMMIT;

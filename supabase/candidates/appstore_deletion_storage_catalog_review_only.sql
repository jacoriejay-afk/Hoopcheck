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

CREATE FUNCTION hoopcheck_deletion_private.read_approved_deletion_storage(
 p_request uuid,p_owner uuid,p_fence uuid,p_action text,p_bucket text DEFAULT NULL,p_path text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $storage$
DECLARE scoped_policy text; found_object jsonb; found_count integer;
 allowed constant text[]:=ARRAY['fan-group-images','feed-images','feed-videos','hoopfeed-private-images','hoopfeed-private-videos','hoopchat-attachments','hoopchat-group-private','player-verification-documents','profile-avatars','profile-claim-proofs','profile-private-covers'];
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_action IS NULL OR p_action NOT IN ('plan','object','absent','final_absent')
 OR (p_action<>'object' AND (p_bucket IS NOT NULL OR p_path IS NOT NULL))
 OR (p_action='object' AND (p_bucket IS NULL OR NOT (p_bucket=ANY(allowed)) OR p_path IS NULL OR length(p_path) NOT BETWEEN 1 AND 1024))
 THEN RAISE EXCEPTION 'Storage cleanup unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO scoped_policy
 FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 JOIN hoopcheck_deletion_private.storage_cleanup_approvals a ON a.request_id=w.request_id AND a.policy_version=w.policy_version
 WHERE w.request_id=p_request AND w.fence=p_fence AND w.next_step=CASE WHEN p_action='final_absent' THEN 10 ELSE 7 END AND r.user_id=p_owner
 AND a.legal_hold_cleared AND a.legacy_ownership_reconciled
 AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 FOR SHARE OF a;
 IF NOT FOUND OR public.assert_account_deletion_worker(p_request,p_owner,p_fence) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Frozen reviewed Storage cleanup required' USING ERRCODE='42501';END IF;

 IF p_action='object' AND NOT EXISTS(
  SELECT 1 FROM storage.buckets b WHERE b.id=p_bucket AND b.type::text='STANDARD' AND b.versioning_status='DISABLED'
 ) THEN RAISE EXCEPTION 'Storage version history must be reconciled separately'; END IF;

 -- An out-of-scope bucket, disagreement between owner columns, or a versioned
 -- entry holds the entire cleanup. Never silently skip an unknown object.
 IF EXISTS(
  SELECT 1 FROM storage.objects o LEFT JOIN storage.buckets b ON b.id=o.bucket_id
  WHERE (o.owner_id=p_owner::text OR o.owner=p_owner
    OR (o.bucket_id='hoopchat-group-private' AND pg_catalog.split_part(o.name,'/',1)=p_owner::text)
    OR (p_action='object' AND o.bucket_id=p_bucket AND o.name=p_path))
  AND ((o.owner_id IS NULL AND o.owner IS NULL)
    OR (o.owner_id IS NOT NULL AND o.owner_id<>p_owner::text)
    OR (o.owner IS NOT NULL AND o.owner<>p_owner)
    OR (o.bucket_id='hoopchat-group-private' AND (o.owner_id IS DISTINCT FROM p_owner::text OR pg_catalog.split_part(o.name,'/',1) IS DISTINCT FROM p_owner::text))
    OR (o.bucket_id IN ('hoopchat-attachments','hoopchat-group-private') AND b.public IS DISTINCT FROM false)
    OR o.bucket_id IS NULL OR NOT (o.bucket_id=ANY(allowed)) OR o.name IS NULL
    OR b.type::text IS DISTINCT FROM 'STANDARD' OR b.versioning_status IS DISTINCT FROM 'DISABLED'
    OR o.archived_at IS NOT NULL OR o.is_delete_marker IS DISTINCT FROM false OR o.is_versioned IS DISTINCT FROM false)
 ) THEN RAISE EXCEPTION 'Storage ownership or version history requires review'; END IF;

 IF p_action IN ('absent','final_absent') THEN
  -- Stage 10 re-reads the provider catalog after relational/Auth cleanup;
  -- it does not re-use stage 7's plan/receipt or claim physical byte erasure.
  RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'policyVersion',scoped_policy,'action',p_action,
   'absent',NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.owner_id=p_owner::text OR o.owner=p_owner
    OR (o.bucket_id='hoopchat-group-private' AND pg_catalog.split_part(o.name,'/',1)=p_owner::text)));
 END IF;
 SELECT jsonb_agg(to_jsonb(q) ORDER BY q.id),count(*) INTO found_object,found_count
 FROM (
  SELECT o.id,o.bucket_id AS bucket,o.name AS path,p_owner AS "ownerId",o.version
  FROM storage.objects o
  WHERE (o.owner_id=p_owner::text OR o.owner=p_owner)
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

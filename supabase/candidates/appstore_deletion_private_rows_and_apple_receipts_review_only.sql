-- REVIEW ONLY. Requires the existing deletion worker, freeze and Apple revocation
-- candidates plus independently approved legal and dependency scope. No work is enabled.
BEGIN;
CREATE TABLE hoopcheck_deletion_private.private_rows_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 owner_rows_cleared boolean NOT NULL DEFAULT false,
 dependency_review_cleared boolean NOT NULL DEFAULT false,
 apple_receipt_retention_cleared boolean NOT NULL DEFAULT false,
 legal_hold_cleared boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_deletion_private.private_rows_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 notifications bigint NOT NULL CHECK(notifications>=0),
 saved_posts bigint NOT NULL CHECK(saved_posts>=0),
 archived_posts bigint NOT NULL CHECK(archived_posts>=0),
 group_memberships bigint NOT NULL CHECK(group_memberships>=0),
 apple_receipts bigint NOT NULL CHECK(apple_receipts>=0)
);
ALTER TABLE hoopcheck_deletion_private.private_rows_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.private_rows_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.private_rows_approvals,hoopcheck_deletion_private.private_rows_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.restricted_rows_absent(p_request uuid,p_owner uuid) RETURNS boolean
LANGUAGE sql SET search_path='' AS $f$
 SELECT NOT EXISTS(SELECT FROM public.notifications WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.feed_post_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.hoop_group_members WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request)
 AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.restricted_rows_step(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_verify boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE version text; notif bigint; saved bigint; archived bigint; groups_count bigint; apple_count bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_verify IS NULL OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=(CASE WHEN p_verify THEN 10 ELSE 8 END)
 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts e WHERE e.request_id=p_request AND e.policy_version=version) THEN
  RETURN hoopcheck_deletion_private.restricted_rows_absent(p_request,p_owner)
    AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
 END IF;
 IF p_verify THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.private_rows_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.owner_rows_cleared AND a.dependency_review_cleared AND a.apple_receipt_retention_cleared AND a.legal_hold_cleared FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r
  WHERE r.request_id=p_request AND r.step_number=6 AND r.receipt='apple_revocations_verified')
 OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 THEN RETURN false; END IF;
 -- Exactly the four existing owner-local categories. Never erase a group's
 -- content, records about other users, subscriptions, or lawful billing history.
 DELETE FROM public.notifications WHERE user_id=p_owner;
 GET DIAGNOSTICS notif=ROW_COUNT;
 DELETE FROM public.feed_post_bookmarks WHERE user_id=p_owner;
 GET DIAGNOSTICS saved=ROW_COUNT;
 DELETE FROM public.feed_post_archives WHERE user_id=p_owner;
 GET DIAGNOSTICS archived=ROW_COUNT;
 DELETE FROM public.hoop_group_members WHERE user_id=p_owner;
 GET DIAGNOSTICS groups_count=ROW_COUNT;
 -- Apple already acknowledged every authorization in step 6. Keep the
 -- aggregate count, never the private provider subject or envelope digest.
 DELETE FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request;
 GET DIAGNOSTICS apple_count=ROW_COUNT;
 IF NOT hoopcheck_deletion_private.restricted_rows_absent(p_request,p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Restricted erasure not verified'; END IF;
 INSERT INTO hoopcheck_deletion_private.private_rows_receipts VALUES(p_request,version,notif,saved,archived,groups_count,apple_count);
 DELETE FROM hoopcheck_deletion_private.private_rows_approvals WHERE request_id=p_request;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) TO service_role;
CREATE FUNCTION public.erase_approved_deletion_private_rows(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.restricted_rows_step(p_request,p_owner,p_fence,p_policy,false)
$f$;
CREATE FUNCTION public.verify_approved_deletion_private_rows_absent(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.restricted_rows_step(p_request,p_owner,p_fence,p_policy,true)
$f$;
REVOKE ALL ON FUNCTION public.erase_approved_deletion_private_rows(uuid,uuid,uuid,text),public.verify_approved_deletion_private_rows_absent(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_approved_deletion_private_rows(uuid,uuid,uuid,text),public.verify_approved_deletion_private_rows_absent(uuid,uuid,uuid,text) TO service_role;
COMMIT;

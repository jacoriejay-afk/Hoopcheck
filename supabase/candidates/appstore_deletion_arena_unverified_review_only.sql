-- REVIEW ONLY. Step-8 sub-operation for unverified attendance and abuse counters.
-- No venue check-in, attestation, decision, issuer, reward, post or other owner data.
-- Deploy only after independently approved actual-schema, ACL and retention review.
BEGIN;
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_arena_personal.entries') IS NULL
 OR to_regclass('hoopcheck_arena_personal.quota_receipts') IS NULL
 OR to_regclass('public.native2_arena_self_checkins') IS NULL
 OR to_regclass('public.native2_arena_self_quota') IS NULL
 OR to_regclass('hoopcheck_deletion_private.export_cleanup_receipts') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regprocedure('public.assert_account_deletion_worker(uuid,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Attendance erasure prerequisites absent'; END IF;
END $guard$;
CREATE TABLE hoopcheck_deletion_private.arena_erasure_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 legal_hold_cleared boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_deletion_private.arena_erasure_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 removed_records bigint NOT NULL CHECK(removed_records>=0),
 removed_quota_rows bigint NOT NULL CHECK(removed_quota_rows BETWEEN 0 AND 2)
);
ALTER TABLE hoopcheck_deletion_private.arena_erasure_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.arena_erasure_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.arena_erasure_approvals,hoopcheck_deletion_private.arena_erasure_receipts FROM PUBLIC,anon,authenticated,service_role;
-- Private worker function; no arbitrary user lookup or client access.
CREATE FUNCTION hoopcheck_deletion_private.erase_approved_arena_unverified(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $erase$
DECLARE version text; existing hoopcheck_deletion_private.arena_erasure_receipts%ROWTYPE;
 n bigint; records bigint:=0; quotas bigint:=0;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=8 FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RAISE EXCEPTION 'Frozen approved worker and export cleanup required' USING ERRCODE='42501'; END IF;
 -- Serialize with owner export actions; receipt alone does not prove copies absent.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771));
 IF EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs j WHERE j.owner_id=p_owner)
 THEN RAISE EXCEPTION 'Export copies remain'; END IF;
 SELECT * INTO existing FROM hoopcheck_deletion_private.arena_erasure_receipts WHERE request_id=p_request;
 IF FOUND THEN
  IF existing.policy_version IS DISTINCT FROM version
  OR EXISTS(SELECT 1 FROM hoopcheck_arena_personal.entries WHERE owner_id=p_owner)
  OR EXISTS(SELECT 1 FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id=p_owner)
  OR EXISTS(SELECT 1 FROM public.native2_arena_self_checkins WHERE user_id=p_owner)
  OR EXISTS(SELECT 1 FROM public.native2_arena_self_quota WHERE user_id=p_owner)
  THEN RAISE EXCEPTION 'Attendance erasure receipt inconsistent'; END IF;
  RETURN jsonb_build_object('ok',true,'removed_records',existing.removed_records,'removed_quota_rows',existing.removed_quota_rows,'venue_attendance_included',false);
 END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.arena_erasure_approvals a WHERE a.request_id=p_request AND a.policy_version=version AND a.legal_hold_cleared FOR UPDATE;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Attendance erasure not approved' USING ERRCODE='42501'; END IF;
 DELETE FROM hoopcheck_arena_personal.entries WHERE owner_id=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT; records:=records+n;
 DELETE FROM public.native2_arena_self_checkins WHERE user_id=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT; records:=records+n;
 DELETE FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT; quotas:=quotas+n;
 DELETE FROM public.native2_arena_self_quota WHERE user_id=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT; quotas:=quotas+n;
 IF EXISTS(SELECT 1 FROM hoopcheck_arena_personal.entries WHERE owner_id=p_owner)
 OR EXISTS(SELECT 1 FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.native2_arena_self_checkins WHERE user_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.native2_arena_self_quota WHERE user_id=p_owner)
 OR EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Attendance erasure not confirmed'; END IF;
 INSERT INTO hoopcheck_deletion_private.arena_erasure_receipts VALUES(p_request,version,records,quotas);
 DELETE FROM hoopcheck_deletion_private.arena_erasure_approvals WHERE request_id=p_request;
 RETURN jsonb_build_object('ok',true,'removed_records',records,'removed_quota_rows',quotas,'venue_attendance_included',false);
END $erase$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.erase_approved_arena_unverified(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.erase_approved_arena_unverified(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.erase_approved_deletion_arena_unverified(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.erase_approved_arena_unverified(p_request,p_owner,p_fence)
$wrapper$;
REVOKE ALL ON FUNCTION public.erase_approved_deletion_arena_unverified(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_approved_deletion_arena_unverified(uuid,uuid,uuid) TO service_role;
COMMIT;
-- This receipt is NOT a full step-8 checkpoint. Verified evidence, reviewer references,
-- replay retention, other relational data and external providers require separate acceptance.

-- Completion-receipt writer (activation-package blocker B3), 2026-12-22.
-- Migration 20261222100100 created the minimized completion-receipt store
-- (hoopcheck_deletion_private.minimized_completion_receipts) and its gated
-- purge, but no writer: the table could only ever stay empty, and the
-- D5-equivalent acceptance criterion "exactly one minimized completion-log
-- row exists" could never pass. This migration wires the writer into the
-- only place completion can truthfully be recorded: inside
-- hoopcheck_deletion_private.complete_account_deletion_worker, in the same
-- transaction that flips the request to 'completed'.
--
-- The body below is migration 20261222100000's fenced body VERBATIM, with
-- exactly three additions, each marked WRITER:
--   1. the worker_state select also reads policy_version;
--   2. after every fence check has passed (next_step = 13, exactly 12 step
--      receipts, Auth catalogue absent, completion delivery delivered AND
--      scrubbed, lease re-asserted), the minimized receipt is written via
--      hoopcheck_deletion_private.write_minimized_completion_receipt;
--   3. the request's completed_at uses the same captured instant as the
--      receipt's completed_at, so the two always agree.
-- Idempotency is structural, not a stored link (the retention design forbids
-- a request FK or stable hash in the log): completion can transition exactly
-- once — the function requires status 'processing' with a live matching
-- fence, and clears the fence as it completes — so a replay returns false
-- and writes nothing. Exactly one receipt exists per completed request.
-- The receipt itself is what docs/account-deletion-retention-acceptance.md
-- requires: a worker-generated opaque receipt ID (the table's
-- gen_random_uuid() default), the UTC completion timestamp, and the bounded
-- policy-version identifier under which the deletion ran. No user ID, email,
-- handle, request FK, or content of any kind.
-- Rejection classes (all return false and write no receipt): duplicate /
-- replayed completion, premature completion (next_step <> 13), incomplete
-- erasure (receipt count <> 12), unverifiable completion (Auth identity,
-- session, or refresh token still present; completion delivery missing,
-- undelivered, or unscrubbed; stale or cross-owner fence).
-- The writer helper is SECURITY INVOKER and granted to no role: it can run
-- only inside the SECURITY DEFINER completion function's owner context (and
-- by the table owner), never directly by service_role or any API role. The
-- receipts table remains revoked from PUBLIC, anon, authenticated and
-- service_role (migration 20261222100100), so receipts are unreachable from
-- deleted accounts and from every API role.
-- Receipt retention period: 90 days (2160 hours), as implemented by
-- migration 20261222100100 — owner decision 2026-12-22 resolved the
-- 90-day vs 12-month conflict in favor of 90 days; the proposed schedule's
-- 12-month line is superseded. The purge gate still ships DISABLED;
-- enabling receipt expiry remains a separate future owner action.
-- Requires 20261222100000 (fenced completion body) and 20261222100100
-- (receipt store). Inert until the worker is separately enabled.
-- Rollback: re-apply migration 20261222100000 (restores the fenced body
-- without the writer), then DROP FUNCTION
-- hoopcheck_deletion_private.write_minimized_completion_receipt(timestamptz, text);
BEGIN;
DO $guard$
BEGIN
  IF to_regclass('hoopcheck_deletion_private.minimized_completion_receipts') IS NULL
    OR to_regclass('hoopcheck_deletion_private.completion_receipt_retention_gate') IS NULL
    OR to_regclass('hoopcheck_deletion_private.worker_state') IS NULL
    OR to_regclass('hoopcheck_deletion_private.worker_receipts') IS NULL
    OR to_regclass('hoopcheck_deletion_private.completion_delivery') IS NULL
    OR to_regprocedure('hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)') IS NULL
    OR to_regprocedure('public.assert_account_deletion_worker(uuid,uuid,uuid)') IS NULL
  THEN RAISE EXCEPTION 'Completion receipt writer requires migrations 20261222100000 and 20261222100100'; END IF;
END $guard$;

CREATE FUNCTION hoopcheck_deletion_private.write_minimized_completion_receipt(p_completed_at timestamptz, p_policy_version text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_receipt uuid;
BEGIN
  IF p_completed_at IS NULL OR NOT pg_catalog.isfinite(p_completed_at) THEN
    RAISE EXCEPTION 'Invalid completion receipt timestamp' USING ERRCODE = '22023';
  END IF;
  IF p_policy_version IS NULL OR p_policy_version !~ '^[a-zA-Z][a-zA-Z0-9_-]{0,47}$' THEN
    RAISE EXCEPTION 'Invalid completion receipt policy version' USING ERRCODE = '22023';
  END IF;
  INSERT INTO hoopcheck_deletion_private.minimized_completion_receipts (completed_at, policy_version)
  VALUES (p_completed_at, p_policy_version)
  RETURNING receipt_id INTO v_receipt;
  RETURN v_receipt;
END;
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.write_minimized_completion_receipt(timestamptz, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  pos integer;
  v_policy text;        -- WRITER: policy version the deletion ran under
  v_completed_at timestamptz;  -- WRITER: one captured completion instant
BEGIN
  -- Match the owner → request/state → delivery lock order of the delivery RPC.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 17001));
  SELECT w.next_step, w.policy_version INTO pos, v_policy  -- WRITER: also read policy_version
  FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id = w.request_id
    WHERE w.request_id = p_request AND r.user_id = p_owner AND r.status = 'processing' AND w.fence = p_fence AND w.lease_until > pg_catalog.clock_timestamp()
    FOR UPDATE OF r, w;
  IF NOT FOUND OR pos <> 13 OR NOT public.assert_account_deletion_worker(p_request, p_owner, p_fence) THEN RETURN false; END IF;
  IF (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id = p_request) <> 12 THEN RETURN false; END IF;
  -- Checkpoint labels are not proof of these side effects. Deny completion
  -- if either the Auth catalogue or the independently written scrub record
  -- disagrees, even when all twelve service checkpoints exist.
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_owner)
    OR EXISTS (SELECT 1 FROM auth.sessions s WHERE s.user_id = p_owner)
    OR EXISTS (SELECT 1 FROM auth.refresh_tokens t WHERE t.user_id = p_owner::text)
  THEN RETURN false; END IF;
  PERFORM 1 FROM hoopcheck_deletion_private.completion_delivery d
    WHERE d.request_id = p_request AND d.envelope IS NULL AND d.provider_id IS NULL
      AND d.first_attempt_at IS NULL AND d.delivered_at IS NOT NULL AND d.scrubbed_at >= d.delivered_at
    FOR UPDATE;
  IF NOT FOUND OR NOT public.assert_account_deletion_worker(p_request, p_owner, p_fence) THEN RETURN false; END IF;
  -- WRITER: every completion proof above has passed. Record the minimized
  -- completion receipt in this same transaction, then flip the request.
  v_completed_at := pg_catalog.clock_timestamp();
  PERFORM hoopcheck_deletion_private.write_minimized_completion_receipt(v_completed_at, v_policy);
  UPDATE public.account_deletion_requests r SET status = 'completed', completed_at = v_completed_at, updated_at = v_completed_at WHERE r.id = p_request;
  UPDATE hoopcheck_deletion_private.worker_state w SET fence = NULL, lease_until = NULL WHERE w.request_id = p_request;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(uuid, uuid, uuid) TO service_role;
COMMIT;

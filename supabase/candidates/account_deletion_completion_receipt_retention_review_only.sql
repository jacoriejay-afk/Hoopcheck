-- REVIEW ONLY. Not an applied migration, finalization writer, approval, or registration.
BEGIN;
CREATE TABLE hoopcheck_deletion_private.completion_receipt_retention_gate (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  purge_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_deletion_private.completion_receipt_retention_gate DEFAULT VALUES;
CREATE TABLE hoopcheck_deletion_private.minimized_completion_receipts (
  receipt_id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  completed_at timestamptz NOT NULL CHECK (pg_catalog.isfinite(completed_at)),
  policy_version text NOT NULL CHECK (policy_version ~ '^[a-zA-Z][a-zA-Z0-9_-]{0,47}$')
);
CREATE INDEX deletion_completion_receipts_due ON hoopcheck_deletion_private.minimized_completion_receipts(completed_at,receipt_id);
ALTER TABLE hoopcheck_deletion_private.completion_receipt_retention_gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.minimized_completion_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.completion_receipt_retention_gate,hoopcheck_deletion_private.minimized_completion_receipts FROM PUBLIC,anon,authenticated,service_role;

-- No override of clock or duration, no row identifiers or contents returned.
-- Invoker-only and ungranted. The existing protected maintenance path is not wired.
CREATE FUNCTION hoopcheck_deletion_private.purge_due_completion_receipts(p_limit integer)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
  affected integer;
  allowed boolean;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid completion receipt purge limit' USING ERRCODE='22023';
  END IF;
  SELECT purge_enabled INTO allowed
    FROM hoopcheck_deletion_private.completion_receipt_retention_gate
    WHERE singleton FOR SHARE;
  IF allowed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Completion receipt purge held' USING ERRCODE='42501';
  END IF;
  WITH due AS (
    SELECT r.receipt_id FROM hoopcheck_deletion_private.minimized_completion_receipts r
    WHERE r.completed_at <= pg_catalog.transaction_timestamp() - interval '2160 hours'
    ORDER BY r.completed_at,r.receipt_id LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM hoopcheck_deletion_private.minimized_completion_receipts r
  USING due WHERE r.receipt_id=due.receipt_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.purge_due_completion_receipts(integer) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

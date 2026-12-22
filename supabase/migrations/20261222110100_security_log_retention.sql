-- Retention implementation, Category B (security / access logs), 2026-12-22.
-- Implements owner decision D5 (retention-decision-package-2026-12-22.md):
-- mechanism B-1 — gated, table-specific purges for app-owned security and
-- access logs, event-anchored at created_at + 90 days.
--   B2 public.native2_verification_review_access_events — in scope.
--   B3 public.ambassador_owner_audit — in scope ONLY for rows that carry no
--      finance content. The approved schedule flags that this table's
--      `details` can carry commission/payout content, and financial records
--      are separately governed (billing/tax retention is FLAGGED subject to
--      legal confirmation, decision package D8). The purge below therefore
--      structurally excludes any row whose details carry a finance key
--      (commission / payout family, top-level jsonb keys): such rows are
--      outside this purge's reach no matter how old they are, until the
--      owner/legal carve-out is decided. Non-finance rows follow the normal
--      90-day event clock.
-- Out of scope by decision: B1 auth.audit_log_entries (managed Auth schema —
-- platform capability item D6, never modified by app migrations), B4
-- privacy-request records (separately governed), and all financial records.
-- Both purges ship DISABLED behind retention_config.security_purge_enabled
-- (created false by migration 20261222110000), are SECURITY INVOKER, and are
-- granted to no role. Active retention holds supersede both purges. Nothing
-- is scheduled.
-- Requires 20261222110000 (retention_config, retention_holds, has_active_hold).
-- Rollback: DROP FUNCTION hoopcheck_moderation_private.purge_ambassador_owner_audit(integer);
-- DROP FUNCTION hoopcheck_moderation_private.purge_verification_access_events(integer);
BEGIN;
DO $guard$
BEGIN
  IF to_regclass('hoopcheck_moderation_private.retention_config') IS NULL
    OR to_regclass('hoopcheck_moderation_private.retention_holds') IS NULL
    OR to_regclass('public.native2_verification_review_access_events') IS NULL
    OR to_regclass('public.ambassador_owner_audit') IS NULL
  THEN RAISE EXCEPTION 'Security log retention requires migration 20261222110000 and the verified production baseline'; END IF;
END $guard$;

-- B2: every reviewer access to identity-verification review assets.
CREATE FUNCTION hoopcheck_moderation_private.purge_verification_access_events(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $f$
DECLARE
  affected integer;
  allowed boolean;
  lim integer := greatest(1, least(coalesce(p_limit, 100), 500));
BEGIN
  SELECT security_purge_enabled INTO allowed
    FROM hoopcheck_moderation_private.retention_config WHERE singleton FOR SHARE;
  IF allowed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Security log retention purge held' USING ERRCODE = '42501';
  END IF;
  WITH due AS (SELECT id FROM public.native2_verification_review_access_events
    WHERE created_at <= clock_timestamp() - interval '90 days'
      AND NOT hoopcheck_moderation_private.has_active_hold('verification_access_event', id::text)
    ORDER BY created_at LIMIT lim FOR UPDATE SKIP LOCKED)
  DELETE FROM public.native2_verification_review_access_events e USING due WHERE e.id = due.id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_moderation_private.purge_verification_access_events(integer) FROM PUBLIC, anon, authenticated, service_role;

-- B3: privileged-action audit on ambassador records, finance rows excluded.
CREATE FUNCTION hoopcheck_moderation_private.purge_ambassador_owner_audit(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $f$
DECLARE
  affected integer;
  allowed boolean;
  lim integer := greatest(1, least(coalesce(p_limit, 100), 500));
BEGIN
  SELECT security_purge_enabled INTO allowed
    FROM hoopcheck_moderation_private.retention_config WHERE singleton FOR SHARE;
  IF allowed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Security log retention purge held' USING ERRCODE = '42501';
  END IF;
  WITH due AS (SELECT id FROM public.ambassador_owner_audit
    WHERE created_at <= clock_timestamp() - interval '90 days'
      AND NOT (details ? 'commission' OR details ? 'commissions'
        OR details ? 'commission_id' OR details ? 'commission_amount'
        OR details ? 'payout' OR details ? 'payouts'
        OR details ? 'payout_id' OR details ? 'payout_amount')
      AND NOT hoopcheck_moderation_private.has_active_hold('ambassador_audit', id::text)
    ORDER BY created_at LIMIT lim FOR UPDATE SKIP LOCKED)
  DELETE FROM public.ambassador_owner_audit a USING due WHERE a.id = due.id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_moderation_private.purge_ambassador_owner_audit(integer) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;

-- =====================================================================
-- SB-1 FIX PACKAGE — PREPARE ONLY. DO NOT APPLY TO PRODUCTION.
-- Re-derived 2026-12-10 (Phase 19 sprint) from the owner's read-only
-- production catalog export (Supabase dashboard stage 1, 2026-12-10).
-- Supersedes the Dec 8-9 reconciliation draft package (forward SHA
-- edfa22d4..., rollback 27779437...), which was built on a faulty
-- extraction and must NOT be used.
--
-- SB-2 IS WITHDRAWN: the policy account_deletion_requests_pm_eligibility_read
-- does not exist in production (verified 2026-12-10; the table's actual
-- policies are admin-read and own-read). No deletion-request change is
-- included or needed.
--
-- Confirmed live state (2026-12-10 export, verbatim):
--   CREATE POLICY pm_recruiter_authorizations_select
--     ON hoopcheck_player_market.recruiter_authorizations
--     FOR SELECT TO hoopcheck_market_executor
--     USING ((recruiter_id = hoopcheck_player_market.caller_uid())
--            OR (expires_at > now()));
-- Every other hoopcheck_player_market policy is owner-scoped
-- (recruiter_id / user_id / player_id / actor_id = caller_uid()). The
-- OR-expiry term makes every unexpired authorization row readable through
-- the executor path regardless of the caller.
--
-- Fix shape:
--   1. A SECURITY DEFINER helper, recruiter_authorized(uuid, uuid),
--      answers the one question the opportunities policy needs ("does an
--      unexpired authorization exist for this recruiter + team") without
--      exposing authorization rows.
--   2. pm_opportunities_select is rewritten by transforming its LIVE
--      pg_get_expr text at apply time (never a hand-copied recreation):
--      the raw EXISTS over recruiter_authorizations is replaced with the
--      helper call; every other predicate is preserved byte-for-byte.
--      If the expected fragment is not found verbatim, the script aborts
--      with no changes (the whole package is one transaction).
--   3. pm_recruiter_authorizations_select becomes owner-only, matching
--      every sibling policy.
--
-- REHEARSAL REQUIREMENT (blocking): rehearse on a disposable copy of the
-- CURRENT production schema (post stage-2 export) with the Player Market
-- regression suites before any application decision. In particular,
-- identify every SECURITY INVOKER reader of recruiter_authorizations
-- (starting with recruiter_eligible()) and confirm it still behaves
-- correctly once direct reads are owner-scoped; any legitimate internal
-- reader must be converted to the helper first. Application remains
-- gated on the owner naming the forward and rollback SHAs, sequenced
-- after the v3.3 decision. Production HOLD.
-- =====================================================================

BEGIN;

DO $sb1_preflight$
DECLARE q text;
BEGIN
  SELECT pg_get_expr(polqual, polrelid) INTO q FROM pg_policy
   WHERE polname = 'pm_recruiter_authorizations_select'
     AND polrelid = 'hoopcheck_player_market.recruiter_authorizations'::regclass;
  IF q IS NULL OR q NOT LIKE '%OR (%expires_at > now()%' THEN
    RAISE EXCEPTION 'SB-1 preflight: pm_recruiter_authorizations_select does not match the verified vulnerable definition; aborting';
  END IF;
  SELECT pg_get_expr(polqual, polrelid) INTO q FROM pg_policy
   WHERE polname = 'pm_opportunities_select'
     AND polrelid = 'hoopcheck_player_market.opportunities'::regclass;
  IF q IS NULL OR q NOT LIKE '%recruiter_authorizations%' OR q NOT LIKE '%recruiter_eligible%' THEN
    RAISE EXCEPTION 'SB-1 preflight: pm_opportunities_select does not contain the expected authorization EXISTS; aborting';
  END IF;
END $sb1_preflight$;

CREATE OR REPLACE FUNCTION hoopcheck_player_market.recruiter_authorized(p_recruiter_id uuid, p_team_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS(SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a
                WHERE a.recruiter_id = p_recruiter_id AND a.team_id = p_team_id AND a.expires_at > now())
$$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.recruiter_authorized(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_authorized(uuid, uuid) TO hoopcheck_market_executor;

DO $sb1_apply$
DECLARE q text; nq text;
BEGIN
  SELECT pg_get_expr(polqual, polrelid) INTO q FROM pg_policy
   WHERE polname = 'pm_opportunities_select'
     AND polrelid = 'hoopcheck_player_market.opportunities'::regclass;
  nq := replace(q,
    'EXISTS ( SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a WHERE ((a.recruiter_id = opportunities.recruiter_id) AND (a.team_id = opportunities.team_id) AND (a.expires_at > now())))',
    'hoopcheck_player_market.recruiter_authorized(opportunities.recruiter_id, opportunities.team_id)');
  IF nq = q THEN
    RAISE EXCEPTION 'SB-1: expected authorization EXISTS fragment not found verbatim in pm_opportunities_select; aborting without changes (re-capture pg_get_expr at rehearsal and adjust the fragment, never against production)';
  END IF;
  EXECUTE 'DROP POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities';
  EXECUTE format('CREATE POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities FOR SELECT TO hoopcheck_market_executor USING (%s)', nq);
END $sb1_apply$;

DROP POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations;
CREATE POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations
FOR SELECT TO hoopcheck_market_executor
USING (recruiter_id = hoopcheck_player_market.caller_uid());

COMMIT;

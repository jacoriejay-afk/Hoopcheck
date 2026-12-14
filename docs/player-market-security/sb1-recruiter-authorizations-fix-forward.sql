-- =====================================================================
-- SB-1 FIX PACKAGE — FORWARD (CORRECTED). PREPARE ONLY.
-- DO NOT APPLY TO PRODUCTION.
--
-- Corrected 2026-12-10 (Integrated Acceptance Phase) after rehearsal
-- against the production-equivalent restored catalog
-- (hoopcheck-schema-full.sql, SHA-256 b6c55d64...). The previous draft
-- of this file failed rehearsal in three ways:
--   1. Its pm_opportunities_select search fragment was single-line and
--      could never match the verbatim multi-line pg_get_expr text, so
--      the forward aborted on the real catalog.
--   2. It did not transform job_visible(), whose SECURITY INVOKER join
--      over recruiter_authorizations would silently see only the
--      caller's own rows once the authorizations policy becomes
--      owner-only — breaking job visibility for other recruiters.
--   3. Its helper lacked the actor()/NULL guards of the reviewed
--      roundtrip target (sb1-v33-live-catalog-roundtrip-rehearsal-only.sql).
-- This corrected forward performs exactly the roundtrip-verified
-- transforms, capturing live definitions at apply time and aborting
-- unchanged if any expected fragment is not found verbatim.
--
-- Sequence: apply AFTER Player Market v3.3 (Variant B preferred by the
-- owner as design direction). The transforms are body-shape-identical
-- on the pre-v3.3 body, but the authorized sequence is v3.3 first.
-- Application remains gated on the owner naming the forward and
-- rollback SHAs. Production STOP order in force.
--
-- SB-2 IS WITHDRAWN (see README.md in this directory).
-- =====================================================================

BEGIN;

DO $sb1_preflight$
DECLARE
  q text;
  f text;
  p_exists constant text := E'(EXISTS ( SELECT 1\n   FROM hoopcheck_player_market.recruiter_authorizations a\n  WHERE ((a.recruiter_id = opportunities.recruiter_id) AND (a.team_id = opportunities.team_id) AND (a.expires_at > now()))))';
BEGIN
  IF to_regprocedure('hoopcheck_player_market.recruiter_authorized(uuid,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'SB-1 preflight: helper already exists; aborting';
  END IF;
  SELECT pg_get_expr(polqual, polrelid) INTO q FROM pg_policy
   WHERE polname = 'pm_recruiter_authorizations_select'
     AND polrelid = 'hoopcheck_player_market.recruiter_authorizations'::regclass;
  IF q IS NULL OR q NOT LIKE '%OR (%expires_at > now()%' THEN
    RAISE EXCEPTION 'SB-1 preflight: pm_recruiter_authorizations_select does not match the verified vulnerable definition; aborting';
  END IF;
  SELECT pg_get_expr(polqual, polrelid) INTO q FROM pg_policy
   WHERE polname = 'pm_opportunities_select'
     AND polrelid = 'hoopcheck_player_market.opportunities'::regclass;
  IF q IS NULL OR position(p_exists in q) = 0 THEN
    RAISE EXCEPTION 'SB-1 preflight: pm_opportunities_select does not contain the verbatim authorization EXISTS; aborting';
  END IF;
  SELECT pg_get_functiondef(oid) INTO f FROM pg_proc
   WHERE pronamespace = 'hoopcheck_player_market'::regnamespace AND proname = 'job_visible';
  IF f IS NULL
     OR length(f) - length(replace(f, E'\n JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)', '')) <> length(E'\n JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)')
     OR length(f) - length(replace(f, 'a.expires_at>now()', '')) <> length('a.expires_at>now()') THEN
    RAISE EXCEPTION 'SB-1 preflight: job_visible does not contain exactly one authorization join and one expiry term; aborting';
  END IF;
END $sb1_preflight$;

CREATE FUNCTION hoopcheck_player_market.recruiter_authorized(p_recruiter_id uuid, p_team_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT hoopcheck_player_market.actor() IS NOT NULL
     AND p_recruiter_id IS NOT NULL AND p_team_id IS NOT NULL
     AND EXISTS(SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a
                WHERE a.recruiter_id = p_recruiter_id AND a.team_id = p_team_id AND a.expires_at > now())
$$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.recruiter_authorized(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_authorized(uuid, uuid) TO hoopcheck_market_executor;

DO $sb1_apply$
DECLARE
  q text; nq text; f text; nf text;
  p_exists constant text := E'(EXISTS ( SELECT 1\n   FROM hoopcheck_player_market.recruiter_authorizations a\n  WHERE ((a.recruiter_id = opportunities.recruiter_id) AND (a.team_id = opportunities.team_id) AND (a.expires_at > now()))))';
  f_join constant text := E'\n JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)';
BEGIN
  -- job_visible: drop the direct authorization join; gate the public
  -- branch on the definer helper instead (owner branch untouched).
  SELECT pg_get_functiondef(oid) INTO f FROM pg_proc
   WHERE pronamespace = 'hoopcheck_player_market'::regnamespace AND proname = 'job_visible';
  nf := replace(replace(f, f_join, ''), 'a.expires_at>now()', 'hoopcheck_player_market.recruiter_authorized(j.recruiter_id,j.team_id)');
  IF nf = f THEN RAISE EXCEPTION 'SB-1: job_visible transform produced no change; aborting'; END IF;
  EXECUTE nf;
  -- pm_opportunities_select: replace the raw EXISTS with the helper.
  SELECT pg_get_expr(polqual, polrelid) INTO q FROM pg_policy
   WHERE polname = 'pm_opportunities_select'
     AND polrelid = 'hoopcheck_player_market.opportunities'::regclass;
  nq := replace(q, p_exists, 'hoopcheck_player_market.recruiter_authorized(recruiter_id, team_id)');
  IF nq = q THEN RAISE EXCEPTION 'SB-1: opportunities transform produced no change; aborting'; END IF;
  EXECUTE format('ALTER POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities USING (%s)', nq);
END $sb1_apply$;

DROP POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations;
CREATE POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations
FOR SELECT TO hoopcheck_market_executor
USING (recruiter_id = hoopcheck_player_market.caller_uid());

COMMIT;

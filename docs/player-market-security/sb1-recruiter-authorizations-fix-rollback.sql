-- =====================================================================
-- SB-1 FIX PACKAGE — ROLLBACK (PREPARE ONLY, pairs with the forward file
-- in this directory). Restores the exact pre-fix definitions captured
-- 2026-12-10. WARNING: the pm_opportunities_select qual below is the
-- 2026-12-10 dashboard capture, which was partly reconstructed from the
-- grid preview; re-capture it verbatim via pg_get_expr at rehearsal time
-- and correct this file before any use. "C" in the capture denotes
-- hoopcheck_player_market.caller_uid().
-- =====================================================================

BEGIN;

DROP POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations;
CREATE POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations
FOR SELECT TO hoopcheck_market_executor
USING ((recruiter_id = hoopcheck_player_market.caller_uid()) OR (expires_at > now()));

DROP POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities;
CREATE POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities
FOR SELECT TO hoopcheck_market_executor
USING ((recruiter_id = hoopcheck_player_market.caller_uid()) OR ((status = 'active'::text) AND (deadline > now()) AND (NOT upfront_fee_required) AND (EXISTS ( SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a WHERE ((a.recruiter_id = opportunities.recruiter_id) AND (a.team_id = opportunities.team_id) AND (a.expires_at > now())))) AND (EXISTS ( SELECT 1 FROM teams t WHERE ((t.id = opportunities.team_id) AND (t.active IS TRUE)))) AND hoopcheck_player_market.recruiter_eligible(recruiter_id) AND hoopcheck_player_market.unblocked(hoopcheck_player_market.caller_uid(), recruiter_id)));

DROP FUNCTION hoopcheck_player_market.recruiter_authorized(uuid, uuid);

COMMIT;

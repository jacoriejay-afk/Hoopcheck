-- =====================================================================
-- SB-1 FIX PACKAGE — ROLLBACK (CORRECTED). PREPARE ONLY.
-- DO NOT APPLY TO PRODUCTION.
--
-- Corrected 2026-12-10 (Integrated Acceptance Phase). The previous
-- draft restored a hand-reconstructed pm_opportunities_select qual
-- that omitted the vacancy_verified_at / moderation_approved_at terms
-- (and, post-v3.3, the recruiter_publishable term) — it matched no real
-- catalog state. This corrected rollback restores the VERBATIM
-- definitions captured from the production-equivalent restored catalog
-- in the post-v3.3 (Variant B) state, which is the state the corrected
-- SB-1 forward is sequenced after:
--   job_visible pg_get_functiondef md5 369cfb5073a155e4730d6169988990db
--   pm_opportunities_select qual md5    a289ee27879d57680997f99fb45fe33e
--   pm_recruiter_authorizations_select qual md5
--                                       a3fe76e5b23e5d5dee661cec02618516
-- If SB-1 was applied WITHOUT v3.3 first (not the authorized
-- sequence), do not use this file: re-capture the three definitions
-- from the pre-SB-1 catalog instead. Production STOP order in force.
-- =====================================================================

BEGIN;

DROP POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations;
CREATE POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations
FOR SELECT TO hoopcheck_market_executor
USING (((recruiter_id = hoopcheck_player_market.caller_uid()) OR (expires_at > now())));

DROP POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities;
CREATE POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities
FOR SELECT TO hoopcheck_market_executor
USING (((recruiter_id = hoopcheck_player_market.caller_uid()) OR ((status = 'active'::text) AND (deadline > now()) AND (vacancy_verified_at IS NOT NULL) AND (moderation_approved_at IS NOT NULL) AND (NOT upfront_fee_required) AND (EXISTS ( SELECT 1
   FROM hoopcheck_player_market.recruiter_authorizations a
  WHERE ((a.recruiter_id = opportunities.recruiter_id) AND (a.team_id = opportunities.team_id) AND (a.expires_at > now())))) AND (EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = opportunities.team_id) AND (t.active IS TRUE)))) AND hoopcheck_player_market.recruiter_eligible(recruiter_id) AND hoopcheck_player_market.recruiter_publishable(recruiter_id) AND hoopcheck_player_market.unblocked(hoopcheck_player_market.caller_uid(), recruiter_id))));

CREATE OR REPLACE FUNCTION hoopcheck_player_market.job_visible(p_job uuid, p_viewer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT p_viewer IS NOT NULL AND p_viewer=hoopcheck_player_market.actor() AND (
 EXISTS(
 SELECT 1 FROM hoopcheck_player_market.opportunities j
 JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)
 JOIN public.teams t ON t.id=j.team_id
 WHERE j.id=p_job AND j.status='active' AND j.deadline>now()
 AND j.vacancy_verified_at IS NOT NULL AND j.moderation_approved_at IS NOT NULL AND NOT j.upfront_fee_required
 AND a.expires_at>now() AND t.active IS TRUE AND hoopcheck_player_market.recruiter_eligible(j.recruiter_id)
 AND hoopcheck_player_market.recruiter_publishable(j.recruiter_id)
 AND hoopcheck_player_market.unblocked(p_viewer,j.recruiter_id))
 OR EXISTS(
 SELECT 1 FROM hoopcheck_player_market.opportunities j
 WHERE j.id=p_job AND j.recruiter_id=p_viewer))
$function$;

DROP FUNCTION hoopcheck_player_market.recruiter_authorized(uuid, uuid);

COMMIT;

-- =====================================================================
-- RE-VERIFICATION REQUIRED — DO NOT APPLY (added 2026-12-10, Phase 19 sprint)
-- This package was drafted 2026-12-07 against the v3.2 forward file. The
-- owner's read-only production catalog export of 2026-12-10 contradicts
-- three of its premises:
--   1. Its pm_opportunities_select recreation is written FOR SELECT TO
--      authenticated with auth.uid(), but the live policy is FOR SELECT TO
--      hoopcheck_market_executor with hoopcheck_player_market.caller_uid(),
--      and the live qual contains no vacancy_verified_at /
--      moderation_approved_at predicates and no recruiter_publishable term.
--      Applying this file would replace the live executor policy with a
--      different policy.
--   2. Its self-verification asserts 30 hoopcheck_player_market functions;
--      the 2026-12-10 census counts 34. The verification block would fail
--      against the live schema.
--   3. Its job_visible() characterization (eligible OR publishable) comes
--      from the v3.2 file; the corrected 2026-12-10 record states the live
--      job_visible() contains no publishable term at all (defect by
--      absence). Stage-2 function definitions are required to settle this.
-- Status: development frozen pending re-derivation from the current
-- production definitions. See README.md in this directory.
-- =====================================================================
-- Player Market v3.3 - ROLLBACK (REVIEW ONLY)
-- Drafted: 2026-12-07. Status: REVIEW ONLY. Do NOT apply to production.
-- Purpose: restore the exact v3.2 definitions of the two objects the v3.3
--   forward package changes, returning the database to the precise pre-v3.3
--   (post-v3.2) state. Both statements below are VERBATIM copies of the v3.2
--   forward file (player_market_final_v32_forward_review_only.sql, SHA256
--   c60bf451b5d9efdb92050b583227060ce4ec8cd2fe0a5f8e78f77ba3b829ad2):
--   * job_visible() - v3.2 file line 1076, with the original recruiter check
--     (recruiter_eligible(j.recruiter_id) OR recruiter_publishable(j.recruiter_id))
--   * pm_opportunities_select - v3.2 file Section 9, line 1125, with the original
--     inlined predicate (recruiter_eligible OR recruiter_publishable)
--   The v3.3 forward package changes nothing else, so restoring these two objects
--   restores the exact pre-v3.3 state (schema-object diff 0; see the rehearsal
--   evidence in the checksum manifest). jobs() is not touched by either package.
-- Verification: the DO block at the end raises unless the v3.2 post-state holds
--   (v3.2 package style). Apply only to the same disposable rehearsal database
--   the forward package was applied to.

CREATE OR REPLACE FUNCTION hoopcheck_player_market.job_visible(p_job uuid,p_viewer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
SELECT p_viewer IS NOT NULL AND p_viewer=hoopcheck_player_market.actor() AND EXISTS(
SELECT 1 FROM hoopcheck_player_market.opportunities j
JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)
JOIN public.teams t ON t.id=j.team_id
WHERE j.id=p_job AND j.status='active' AND j.deadline>now()
AND j.vacancy_verified_at IS NOT NULL AND j.moderation_approved_at IS NOT NULL AND NOT j.upfront_fee_required
AND a.expires_at>now() AND t.active IS TRUE AND (hoopcheck_player_market.recruiter_eligible(j.recruiter_id) OR hoopcheck_player_market.recruiter_publishable(j.recruiter_id))
AND hoopcheck_player_market.unblocked(p_viewer,j.recruiter_id))
$$;
DROP POLICY IF EXISTS pm_opportunities_select ON hoopcheck_player_market.opportunities;
CREATE POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities
FOR SELECT TO authenticated
USING (
  recruiter_id = auth.uid()
  OR (
    status = 'active'
    AND deadline > now()
    AND vacancy_verified_at IS NOT NULL
    AND moderation_approved_at IS NOT NULL
    AND NOT upfront_fee_required
    AND EXISTS (
      SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a
      WHERE a.recruiter_id = opportunities.recruiter_id
        AND a.team_id = opportunities.team_id
        AND a.expires_at > now()
    )
    AND EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = opportunities.team_id AND t.active IS TRUE
    )
    AND (hoopcheck_player_market.recruiter_eligible(opportunities.recruiter_id) OR hoopcheck_player_market.recruiter_publishable(opportunities.recruiter_id))
    AND hoopcheck_player_market.unblocked(auth.uid(), opportunities.recruiter_id)
  )
);
-- Self-verification (v3.2 package style): raise unless the v3.2 post-state holds.
DO $verify_v33_rb$
DECLARE
  n integer;
  jv text;
  pol text;
BEGIN
  -- pg_get_functiondef returns the body verbatim and pg_get_expr deparses with schema-qualified calls; strip the schema prefix so the AND/OR patterns match the stored text.
  jv := replace(pg_get_functiondef('hoopcheck_player_market.job_visible(uuid,uuid)'::regprocedure), 'hoopcheck_player_market.', '');
  SELECT replace(pg_get_expr(polqual, polrelid), 'hoopcheck_player_market.', '') INTO pol FROM pg_policy WHERE polname = 'pm_opportunities_select' AND polrelid = 'hoopcheck_player_market.opportunities'::regclass;
  IF jv NOT LIKE '%recruiter_eligible(j.recruiter_id) OR recruiter_publishable(j.recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 rollback verification: job_visible OR form not restored'; END IF;
  IF jv LIKE '%recruiter_eligible(j.recruiter_id) AND recruiter_publishable(j.recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 rollback verification: job_visible still has the AND form'; END IF;
  IF pol NOT LIKE '%recruiter_eligible(recruiter_id) OR recruiter_publishable(recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 rollback verification: pm_opportunities_select OR form not restored'; END IF;
  IF pol LIKE '%recruiter_eligible(recruiter_id) AND recruiter_publishable(recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 rollback verification: pm_opportunities_select still has the AND form'; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'hoopcheck_player_market' AND policyname LIKE 'pm_%';
  IF n <> 37 THEN RAISE EXCEPTION 'v3.3 rollback verification: expected 37 pm_* policies, found %', n; END IF;
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace WHERE ns.nspname = 'hoopcheck_player_market';
  IF n <> 30 THEN RAISE EXCEPTION 'v3.3 rollback verification: expected 30 hoopcheck_player_market functions, found %', n; END IF;
  SELECT count(*) INTO n FROM information_schema.tables WHERE table_schema = 'hoopcheck_player_market';
  IF n <> 12 THEN RAISE EXCEPTION 'v3.3 rollback verification: expected 12 hoopcheck_player_market tables, found %', n; END IF;
  RAISE NOTICE 'Player Market v3.3 rollback verification: v3.2 definitions restored (job_visible + pm_opportunities_select)';
END $verify_v33_rb$;

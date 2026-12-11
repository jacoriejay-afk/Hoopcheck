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
-- Player Market v3.3 - jobs visibility correction (REVIEW ONLY)
-- Drafted: 2026-12-07. Status: REVIEW ONLY. Do NOT apply to production.
-- Applies to: a database in the post-v3.2 state (v3.2 forward file
--   player_market_final_v32_forward_review_only.sql, SHA256
--   c60bf451b5d9efdb92050b583227060ce4ec8cd2fe0a5f8e78f77ba3b829ad2;
--   live production definitions extracted 2026-12-07 by read-only Management
--   API pg_get_functiondef; every compared function body MATCHES the v3.2 file,
--   and the pm_opportunities_select policy matches the file's Section 9 definition).
-- Defect (characterized 2026-12-07 across five runs; diagnostics in
--   ~/recon/pm-jobs-visibility-probe, pm-jobs-diagnose,
--   pm-jobs-excludes-diagnose, pm-jobs-discriminator, pm-jobs-two-recruiters):
--   The jobs() RPC path (public.player_market_execute -> execute_operation
--   'jobs' -> jobs() -> job_visible()) did not enforce recruiter_publishable.
--   job_visible()'s recruiter check was
--     (recruiter_eligible(j.recruiter_id) OR recruiter_publishable(j.recruiter_id))
--   Every authorized recruiter is recruiter_eligible (a live authorization plus
--   the safety subset: adult, normal moderation, recruiter role, no deletion
--   request), so eligibility alone satisfied the OR and the opt-in was never
--   required: after set_publish_opt_in publish=false the recruiter's job still
--   listed in jobs results, and a recruiter who never opted in also had their
--   job listed. Status and authorization predicates are separate AND conjuncts
--   and were unaffected (draft job hidden; authorization removed hidden).
-- Correction (minimal; mirrors the discover() path, which requires ALL of its
--   gates as AND conjuncts - viewer, public profile, eligible, unblocked,
--   unexpired availability):
--   * job_visible(): OR -> AND in the recruiter check. A job is visible only
--     when its recruiter is BOTH eligible AND publishable.
--   * pm_opportunities_select: the same OR -> AND in the policy's inlined copy
--     of the predicate (the direct-read path for the same jobs). The adapter's
--     earlier copy of this policy (v3.2 file line 731, eligible only) is NOT
--     touched: it is superseded in-file by the Section 9 re-creation, which is
--     the effective definition.
--   * jobs() itself is NOT redefined: it delegates to job_visible(), so the
--     correction propagates through the RPC path unchanged. apply(),
--     my_matching_alerts() and dismiss_alert() also call job_visible(), so they
--     inherit the correction consistently.
--   * Nothing else changes: quotas, actor() MFA/session enforcement, blocking,
--     privacy (pm_public_recruiter_card still gates recruiter display fields on
--     publishable alone), and the status/authorization/team predicates are
--     byte-identical to v3.2.
-- Rollback: player_market_v33_jobs_visibility_rollback_review_only.sql restores
--   the exact v3.2 definitions verbatim.
-- Verification: the DO block at the end raises unless the expected post-state
--   holds (v3.2 package style).

CREATE OR REPLACE FUNCTION hoopcheck_player_market.job_visible(p_job uuid,p_viewer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
SELECT p_viewer IS NOT NULL AND p_viewer=hoopcheck_player_market.actor() AND EXISTS(
SELECT 1 FROM hoopcheck_player_market.opportunities j
JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)
JOIN public.teams t ON t.id=j.team_id
WHERE j.id=p_job AND j.status='active' AND j.deadline>now()
AND j.vacancy_verified_at IS NOT NULL AND j.moderation_approved_at IS NOT NULL AND NOT j.upfront_fee_required
AND a.expires_at>now() AND t.active IS TRUE AND (hoopcheck_player_market.recruiter_eligible(j.recruiter_id) AND hoopcheck_player_market.recruiter_publishable(j.recruiter_id))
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
    AND (hoopcheck_player_market.recruiter_eligible(opportunities.recruiter_id) AND hoopcheck_player_market.recruiter_publishable(opportunities.recruiter_id))
    AND hoopcheck_player_market.unblocked(auth.uid(), opportunities.recruiter_id)
  )
);
-- Self-verification (v3.2 package style): raise unless the expected post-state holds.
DO $verify_v33$
DECLARE
  n integer;
  jv text;
  pol text;
BEGIN
  -- pg_get_functiondef returns the body verbatim and pg_get_expr deparses with schema-qualified calls; strip the schema prefix so the AND/OR patterns match the stored text.
  jv := replace(pg_get_functiondef('hoopcheck_player_market.job_visible(uuid,uuid)'::regprocedure), 'hoopcheck_player_market.', '');
  SELECT replace(pg_get_expr(polqual, polrelid), 'hoopcheck_player_market.', '') INTO pol FROM pg_policy WHERE polname = 'pm_opportunities_select' AND polrelid = 'hoopcheck_player_market.opportunities'::regclass;
  IF jv NOT LIKE '%recruiter_eligible(j.recruiter_id) AND recruiter_publishable(j.recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 verification: job_visible does not enforce recruiter_publishable (AND)'; END IF;
  IF jv LIKE '%recruiter_eligible(j.recruiter_id) OR recruiter_publishable(j.recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 verification: job_visible still has the OR recruiter check'; END IF;
  IF pol NOT LIKE '%recruiter_eligible(recruiter_id) AND recruiter_publishable(recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 verification: pm_opportunities_select does not enforce recruiter_publishable (AND)'; END IF;
  IF pol LIKE '%recruiter_eligible(recruiter_id) OR recruiter_publishable(recruiter_id)%' THEN RAISE EXCEPTION 'v3.3 verification: pm_opportunities_select still has the OR recruiter check'; END IF;
  IF jv NOT LIKE '%vacancy_verified_at IS NOT NULL%' OR jv NOT LIKE '%recruiter_authorizations%' OR jv NOT LIKE '%unblocked(p_viewer%' THEN RAISE EXCEPTION 'v3.3 verification: job_visible lost a status/authorization/blocking predicate'; END IF;
  IF pg_get_functiondef('hoopcheck_player_market.recruiter_publishable(uuid)'::regprocedure) NOT LIKE '%recruiter_publish_opt_in%' THEN RAISE EXCEPTION 'v3.3 verification: recruiter_publishable missing opt-in check'; END IF;
  IF pg_get_functiondef('hoopcheck_player_market.recruiter_eligible(uuid)'::regprocedure) NOT LIKE '%recruiter_authorizations%' THEN RAISE EXCEPTION 'v3.3 verification: recruiter_eligible missing authorization check'; END IF;
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname = 'hoopcheck_player_market' AND policyname LIKE 'pm_%';
  IF n <> 37 THEN RAISE EXCEPTION 'v3.3 verification: expected 37 pm_* policies, found %', n; END IF;
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace WHERE ns.nspname = 'hoopcheck_player_market';
  IF n <> 30 THEN RAISE EXCEPTION 'v3.3 verification: expected 30 hoopcheck_player_market functions, found %', n; END IF;
  SELECT count(*) INTO n FROM information_schema.tables WHERE table_schema = 'hoopcheck_player_market';
  IF n <> 12 THEN RAISE EXCEPTION 'v3.3 verification: expected 12 hoopcheck_player_market tables, found %', n; END IF;
  RAISE NOTICE 'Player Market v3.3 verification: jobs visibility enforces recruiter_publishable (job_visible + pm_opportunities_select)';
END $verify_v33$;

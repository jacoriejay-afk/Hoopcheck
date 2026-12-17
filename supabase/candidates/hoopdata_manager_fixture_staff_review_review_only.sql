-- REVIEW ONLY: install after the explicit scoped claim and lifecycle intake
-- packages. This records a review decision, never writes canonical fixtures,
-- creates publication rights, publishes scores, or enrolls Arena issuers.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
CREATE FUNCTION hoopcheck_security.require_fixture_review_owner()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $gate$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR hoopcheck_security.is_approved_owner() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR hoopcheck_deletion_private.active_caller_session() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.admin_roles a WHERE a.user_id=actor AND lower(btrim(a.role))='admin')
 THEN RAISE EXCEPTION 'Approved owner admin access required' USING ERRCODE='42501'; END IF;
 RETURN actor;
END $gate$;
REVOKE ALL ON FUNCTION hoopcheck_security.require_fixture_review_owner() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.admin_list_team_fixture_proposals(p_limit integer DEFAULT 50)
RETURNS TABLE(id uuid,kind text,team_id uuid,opponent_team_id uuid,league_id uuid,existing_game_id uuid,previous_scheduled_at timestamptz,scheduled_at timestamptz,evidence text,submitted_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $list$
BEGIN
 PERFORM hoopcheck_security.require_fixture_review_owner();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid page size' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT s.id,s.kind,s.team_id,s.opponent_team_id,s.league_id,s.existing_game_id,s.previous_scheduled_at,s.scheduled_at,s.evidence,s.submitted_at
 FROM public.hoopdata_manager_submissions s
 WHERE s.status='pending' AND s.kind IN ('schedule','reschedule','postpone','cancel')
 ORDER BY s.submitted_at,s.id LIMIT p_limit;
END $list$;
REVOKE ALL ON FUNCTION public.admin_list_team_fixture_proposals(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_team_fixture_proposals(integer) TO authenticated;

-- Close the unrestricted status UPDATE path on this new intake table. Direct
-- SELECT and producer RLS remain unchanged; owner decisions use the RPC below.
REVOKE UPDATE ON public.hoopdata_manager_submissions FROM service_role;
CREATE FUNCTION public.admin_review_team_fixture_proposal(p_id uuid,p_expected_game uuid,p_expected_previous_tipoff timestamptz,
 p_expected_scheduled_at timestamptz,p_decision text,p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $review$
DECLARE actor uuid:=hoopcheck_security.require_fixture_review_owner();
 owner_id uuid; s public.hoopdata_manager_submissions%ROWTYPE;
BEGIN
 IF p_id IS NULL OR p_expected_scheduled_at IS NULL OR p_decision IS NULL
 OR p_decision NOT IN ('approved','rejected') OR p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 1 AND 2000
 THEN RAISE EXCEPTION 'Invalid fixture review' USING ERRCODE='22023'; END IF;
 SELECT submitted_by INTO owner_id FROM public.hoopdata_manager_submissions WHERE id=p_id;
 IF owner_id IS NULL THEN RETURN NULL; END IF;
 IF owner_id=actor THEN RAISE EXCEPTION 'Independent reviewer required' USING ERRCODE='42501'; END IF;
 -- Same account-deletion namespace as the app's reviewed workflows. Lock in
 -- stable actor/subject order to prevent crossed review/deletion lock ordering.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(actor,owner_id)::text,17001));
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(greatest(actor,owner_id)::text,17001));
 PERFORM hoopcheck_security.require_fixture_review_owner();
 SELECT * INTO s FROM public.hoopdata_manager_submissions WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR s.submitted_by<>owner_id OR s.kind NOT IN ('schedule','reschedule','postpone','cancel')
 OR s.existing_game_id IS DISTINCT FROM p_expected_game OR s.previous_scheduled_at IS DISTINCT FROM p_expected_previous_tipoff
 OR s.scheduled_at IS DISTINCT FROM p_expected_scheduled_at THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.requester_id=actor AND c.entity_type='team'
 AND c.entity_id IN (s.team_id,s.opponent_team_id) AND c.status='approved')
 THEN RAISE EXCEPTION 'Independent reviewer required' USING ERRCODE='42501'; END IF;
 IF s.status<>'pending' THEN
  IF s.status=p_decision AND s.reviewed_by=actor AND s.review_note=btrim(p_note)
   THEN RETURN jsonb_build_object('id',s.id,'status',s.status,'published',false); END IF;
  RETURN NULL;
 END IF;
 IF p_decision='approved' THEN
  IF NOT EXISTS(SELECT FROM public.profile_claim_requests c JOIN public.profiles p ON p.id=c.requester_id
    WHERE c.requester_id=s.submitted_by AND c.entity_type='team' AND c.team_directory='men'
      AND c.entity_id=s.team_id AND c.status='approved' AND p.account_type IN ('manager','club_admin'))
  OR EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=s.submitted_by AND d.status IN ('pending','processing','failed','completed'))
  OR NOT EXISTS(SELECT FROM public.teams t JOIN public.teams o ON o.id=s.opponent_team_id JOIN public.leagues l ON l.id=s.league_id
    WHERE t.id=s.team_id AND t.active AND o.active AND l.active AND t.league_id=l.id AND o.league_id=l.id
      AND t.basketball_type='mens' AND o.basketball_type='mens' AND l.basketball_type='mens')
  OR (s.kind IN ('schedule','reschedule') AND s.scheduled_at NOT BETWEEN clock_timestamp() AND clock_timestamp()+interval '18 months')
  THEN RETURN NULL; END IF;
  IF s.kind<>'schedule' THEN
   PERFORM 1 FROM public.fan_live_games g WHERE g.id=s.existing_game_id AND g.team_id=s.team_id
    AND g.opponent_team_id=s.opponent_team_id AND g.league_id=s.league_id AND g.scheduled_at=s.previous_scheduled_at
    AND g.status IN ('scheduled','postponed') AND (g.status<>'postponed' OR s.kind<>'postpone')
    AND g.started_at IS NULL AND g.ends_at IS NULL AND g.home_score IS NULL AND g.away_score IS NULL FOR SHARE;
   IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
 END IF;
 UPDATE public.hoopdata_manager_submissions SET status=p_decision,reviewed_by=actor,reviewed_at=clock_timestamp(),review_note=btrim(p_note) WHERE id=s.id;
 RETURN jsonb_build_object('id',s.id,'status',p_decision,'published',false);
END $review$;
REVOKE ALL ON FUNCTION public.admin_review_team_fixture_proposal(uuid,uuid,timestamptz,timestamptz,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_review_team_fixture_proposal(uuid,uuid,timestamptz,timestamptz,text,text) TO authenticated;
COMMIT;

-- REVIEW ONLY. Install after explicit claim scope and both existing manager
-- submission candidates in an isolated copy. No canonical game writes.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
ALTER TABLE public.hoopdata_manager_submissions
 ADD COLUMN existing_game_id uuid,
 ADD COLUMN previous_scheduled_at timestamptz;
-- Match the existing compiler-generated names explicitly via the catalog,
-- refusing uncertain baselines instead of dropping unrelated constraints.
DO $constraints$ DECLARE item record; dropped int:=0; BEGIN
 FOR item IN SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint
 WHERE conrelid='public.hoopdata_manager_submissions'::regclass AND contype='c'
 LOOP
  IF item.definition LIKE 'CHECK ((kind = ANY (%' OR
      (item.definition LIKE 'CHECK (%kind%' AND item.definition LIKE '%team_score IS NULL%' AND item.definition LIKE '%opponent_score IS NOT NULL%')
  THEN
   EXECUTE format('ALTER TABLE public.hoopdata_manager_submissions DROP CONSTRAINT %I',item.conname);
   dropped:=dropped+1;
  END IF;
 END LOOP;
 IF dropped<>2 THEN RAISE EXCEPTION 'Existing intake constraints drifted'; END IF;
END $constraints$;
ALTER TABLE public.hoopdata_manager_submissions ADD CONSTRAINT manager_fixture_kind_payload CHECK (
 (kind='schedule' AND team_score IS NULL AND opponent_score IS NULL AND existing_game_id IS NULL AND previous_scheduled_at IS NULL) OR
 (kind='result' AND team_score IS NOT NULL AND opponent_score IS NOT NULL AND team_score<>opponent_score AND existing_game_id IS NULL AND previous_scheduled_at IS NULL) OR
 (kind IN ('reschedule','postpone','cancel') AND team_score IS NULL AND opponent_score IS NULL AND existing_game_id IS NOT NULL AND previous_scheduled_at IS NOT NULL
  AND (CASE WHEN kind='reschedule' THEN scheduled_at<>previous_scheduled_at ELSE scheduled_at=previous_scheduled_at END)));
GRANT INSERT(existing_game_id,previous_scheduled_at) ON public.hoopdata_manager_submissions TO authenticated;
ALTER POLICY hoopdata_manager_submit_own_verified_team ON public.hoopdata_manager_submissions WITH CHECK (
 submitted_by=(SELECT auth.uid()) AND status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL
 AND EXISTS(SELECT 1 FROM public.profile_claim_requests c WHERE c.requester_id=(SELECT auth.uid()) AND c.entity_type='team'
   AND c.entity_id=hoopdata_manager_submissions.team_id AND c.team_directory='men' AND c.status='approved')
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.account_type IN ('manager','club_admin'))
 AND EXISTS(SELECT 1 FROM public.teams t JOIN public.teams o ON o.id=opponent_team_id
    JOIN public.leagues l ON l.id=hoopdata_manager_submissions.league_id
    WHERE t.id=hoopdata_manager_submissions.team_id AND t.active AND o.active AND l.active
      AND t.league_id=l.id AND o.league_id=l.id AND t.basketball_type='mens' AND o.basketball_type='mens' AND l.basketball_type='mens')
 AND ((kind='schedule' AND scheduled_at>=now()-interval '1 day' AND scheduled_at<=now()+interval '18 months')
   OR (kind='result' AND scheduled_at<=now() AND scheduled_at>=now()-interval '30 days')
   OR (kind IN ('reschedule','postpone','cancel')
    AND (kind<>'reschedule' OR (scheduled_at>now() AND scheduled_at<=now()+interval '18 months'))
    AND EXISTS(SELECT 1 FROM public.fan_live_games g
     WHERE g.id=existing_game_id AND g.team_id=hoopdata_manager_submissions.team_id
       AND g.opponent_team_id=hoopdata_manager_submissions.opponent_team_id AND g.league_id=hoopdata_manager_submissions.league_id
       AND g.scheduled_at=previous_scheduled_at AND g.status IN ('scheduled','postponed')
       AND (g.status<>'postponed' OR hoopdata_manager_submissions.kind<>'postpone'))))
);
CREATE FUNCTION public.hoopdata_submit_manager_fixture_change(p_game uuid,p_expected_tipoff timestamptz,p_kind text,p_new_tipoff timestamptz,p_evidence text,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $intake$
DECLARE result_id uuid; result_status text; target_time timestamptz; fixture record;
BEGIN
 IF auth.uid() IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR p_game IS NULL OR p_expected_tipoff IS NULL OR p_request IS NULL OR p_kind NOT IN ('reschedule','postpone','cancel') OR p_kind IS NULL
 OR (p_kind='reschedule') IS DISTINCT FROM (p_new_tipoff IS NOT NULL)
 OR p_evidence IS NULL OR length(btrim(p_evidence)) NOT BETWEEN 1 AND 2000 THEN RETURN NULL; END IF;
 target_time:=coalesce(p_new_tipoff,p_expected_tipoff);
 -- Retries are receipts, not a new proposal made with an old fixture snapshot.
 SELECT id,status INTO result_id,result_status FROM public.hoopdata_manager_submissions
 WHERE submitted_by=auth.uid() AND request_id=p_request AND existing_game_id=p_game AND kind=p_kind
 AND previous_scheduled_at=p_expected_tipoff AND scheduled_at=target_time AND evidence=btrim(p_evidence);
 IF FOUND THEN RETURN jsonb_build_object('id',result_id,'status',result_status); END IF;
 IF EXISTS (SELECT FROM public.hoopdata_manager_submissions WHERE submitted_by=auth.uid() AND request_id=p_request) THEN RETURN NULL; END IF;
 SELECT g.team_id,g.opponent_team_id,g.league_id INTO fixture FROM public.fan_live_games g WHERE g.id=p_game AND g.scheduled_at=p_expected_tipoff
 AND g.status IN ('scheduled','postponed');
 IF NOT FOUND OR fixture.team_id IS NULL OR fixture.opponent_team_id IS NULL OR fixture.league_id IS NULL THEN RETURN NULL; END IF;
 INSERT INTO public.hoopdata_manager_submissions(team_id,opponent_team_id,league_id,scheduled_at,kind,evidence,request_id,existing_game_id,previous_scheduled_at)
 VALUES(fixture.team_id,fixture.opponent_team_id,fixture.league_id,target_time,p_kind,btrim(p_evidence),p_request,p_game,p_expected_tipoff)
 ON CONFLICT(submitted_by,request_id) DO NOTHING RETURNING id,status INTO result_id,result_status;
 IF result_id IS NULL THEN
  SELECT id,status INTO result_id,result_status FROM public.hoopdata_manager_submissions
  WHERE submitted_by=auth.uid() AND request_id=p_request AND existing_game_id=p_game AND kind=p_kind
  AND previous_scheduled_at=p_expected_tipoff AND scheduled_at=target_time AND evidence=btrim(p_evidence);
 END IF;
 IF result_id IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('id',result_id,'status',result_status);
END;
$intake$;
REVOKE ALL ON FUNCTION public.hoopdata_submit_manager_fixture_change(uuid,timestamptz,text,timestamptz,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopdata_submit_manager_fixture_change(uuid,timestamptz,text,timestamptz,text,uuid) TO authenticated;
COMMIT;

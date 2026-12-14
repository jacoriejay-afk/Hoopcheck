-- REVIEW ONLY. Primary schedule-only writes; no historical score or chat changes.
BEGIN;
CREATE FUNCTION public.hoopdata_commit_primary_schedule(p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $schedule$
DECLARE item record; old public.fan_live_games%ROWTYPE; writes integer:=0; seen text[]:=ARRAY[]::text[];
BEGIN
 IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array' THEN RETURN NULL; END IF;
 IF jsonb_array_length(p_rows)>1000 THEN RETURN NULL; END IF;
 -- Same lock as the reviewed secondary publisher. No concurrent cross-source
 -- insertion can bypass the duplicate check in this replacement path.
 LOCK TABLE public.fan_live_games IN SHARE ROW EXCLUSIVE MODE;
 FOR item IN SELECT * FROM jsonb_to_recordset(p_rows) AS x(team_id uuid,opponent_team_id uuid,opponent_name text,provider_game_id text,provider_league_id bigint,status text,scheduled_at timestamptz,league_name text,country text) LOOP
  IF item.provider_game_id IS NULL OR item.provider_game_id !~ '^[1-9][0-9]*$' OR item.provider_game_id=ANY(seen)
  OR item.provider_league_id IS NULL OR item.provider_league_id<=0 OR item.team_id IS NULL OR item.opponent_team_id IS NULL OR item.team_id=item.opponent_team_id
  OR item.opponent_name IS NULL OR length(btrim(item.opponent_name))=0 OR item.scheduled_at IS NULL
  OR coalesce(item.status,'') NOT IN ('scheduled','postponed','cancelled','abandoned') THEN RAISE EXCEPTION 'Invalid primary schedule row'; END IF;
  seen:=array_append(seen,item.provider_game_id);
  IF NOT EXISTS(SELECT 1 FROM public.teams WHERE id=item.team_id AND active IS TRUE) OR NOT EXISTS(SELECT 1 FROM public.teams WHERE id=item.opponent_team_id AND active IS TRUE) THEN CONTINUE; END IF;
  SELECT * INTO old FROM public.fan_live_games WHERE provider_source='api-sports-basketball' AND provider_game_id=item.provider_game_id;
  IF FOUND THEN
   -- Never overwrite confirmed scores, final/live games, club identity or historical records.
   IF old.team_id IS DISTINCT FROM item.team_id OR old.opponent_team_id IS DISTINCT FROM item.opponent_team_id OR old.provider_league_id IS DISTINCT FROM item.provider_league_id
   OR old.status NOT IN ('scheduled','postponed','cancelled','canceled','abandoned') OR old.home_score IS NOT NULL OR old.away_score IS NOT NULL
   OR old.started_at IS NOT NULL OR old.ends_at IS NOT NULL THEN CONTINUE; END IF;
   IF EXISTS(SELECT 1 FROM public.fan_live_games g WHERE g.id<>old.id AND g.scheduled_at BETWEEN item.scheduled_at-interval '36 hours' AND item.scheduled_at+interval '36 hours'
    AND ((g.team_id=item.team_id AND g.opponent_team_id=item.opponent_team_id) OR (g.team_id=item.opponent_team_id AND g.opponent_team_id=item.team_id)
    OR (g.opponent_team_id IS NULL AND g.team_id IN(item.team_id,item.opponent_team_id)))) THEN CONTINUE; END IF;
   UPDATE public.fan_live_games SET scheduled_at=item.scheduled_at,status=item.status WHERE id=old.id;
   writes:=writes+1; CONTINUE;
  END IF;
  IF item.status<>'scheduled' OR item.scheduled_at<=clock_timestamp() THEN CONTINUE; END IF;
  IF EXISTS(SELECT 1 FROM public.fan_live_games g WHERE g.scheduled_at BETWEEN item.scheduled_at-interval '36 hours' AND item.scheduled_at+interval '36 hours'
   AND ((g.team_id=item.team_id AND g.opponent_team_id=item.opponent_team_id) OR (g.team_id=item.opponent_team_id AND g.opponent_team_id=item.team_id)
    OR (g.opponent_team_id IS NULL AND g.team_id IN(item.team_id,item.opponent_team_id)))) THEN CONTINUE; END IF;
  INSERT INTO public.fan_live_games(team_id,opponent_team_id,opponent_name,provider_source,provider_game_id,provider_league_id,status,scheduled_at,league_name,country)
  VALUES(item.team_id,item.opponent_team_id,item.opponent_name,'api-sports-basketball',item.provider_game_id,item.provider_league_id,item.status,item.scheduled_at,item.league_name,item.country);
  writes:=writes+1;
 END LOOP;
 RETURN writes;
END;
$schedule$;
REVOKE ALL ON FUNCTION public.hoopdata_commit_primary_schedule(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hoopdata_commit_primary_schedule(jsonb) TO service_role;
COMMIT;

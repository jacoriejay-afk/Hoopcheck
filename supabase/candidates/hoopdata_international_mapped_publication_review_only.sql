-- REVIEW ONLY: requires stage and reviewed-publication candidates.
BEGIN;
CREATE TABLE public.hoopdata_international_league_map (
 provider text NOT NULL CHECK(provider IN ('highlightly','sportapi','sportdb')),
 provider_league_id text NOT NULL CHECK(provider_league_id ~ '^[1-9][0-9]{0,17}$'),
 canonical_league_id uuid NOT NULL REFERENCES public.leagues(id),
 reviewer_id uuid NOT NULL,
 evidence text NOT NULL CHECK(length(btrim(evidence)) BETWEEN 1 AND 1000),
 durable_publication_rights_evidence text NOT NULL CHECK(length(btrim(durable_publication_rights_evidence)) BETWEEN 1 AND 1000),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 valid_until timestamptz NOT NULL CHECK(valid_until>reviewed_at),
 enabled boolean NOT NULL DEFAULT false,
 exclusive_new_fixture boolean NOT NULL DEFAULT false,
 PRIMARY KEY(provider,provider_league_id)
);
CREATE TABLE public.hoopdata_international_team_map (
 provider text NOT NULL,
 provider_league_id text NOT NULL,
 provider_team_id text NOT NULL CHECK(provider_team_id ~ '^[1-9][0-9]*$'),
 team_id uuid NOT NULL REFERENCES public.teams(id),
 reviewer_id uuid NOT NULL,
 evidence text NOT NULL CHECK(length(btrim(evidence)) BETWEEN 1 AND 1000),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 valid_until timestamptz NOT NULL CHECK(valid_until>reviewed_at),
 enabled boolean NOT NULL DEFAULT false,
 PRIMARY KEY(provider,provider_league_id,provider_team_id),
 UNIQUE(provider,provider_league_id,team_id),
 FOREIGN KEY(provider,provider_league_id) REFERENCES public.hoopdata_international_league_map(provider,provider_league_id)
);
ALTER TABLE public.hoopdata_international_league_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hoopdata_international_team_map ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hoopdata_international_league_map,public.hoopdata_international_team_map FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.hoopdata_international_league_map,public.hoopdata_international_team_map TO service_role;
CREATE FUNCTION public.hoopdata_publish_mapped_schedule_day(p_provider text,p_league text,p_date date,p_observed timestamptz,p_rights_until timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $mapped$
DECLARE l public.hoopdata_international_league_map%ROWTYPE; h public.hoopdata_international_team_map%ROWTYPE; a public.hoopdata_international_team_map%ROWTYPE; s public.hoopdata_international_schedule_stage%ROWTYPE;
 prior public.hoopdata_international_publication_approvals%ROWTYPE; current_game public.fan_live_games%ROWTYPE;
 item jsonb; tip timestamptz; expiry timestamptz; result jsonb; published integer:=0; existing integer:=0; held integer:=0; updated integer:=0;
BEGIN
 SELECT * INTO s FROM public.hoopdata_international_schedule_stage WHERE provider=p_provider AND provider_league_id=p_league AND fixture_date=p_date AND observed_at=p_observed AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR p_rights_until IS NULL OR p_rights_until<=clock_timestamp() THEN RETURN jsonb_build_object('published',0,'existing',0,'updated',0,'held',0,'state','stage-or-rights-expired'); END IF;
 SELECT * INTO l FROM public.hoopdata_international_league_map WHERE provider=p_provider AND provider_league_id=p_league AND enabled AND reviewed_at<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('published',0,'existing',0,'updated',0,'held',jsonb_array_length(s.fixtures),'state','league-review-required'); END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(s.fixtures) LOOP
  tip:=(item->>'tipoff')::timestamptz;
  IF item->>'status' NOT IN ('scheduled','postponed','cancelled') OR (item->>'status'='scheduled' AND tip<=clock_timestamp()) THEN held:=held+1;CONTINUE;END IF;
  SELECT * INTO h FROM public.hoopdata_international_team_map WHERE provider=p_provider AND provider_league_id=p_league AND provider_team_id=item->>'homeId' AND enabled AND reviewed_at<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN held:=held+1;CONTINUE;END IF;
  SELECT * INTO a FROM public.hoopdata_international_team_map WHERE provider=p_provider AND provider_league_id=p_league AND provider_team_id=item->>'awayId' AND enabled AND reviewed_at<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
  IF NOT FOUND OR h.team_id=a.team_id THEN held:=held+1;CONTINUE;END IF;
  expiry:=least(l.valid_until,h.valid_until,a.valid_until,p_rights_until,s.expires_at);
  IF expiry<=clock_timestamp() THEN held:=held+1;CONTINUE;END IF;
  -- Only refresh a fixture previously created by this provider, never a
  -- reused primary/team-managed game. Current reviewed rights and maps remain mandatory.
  SELECT * INTO prior FROM public.hoopdata_international_publication_approvals
   WHERE provider=p_provider AND provider_game_id=item->>'gameId' FOR UPDATE;
  IF FOUND AND prior.published_game_id IS NOT NULL THEN
   IF prior.provider_league_id<>p_league OR prior.provider_home_id<>item->>'homeId'
    OR prior.provider_away_id<>item->>'awayId' OR prior.canonical_league_id<>l.canonical_league_id
    OR prior.home_id<>h.team_id OR prior.away_id<>a.team_id THEN held:=held+1;CONTINUE;END IF;
   LOCK TABLE public.fan_live_games IN SHARE ROW EXCLUSIVE MODE;
   SELECT * INTO current_game FROM public.fan_live_games WHERE id=prior.published_game_id FOR UPDATE;
   IF NOT FOUND THEN held:=held+1;CONTINUE;END IF;
   IF current_game.provider_source='hoopdata-'||p_provider AND current_game.provider_game_id=prior.provider_game_id
    AND current_game.provider_league_id=p_league::bigint AND current_game.league_id=l.canonical_league_id
    AND current_game.team_id=h.team_id AND current_game.opponent_team_id=a.team_id THEN
    IF current_game.scheduled_at IS DISTINCT FROM prior.approved_tipoff THEN held:=held+1;CONTINUE;END IF;
    IF current_game.status=item->>'status' AND current_game.scheduled_at=tip THEN existing:=existing+1;CONTINUE;END IF;
    IF NOT l.exclusive_new_fixture OR NOT prior.exclusive_new_fixture OR s.observed_at<=prior.reviewed_at
     OR current_game.status NOT IN ('scheduled','postponed')
     OR current_game.home_score IS NOT NULL OR current_game.away_score IS NOT NULL
     OR current_game.started_at IS NOT NULL OR current_game.ends_at IS NOT NULL
     OR (item->>'status'<>'scheduled' AND tip IS DISTINCT FROM current_game.scheduled_at)
     OR NOT EXISTS(SELECT 1 FROM public.leagues WHERE id=l.canonical_league_id AND active IS TRUE)
     OR (SELECT count(*) FROM public.teams WHERE id IN(h.team_id,a.team_id) AND active IS TRUE)<>2
     OR EXISTS(SELECT 1 FROM public.fan_live_games g WHERE g.id<>current_game.id
       AND g.scheduled_at BETWEEN tip-interval '36 hours' AND tip+interval '36 hours'
       AND ((g.team_id=h.team_id AND g.opponent_team_id=a.team_id)
         OR (g.team_id=a.team_id AND g.opponent_team_id=h.team_id)
         OR (g.opponent_team_id IS NULL AND g.team_id IN(h.team_id,a.team_id))))
     OR expiry<=clock_timestamp() THEN held:=held+1;CONTINUE;END IF;
    UPDATE public.fan_live_games SET scheduled_at=tip,status=item->>'status' WHERE id=current_game.id;
    UPDATE public.hoopdata_international_publication_approvals
     SET approved_tipoff=tip,reviewed_at=clock_timestamp(),valid_until=expiry,
         rights_evidence=l.durable_publication_rights_evidence
     WHERE provider=p_provider AND provider_game_id=prior.provider_game_id;
    updated:=updated+1;CONTINUE;
   END IF;
  END IF;
  -- Cancelled/postponed observations never create a fixture or change a reused game.
  IF item->>'status'<>'scheduled' THEN held:=held+1;CONTINUE;END IF;
  -- Never replace an existing review, team mapping or tipoff silently.
  INSERT INTO public.hoopdata_international_publication_approvals(provider,provider_league_id,provider_game_id,provider_home_id,provider_away_id,canonical_league_id,home_id,away_id,approved_tipoff,reviewer_id,evidence,rights_evidence,valid_until,exclusive_new_fixture)
  VALUES(p_provider,p_league,item->>'gameId',item->>'homeId',item->>'awayId',l.canonical_league_id,h.team_id,a.team_id,tip,l.reviewer_id,left(l.evidence||'; '||h.evidence||'; '||a.evidence,2000),l.durable_publication_rights_evidence,expiry,l.exclusive_new_fixture)
  ON CONFLICT(provider,provider_game_id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.hoopdata_international_publication_approvals x WHERE x.provider=p_provider AND x.provider_game_id=item->>'gameId' AND x.provider_league_id=p_league AND x.provider_home_id=item->>'homeId' AND x.provider_away_id=item->>'awayId' AND x.canonical_league_id=l.canonical_league_id AND x.home_id=h.team_id AND x.away_id=a.team_id AND x.approved_tipoff=tip AND x.valid_until>clock_timestamp() AND x.valid_until<=expiry AND (NOT x.exclusive_new_fixture OR l.exclusive_new_fixture)) THEN held:=held+1;CONTINUE;END IF;
  result:=public.hoopdata_publish_reviewed_fixture(p_provider,item->>'gameId');
  CASE result->>'state' WHEN 'published' THEN published:=published+1; WHEN 'existing' THEN existing:=existing+1; ELSE held:=held+1; END CASE;
 END LOOP;
 RETURN jsonb_build_object('published',published,'existing',existing,'updated',updated,'held',held,'state','processed');
END;
$mapped$;
REVOKE ALL ON FUNCTION public.hoopdata_publish_mapped_schedule_day(text,text,date,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hoopdata_publish_mapped_schedule_day(text,text,date,timestamptz,timestamptz) TO service_role;
COMMIT;

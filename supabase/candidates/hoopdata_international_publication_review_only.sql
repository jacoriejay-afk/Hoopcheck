-- REVIEW ONLY. Requires schedule stage candidate. Never seed approvals automatically.
BEGIN;
CREATE TABLE public.hoopdata_international_publication_approvals (
 provider text NOT NULL CHECK(provider IN ('highlightly','sportapi','sportdb')),
 provider_league_id text NOT NULL CHECK(provider_league_id ~ '^[1-9][0-9]*$'),
 provider_game_id text NOT NULL CHECK(provider_game_id ~ '^[1-9][0-9]*$'),
 provider_home_id text NOT NULL CHECK(provider_home_id ~ '^[1-9][0-9]*$'),
 provider_away_id text NOT NULL CHECK(provider_away_id ~ '^[1-9][0-9]*$'),
 canonical_league_id uuid NOT NULL REFERENCES public.leagues(id),
 home_id uuid NOT NULL REFERENCES public.teams(id),
 away_id uuid NOT NULL REFERENCES public.teams(id),
 approved_tipoff timestamptz NOT NULL,
 reviewer_id uuid NOT NULL,
 evidence text NOT NULL CHECK(length(btrim(evidence)) BETWEEN 1 AND 2000),
 rights_evidence text NOT NULL CHECK(length(btrim(rights_evidence)) BETWEEN 1 AND 2000),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 valid_until timestamptz NOT NULL CHECK(valid_until>reviewed_at),
 exclusive_new_fixture boolean NOT NULL DEFAULT false,
 published_game_id uuid REFERENCES public.fan_live_games(id),
 PRIMARY KEY(provider,provider_game_id),
 CHECK(home_id<>away_id AND provider_home_id<>provider_away_id)
);
ALTER TABLE public.hoopdata_international_publication_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hoopdata_international_publication_approvals FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.hoopdata_international_publication_approvals TO service_role;
CREATE FUNCTION public.hoopdata_publish_reviewed_fixture(p_provider text,p_game text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $publish$
DECLARE a public.hoopdata_international_publication_approvals%ROWTYPE; stage public.hoopdata_international_schedule_stage%ROWTYPE;
 item jsonb; matches integer; exact_count integer; gid uuid; lname text; cname text; oname text;
BEGIN
 SELECT * INTO a FROM public.hoopdata_international_publication_approvals WHERE provider=p_provider AND provider_game_id=p_game FOR UPDATE;
 IF NOT FOUND OR a.valid_until<=clock_timestamp() OR a.reviewed_at>clock_timestamp() THEN RETURN jsonb_build_object('state','review-required'); END IF;
 SELECT * INTO stage FROM public.hoopdata_international_schedule_stage WHERE provider=a.provider AND provider_league_id=a.provider_league_id
 AND fixture_date=(a.approved_tipoff AT TIME ZONE 'UTC')::date AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','stage-expired'); END IF;
 SELECT value INTO item FROM jsonb_array_elements(stage.fixtures) WHERE value->>'gameId'=a.provider_game_id;
 IF NOT FOUND OR item->>'homeId' IS DISTINCT FROM a.provider_home_id OR item->>'awayId' IS DISTINCT FROM a.provider_away_id
 OR (item->>'tipoff')::timestamptz IS DISTINCT FROM a.approved_tipoff OR item->>'status' IS DISTINCT FROM 'scheduled' THEN RETURN jsonb_build_object('state','review-required'); END IF;
 SELECT name,country INTO lname,cname FROM public.leagues WHERE id=a.canonical_league_id AND active IS TRUE;
 SELECT name INTO oname FROM public.teams WHERE id=a.away_id AND active IS TRUE;
 IF lname IS NULL OR oname IS NULL OR NOT EXISTS(SELECT 1 FROM public.teams WHERE id=a.home_id AND active IS TRUE) THEN RETURN jsonb_build_object('state','review-required'); END IF;
 -- Serialize this reviewed writer with other writes to the canonical table.
 LOCK TABLE public.fan_live_games IN SHARE ROW EXCLUSIVE MODE;
 SELECT count(*),count(*) FILTER(WHERE league_id=a.canonical_league_id AND scheduled_at=a.approved_tipoff)
 INTO matches,exact_count FROM public.fan_live_games WHERE scheduled_at BETWEEN a.approved_tipoff-interval '36 hours' AND a.approved_tipoff+interval '36 hours'
 AND ((team_id=a.home_id AND opponent_team_id=a.away_id) OR (team_id=a.away_id AND opponent_team_id=a.home_id));
 IF matches=1 AND exact_count=1 THEN
 SELECT id INTO gid FROM public.fan_live_games WHERE league_id=a.canonical_league_id AND scheduled_at=a.approved_tipoff
 AND ((team_id=a.home_id AND opponent_team_id=a.away_id) OR (team_id=a.away_id AND opponent_team_id=a.home_id));
 IF a.published_game_id IS NOT NULL AND a.published_game_id<>gid THEN RETURN jsonb_build_object('state','review-required'); END IF;
 UPDATE public.hoopdata_international_publication_approvals SET published_game_id=gid WHERE provider=p_provider AND provider_game_id=p_game;
 RETURN jsonb_build_object('state','existing','gameId',gid);
 END IF;
 IF matches>0 OR a.published_game_id IS NOT NULL OR NOT a.exclusive_new_fixture OR a.approved_tipoff<=clock_timestamp()
 OR EXISTS(SELECT 1 FROM public.fan_live_games WHERE provider_source='hoopdata-'||p_provider AND provider_game_id=p_game)
 OR EXISTS(SELECT 1 FROM public.fan_live_games WHERE scheduled_at BETWEEN a.approved_tipoff-interval '36 hours' AND a.approved_tipoff+interval '36 hours'
 AND opponent_team_id IS NULL AND team_id IN(a.home_id,a.away_id)) THEN RETURN jsonb_build_object('state','review-required'); END IF;
 IF a.valid_until<=clock_timestamp() OR stage.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('state','review-required'); END IF;
 INSERT INTO public.fan_live_games(team_id,opponent_team_id,opponent_name,status,scheduled_at,league_id,league_name,country,provider_source,provider_game_id,provider_league_id)
 VALUES(a.home_id,a.away_id,oname,'scheduled',a.approved_tipoff,a.canonical_league_id,lname,cname,'hoopdata-'||p_provider,p_game,a.provider_league_id::bigint)
 RETURNING id INTO gid;
 UPDATE public.hoopdata_international_publication_approvals SET published_game_id=gid WHERE provider=p_provider AND provider_game_id=p_game;
 RETURN jsonb_build_object('state','published','gameId',gid);
END;
$publish$;
REVOKE ALL ON FUNCTION public.hoopdata_publish_reviewed_fixture(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hoopdata_publish_reviewed_fixture(text,text) TO service_role;
COMMIT;

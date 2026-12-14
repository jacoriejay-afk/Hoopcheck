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
 item jsonb; tip timestamptz; expiry timestamptz; result jsonb; published integer:=0; existing integer:=0; held integer:=0;
BEGIN
 SELECT * INTO s FROM public.hoopdata_international_schedule_stage WHERE provider=p_provider AND provider_league_id=p_league AND fixture_date=p_date AND observed_at=p_observed AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR p_rights_until IS NULL OR p_rights_until<=clock_timestamp() THEN RETURN jsonb_build_object('published',0,'existing',0,'held',0,'state','stage-or-rights-expired'); END IF;
 SELECT * INTO l FROM public.hoopdata_international_league_map WHERE provider=p_provider AND provider_league_id=p_league AND enabled AND reviewed_at<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('published',0,'existing',0,'held',jsonb_array_length(s.fixtures),'state','league-review-required'); END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(s.fixtures) LOOP
  tip:=(item->>'tipoff')::timestamptz;
  IF item->>'status'<>'scheduled' OR tip<=clock_timestamp() THEN held:=held+1;CONTINUE;END IF;
  SELECT * INTO h FROM public.hoopdata_international_team_map WHERE provider=p_provider AND provider_league_id=p_league AND provider_team_id=item->>'homeId' AND enabled AND reviewed_at<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
  IF NOT FOUND THEN held:=held+1;CONTINUE;END IF;
  SELECT * INTO a FROM public.hoopdata_international_team_map WHERE provider=p_provider AND provider_league_id=p_league AND provider_team_id=item->>'awayId' AND enabled AND reviewed_at<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
  IF NOT FOUND OR h.team_id=a.team_id THEN held:=held+1;CONTINUE;END IF;
  expiry:=least(l.valid_until,h.valid_until,a.valid_until,p_rights_until,s.expires_at);
  IF expiry<=clock_timestamp() THEN held:=held+1;CONTINUE;END IF;
  -- Never replace an existing review, team mapping or tipoff silently.
  INSERT INTO public.hoopdata_international_publication_approvals(provider,provider_league_id,provider_game_id,provider_home_id,provider_away_id,canonical_league_id,home_id,away_id,approved_tipoff,reviewer_id,evidence,rights_evidence,valid_until,exclusive_new_fixture)
  VALUES(p_provider,p_league,item->>'gameId',item->>'homeId',item->>'awayId',l.canonical_league_id,h.team_id,a.team_id,tip,l.reviewer_id,left(l.evidence||'; '||h.evidence||'; '||a.evidence,2000),l.durable_publication_rights_evidence,expiry,l.exclusive_new_fixture)
  ON CONFLICT(provider,provider_game_id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.hoopdata_international_publication_approvals x WHERE x.provider=p_provider AND x.provider_game_id=item->>'gameId' AND x.provider_league_id=p_league AND x.provider_home_id=item->>'homeId' AND x.provider_away_id=item->>'awayId' AND x.canonical_league_id=l.canonical_league_id AND x.home_id=h.team_id AND x.away_id=a.team_id AND x.approved_tipoff=tip AND x.valid_until>clock_timestamp() AND x.valid_until<=expiry AND (NOT x.exclusive_new_fixture OR l.exclusive_new_fixture)) THEN held:=held+1;CONTINUE;END IF;
  result:=public.hoopdata_publish_reviewed_fixture(p_provider,item->>'gameId');
  CASE result->>'state' WHEN 'published' THEN published:=published+1; WHEN 'existing' THEN existing:=existing+1; ELSE held:=held+1; END CASE;
 END LOOP;
 RETURN jsonb_build_object('published',published,'existing',existing,'held',held,'state','processed');
END;
$mapped$;
REVOKE ALL ON FUNCTION public.hoopdata_publish_mapped_schedule_day(text,text,date,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hoopdata_publish_mapped_schedule_day(text,text,date,timestamptz,timestamptz) TO service_role;
COMMIT;

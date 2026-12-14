-- REVIEW ONLY. Requires existing quota pools and verified rights before activation.
BEGIN;
-- A durable six-hour claim is distinct from the existing daily quota.
-- Never release a claim on timeout: a provider may already have charged it.
CREATE TABLE public.hoopdata_international_fixture_slots (
 provider text NOT NULL CHECK(provider IN ('highlightly','sportapi','sportdb')),
 slot bigint NOT NULL CHECK(slot>=0),
 PRIMARY KEY(provider,slot)
);
ALTER TABLE public.hoopdata_international_fixture_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hoopdata_international_fixture_slots FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON public.hoopdata_international_fixture_slots TO service_role;
CREATE FUNCTION public.hoopdata_claim_international_slot(p_provider text,p_slot bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $claim$
DECLARE current_slot bigint:=floor(extract(epoch FROM clock_timestamp())/21600); claimed integer;
BEGIN
 IF p_provider IS NULL OR p_provider NOT IN ('highlightly','sportapi','sportdb')
 OR p_slot IS DISTINCT FROM current_slot THEN RETURN false; END IF;
 DELETE FROM public.hoopdata_international_fixture_slots WHERE slot<current_slot-8;
 INSERT INTO public.hoopdata_international_fixture_slots(provider,slot) VALUES(p_provider,p_slot) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS claimed=ROW_COUNT;
 RETURN claimed=1;
END;
$claim$;
REVOKE ALL ON FUNCTION public.hoopdata_claim_international_slot(text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hoopdata_claim_international_slot(text,bigint) TO service_role;
CREATE TABLE public.hoopdata_international_schedule_stage (
 provider text NOT NULL CHECK(provider IN ('highlightly','sportapi','sportdb')),
 provider_league_id text NOT NULL CHECK(provider_league_id ~ '^[1-9][0-9]*$'),
 fixture_date date NOT NULL,
 observed_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at > observed_at AND expires_at <= observed_at + interval '24 hours'),
 fixtures jsonb NOT NULL CHECK(jsonb_typeof(fixtures)='array' AND jsonb_array_length(fixtures)<=1000),
 PRIMARY KEY(provider,provider_league_id,fixture_date)
);
ALTER TABLE public.hoopdata_international_schedule_stage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hoopdata_international_schedule_stage FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.hoopdata_international_schedule_stage TO service_role;
CREATE FUNCTION public.hoopdata_stage_international_day(p_provider text,p_league text,p_date date,p_observed timestamptz,p_expires timestamptz,p_rows jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE item jsonb; seen text[]:=ARRAY[]::text[]; game text; tip timestamptz; affected integer;
BEGIN
 IF p_provider IS NULL OR p_provider NOT IN ('highlightly','sportapi','sportdb') OR p_league IS NULL OR p_league !~ '^[1-9][0-9]*$' OR p_date IS NULL
 OR p_observed IS NULL OR p_expires IS NULL OR p_observed>clock_timestamp() OR p_expires<=clock_timestamp() OR p_expires>p_observed+interval '24 hours'
 OR p_rows IS NULL OR jsonb_typeof(p_rows)<>'array' THEN RETURN false; END IF;
 IF jsonb_array_length(p_rows)>1000 THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  game:=item->>'gameId';
  IF jsonb_typeof(item)<>'object' OR item->>'provider' IS DISTINCT FROM p_provider OR item->>'leagueId' IS DISTINCT FROM p_league
   OR game IS NULL OR game !~ '^[1-9][0-9]*$' OR game=ANY(seen)
   OR coalesce(item->>'homeId','') !~ '^[1-9][0-9]*$' OR coalesce(item->>'awayId','') !~ '^[1-9][0-9]*$'
   OR item->>'homeId'=item->>'awayId' OR coalesce(item->>'status','') NOT IN ('scheduled','postponed','cancelled')
   OR item->>'tipoff' IS NULL OR (item - ARRAY['provider','gameId','leagueId','homeId','awayId','status','tipoff']) <> '{}'::jsonb THEN RETURN false; END IF;
  tip:=(item->>'tipoff')::timestamptz;
  IF (tip AT TIME ZONE 'UTC')::date IS DISTINCT FROM p_date THEN RETURN false; END IF;
  seen:=array_append(seen,game);
 END LOOP;
 DELETE FROM public.hoopdata_international_schedule_stage WHERE expires_at<=clock_timestamp();
 INSERT INTO public.hoopdata_international_schedule_stage(provider,provider_league_id,fixture_date,observed_at,expires_at,fixtures)
 VALUES(p_provider,p_league,p_date,p_observed,p_expires,p_rows)
 ON CONFLICT(provider,provider_league_id,fixture_date) DO UPDATE SET observed_at=excluded.observed_at,expires_at=excluded.expires_at,fixtures=excluded.fixtures
 WHERE public.hoopdata_international_schedule_stage.observed_at<excluded.observed_at;
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected=1;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.hoopdata_stage_international_day(text,text,date,timestamptz,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hoopdata_stage_international_day(text,text,date,timestamptz,timestamptz,jsonb) TO service_role;
COMMIT;

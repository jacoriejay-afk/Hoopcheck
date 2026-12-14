-- CATALOG-DERIVED TARGETED FIXTURE ONLY, NOT A FULL PRODUCTION RESTORE.
-- Captured from the production catalog (ledger 223) for the five enrollment
-- relations. No real club, fixture, profile, or issuer data is present.
-- Directory source FK target is a stub; unrelated triggers, policies, extensions
-- and non-identity indexes are intentionally not restored. Not authorization
-- or a substitute for the final full-schema rehearsal.
DO $$ BEGIN
 IF current_database() <> 'hoopcheck_arena_pilot_rehearsal' THEN
  RAISE EXCEPTION 'Disposable rehearsal database required';
 END IF;
END $$;
CREATE TABLE public.directory_sources(id uuid PRIMARY KEY);
CREATE TABLE public.leagues(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, country text,
 level text, created_at timestamptz NOT NULL DEFAULT now(), external_id text,
 website text, logo_url text, season text, source text, last_synced_at timestamptz,
 active boolean NOT NULL DEFAULT true, source_id uuid REFERENCES public.directory_sources(id) ON DELETE SET NULL,
 basketball_type text NOT NULL DEFAULT 'mens' CHECK(basketball_type IN ('mens','womens'))
);
CREATE TABLE public.teams(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, country text,
 league_name text, city text, created_at timestamptz NOT NULL DEFAULT now(),
 external_id text, website text, logo_url text, league_id uuid REFERENCES public.leagues(id) ON DELETE SET NULL,
 source text, last_synced_at timestamptz, active boolean NOT NULL DEFAULT true,
 source_id uuid REFERENCES public.directory_sources(id) ON DELETE SET NULL,
 basketball_type text NOT NULL DEFAULT 'mens' CHECK(basketball_type IN ('mens','womens')),
 logo_bg text NOT NULL DEFAULT 'transparent' CHECK(logo_bg IN ('transparent','light','dark'))
);
CREATE UNIQUE INDEX leagues_source_external_id_key ON public.leagues(source,external_id) WHERE source IS NOT NULL AND external_id IS NOT NULL;
CREATE UNIQUE INDEX teams_source_external_id_key ON public.teams(source,external_id) WHERE source IS NOT NULL AND external_id IS NOT NULL;
CREATE TABLE public.fan_live_games(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 opponent_name text NOT NULL, status text NOT NULL DEFAULT 'live' CHECK(status IN ('scheduled','live','final','cancelled','canceled','postponed','abandoned')),
 home_score integer, away_score integer, started_at timestamptz, ends_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), opponent_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
 provider_source text, provider_game_id text, scheduled_at timestamptz,
 league_id uuid REFERENCES public.leagues(id) ON DELETE SET NULL, league_name text,
 country text, period_label text, provider_league_id bigint CHECK(provider_league_id IS NULL OR provider_league_id>0),
 score_updated_at timestamptz
);
CREATE UNIQUE INDEX fan_live_games_provider_identity_idx ON public.fan_live_games(provider_source,provider_game_id);
CREATE TABLE public.native2_arena_game_venues(
 game_id uuid PRIMARY KEY REFERENCES public.fan_live_games(id) ON DELETE CASCADE,
 venue_id uuid NOT NULL, venue_name text NOT NULL CHECK(char_length(btrim(venue_name)) BETWEEN 1 AND 160),
 source_reference text NOT NULL CHECK(char_length(btrim(source_reference)) BETWEEN 1 AND 300),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(), enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE public.native2_arena_attestation_issuers(id uuid PRIMARY KEY,venue_id uuid NOT NULL,enabled boolean NOT NULL DEFAULT false);
ALTER TABLE public.native2_arena_game_venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_game_venues FORCE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_attestation_issuers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_attestation_issuers FORCE ROW LEVEL SECURITY;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
REVOKE ALL ON public.native2_arena_game_venues, public.native2_arena_attestation_issuers FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.native2_arena_game_venues,public.native2_arena_attestation_issuers TO service_role;
INSERT INTO public.leagues(id,name,country,basketball_type) VALUES ('66666666-6666-4666-8666-666666666666','Local fixture league','Local','mens');
INSERT INTO public.teams(id,name,league_id,basketball_type) VALUES
 ('44444444-4444-4444-8444-444444444444','Local fixture home','66666666-6666-4666-8666-666666666666','mens'),
 ('55555555-5555-4555-8555-555555555555','Local fixture away','66666666-6666-4666-8666-666666666666','mens');
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.native2_arena_attestation_issuers','INSERT')
 OR has_table_privilege('service_role','public.native2_arena_attestation_issuers','INSERT')
 OR has_table_privilege('anon','public.native2_arena_game_venues','INSERT')
 OR has_table_privilege('authenticated','public.native2_arena_game_venues','INSERT')
 OR has_table_privilege('service_role','public.native2_arena_game_venues','INSERT')
 THEN RAISE EXCEPTION 'Arena enrollment ACL mismatch'; END IF;
END $$;

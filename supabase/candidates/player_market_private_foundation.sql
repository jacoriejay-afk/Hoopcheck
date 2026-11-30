-- REVIEW CANDIDATE ONLY. Not a migration. Run in a disposable restored database
-- inside an explicit transaction; do not enable an API or expose this schema.
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '25s';
DO $guard$
BEGIN
 IF to_regclass('public.profiles') IS NULL OR to_regclass('public.teams') IS NULL
 OR to_regnamespace('hoopcheck_player_market') IS NOT NULL
 OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.profiles') AND attname='id' AND atttypid='uuid'::regtype AND NOT attisdropped)
 OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.teams') AND attname='id' AND atttypid='uuid'::regtype AND NOT attisdropped)
 THEN RAISE EXCEPTION 'Player Market baseline or namespace mismatch'; END IF;
END $guard$;
CREATE SCHEMA hoopcheck_player_market;
REVOKE ALL ON SCHEMA hoopcheck_player_market FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE hoopcheck_player_market.availability (
 player_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 consented_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 available_from date NOT NULL DEFAULT current_date,
 preferred_regions text[] NOT NULL DEFAULT '{}',
 CONSTRAINT consent_window CHECK (expires_at > consented_at AND expires_at <= consented_at + interval '90 days'),
 CONSTRAINT region_limit CHECK (cardinality(preferred_regions)<=12 AND array_position(preferred_regions,NULL) IS NULL)
);
CREATE TABLE hoopcheck_player_market.recruiter_authorizations (
 recruiter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 approved_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(recruiter_id,team_id),
 CHECK (expires_at>approved_at)
);
CREATE TABLE hoopcheck_player_market.opportunities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 recruiter_id uuid NOT NULL,
 team_id uuid NOT NULL,
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
 position text NOT NULL CHECK (char_length(btrim(position)) BETWEEN 1 AND 40),
 description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 4000),
 created_at timestamptz NOT NULL DEFAULT now(),
 deadline timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','filled','closed')),
 vacancy_verified_at timestamptz,
 moderation_approved_at timestamptz,
 upfront_fee_required boolean NOT NULL DEFAULT false CHECK (NOT upfront_fee_required),
 FOREIGN KEY(recruiter_id,team_id) REFERENCES hoopcheck_player_market.recruiter_authorizations(recruiter_id,team_id) ON DELETE CASCADE,
 CHECK(deadline>created_at),
 CHECK(status<>'active' OR (vacancy_verified_at IS NOT NULL AND moderation_approved_at IS NOT NULL))
);
CREATE INDEX market_active_deadline_idx ON hoopcheck_player_market.opportunities(deadline,id) WHERE status='active';
CREATE TABLE hoopcheck_player_market.applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 opportunity_id uuid NOT NULL REFERENCES hoopcheck_player_market.opportunities(id) ON DELETE CASCADE,
 player_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 submitted_at timestamptz NOT NULL DEFAULT now(),
 share_consented_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','viewed','shortlisted','withdrawn','closed')),
 UNIQUE(opportunity_id,player_id),
 CHECK(share_consented_at<=submitted_at)
);
CREATE INDEX market_player_application_idx ON hoopcheck_player_market.applications(player_id,submitted_at DESC);
CREATE TABLE hoopcheck_player_market.saved_opportunities (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 opportunity_id uuid NOT NULL REFERENCES hoopcheck_player_market.opportunities(id) ON DELETE CASCADE,
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,opportunity_id)
);
CREATE TABLE hoopcheck_player_market.saved_players (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 player_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,player_id),
 CHECK(user_id<>player_id)
);
-- Deliberately no policies and no grants until live authorization predicates,
-- deletion/export semantics and bilateral blocks are validated on actual baseline.
DO $secure$
DECLARE n text;
BEGIN
 FOREACH n IN ARRAY ARRAY['availability','recruiter_authorizations','opportunities','applications','saved_opportunities','saved_players'] LOOP
 EXECUTE format('ALTER TABLE hoopcheck_player_market.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('ALTER TABLE hoopcheck_player_market.%I FORCE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON TABLE hoopcheck_player_market.%I FROM PUBLIC, anon, authenticated, service_role',n);
 END LOOP;
END $secure$;

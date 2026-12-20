-- Nullable additions only: no inferred seasons or websites, no policy changes.
BEGIN;
SET LOCAL lock_timeout = '4s';
ALTER TABLE public.womens_teams ADD COLUMN IF NOT EXISTS website text;
ALTER TABLE public.womens_leagues ADD COLUMN IF NOT EXISTS website text, ADD COLUMN IF NOT EXISTS season text;
COMMENT ON COLUMN public.womens_teams.website IS 'Official team website, recorded only when verified.';
COMMENT ON COLUMN public.womens_leagues.website IS 'Official league website, recorded only when verified.';
COMMENT ON COLUMN public.womens_leagues.season IS 'Official season label; NULL means no verified season recorded.';
COMMIT;

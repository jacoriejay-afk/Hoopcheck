-- Additive change; preserve existing grants, policies, and league IDs.
BEGIN;
SET LOCAL lock_timeout = '4s';
ALTER TABLE public.womens_leagues ADD COLUMN IF NOT EXISTS logo_url text;
COMMENT ON COLUMN public.womens_leagues.logo_url IS 'Reviewed league crest URL; prefer HoopCheck-controlled storage.';
COMMIT;

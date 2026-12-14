-- REVIEW ONLY: apply only against verified existing quota schema after isolated rehearsal.
-- No enabled pools; no live provider traffic. Preserve all existing rows and constraints.
BEGIN;
ALTER TABLE public.hoopdata_quota_pools DROP CONSTRAINT hoopdata_quota_pools_pool_check;
ALTER TABLE public.hoopdata_quota_pools ADD CONSTRAINT hoopdata_quota_pools_pool_check
  CHECK (pool IN ('api-sports-basketball','balldontlie','highlightly','sportapi','sportdb'));
INSERT INTO public.hoopdata_quota_pools(pool,enabled,max_per_minute,max_per_day)
VALUES ('highlightly',false,1,10),('sportapi',false,1,10),('sportdb',false,1,10)
ON CONFLICT (pool) DO NOTHING;
COMMIT;

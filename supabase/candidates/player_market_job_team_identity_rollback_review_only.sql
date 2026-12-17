BEGIN;
-- Apply atomically after confirming the expected function owner.
SET LOCAL ROLE hoopcheck_market_executor;
DROP FUNCTION IF EXISTS public.player_market_job_team_ids(uuid[]);
RESET ROLE;
COMMIT;

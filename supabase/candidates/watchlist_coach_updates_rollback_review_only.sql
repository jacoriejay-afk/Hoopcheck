-- Stops new notices without deleting any existing owner-visible alert.
BEGIN;
DROP TRIGGER IF EXISTS coaches_watchlist_update_notifications ON public.coaches;
DROP FUNCTION IF EXISTS public.create_coach_watchlist_update_notifications();
COMMIT;

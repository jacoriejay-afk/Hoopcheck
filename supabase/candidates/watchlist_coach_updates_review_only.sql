-- Review only. Adds in-app notices; no device or provider delivery.
-- Scope matches the existing team/league update helper's opt-in contract.
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.create_entity_update_notifications()') IS NULL
    OR to_regclass('public.coaches') IS NULL
    OR to_regclass('public.user_watchlists') IS NULL
    OR to_regclass('public.user_preferences') IS NULL
    OR to_regclass('public.notifications') IS NULL
  THEN
    RAISE EXCEPTION 'Existing Watchlist directory notification foundation required';
  END IF;
END;
$$;

-- The existing trigger maps only teams/leagues. A separate coach-only
-- trigger avoids changing existing targets or firing on unrelated feed sync.
CREATE FUNCTION public.create_coach_watchlist_update_notifications()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'coaches' OR TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Invalid Watchlist notification source';
  END IF;
  IF OLD.active IS NOT TRUE OR NEW.active IS NOT TRUE
    OR NEW.id IS DISTINCT FROM OLD.id
    OR (NEW.name, NEW.current_team_id) IS NOT DISTINCT FROM (OLD.name, OLD.current_team_id)
  THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body)
  SELECT DISTINCT w.user_id,'coach',NEW.id,'update','Coach profile updated',
    'An active coach you follow has an updated directory profile.'
  FROM public.user_watchlists w
  JOIN public.user_preferences p ON p.user_id = w.user_id
  WHERE w.target_type = 'coach'
    AND w.target_id = NEW.id
    AND w.follow IS TRUE
    AND w.alert_updates IS TRUE
    AND p.notifications_enabled IS TRUE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.create_coach_watchlist_update_notifications() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER coaches_watchlist_update_notifications
AFTER UPDATE OF name, current_team_id ON public.coaches FOR EACH ROW
EXECUTE FUNCTION public.create_coach_watchlist_update_notifications();

COMMIT;

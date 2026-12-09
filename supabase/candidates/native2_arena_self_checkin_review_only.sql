-- REVIEW ONLY. Independent self-reported attendance; never run as a production migration.
-- Requires full current-schema, account deletion/export and rollback acceptance.
BEGIN;
CREATE TABLE public.native2_arena_self_checkins (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 game_id uuid NOT NULL REFERENCES public.fan_live_games(id) ON DELETE CASCADE,
 recorded_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
 PRIMARY KEY(user_id,game_id)
);
CREATE INDEX native2_arena_self_history_idx ON public.native2_arena_self_checkins(user_id,recorded_at DESC,game_id);
ALTER TABLE public.native2_arena_self_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_self_checkins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.native2_arena_self_checkins FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.native2_arena_self_checkins TO service_role;

CREATE FUNCTION public.request_native2_arena_self_checkin(p_owner uuid,p_game uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_now timestamptz;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_owner IS NULL OR p_game IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17002));
 v_now := pg_catalog.clock_timestamp();
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.moderation_status='normal' AND p.account_type IN ('player','fan'))
 OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_owner AND d.status IN ('pending','processing','failed','completed'))
 OR NOT EXISTS(SELECT 1 FROM public.membership_entitlements m WHERE m.user_id=p_owner AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing') AND (m.current_period_end IS NULL OR m.current_period_end>v_now)) THEN RETURN NULL; END IF;
 -- Idempotent for an existing report, even after the submission window closes.
 IF EXISTS(SELECT 1 FROM public.native2_arena_self_checkins WHERE user_id=p_owner AND game_id=p_game) THEN RETURN 'self_reported'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.fan_live_games g WHERE g.id=p_game AND g.status IN ('scheduled','live')
 AND COALESCE(g.scheduled_at,g.started_at) BETWEEN v_now-interval '4 hours' AND v_now+interval '1 hour'
 AND (g.ends_at IS NULL OR g.ends_at>=v_now)) THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM public.native2_arena_self_checkins WHERE user_id=p_owner AND recorded_at>=v_now-interval '24 hours')>=12 THEN RETURN 'rate_limited'; END IF;
 INSERT INTO public.native2_arena_self_checkins(user_id,game_id,recorded_at) VALUES(p_owner,p_game,v_now)
 ON CONFLICT(user_id,game_id) DO NOTHING;
 RETURN 'self_reported';
END $f$;
REVOKE ALL ON FUNCTION public.request_native2_arena_self_checkin(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.request_native2_arena_self_checkin(uuid,uuid) TO service_role;
COMMIT;
-- No status column, venue mapping, coordinates, QR token, badge, reward, or verified attendance mutation.
-- Proposed rollback for empty disposable rehearsal only: drop function then table; do not destroy live user history.

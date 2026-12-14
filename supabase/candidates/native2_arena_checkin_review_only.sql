-- REVIEW ONLY: after canonical forward-only foundations and membership/session
-- reconciliation. No production execution or feature activation.
-- Trusted game-specific venue mappings must be independently populated and
-- verified by an authorized operator. Never infer the arena from team name.
CREATE TABLE public.native2_arena_game_venues (
 game_id uuid PRIMARY KEY REFERENCES public.fan_live_games(id) ON DELETE CASCADE,
 venue_id uuid NOT NULL,
 venue_name text NOT NULL CHECK (char_length(btrim(venue_name)) BETWEEN 1 AND 160),
 source_reference text NOT NULL CHECK (char_length(btrim(source_reference)) BETWEEN 1 AND 300),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 enabled boolean NOT NULL DEFAULT false
);
ALTER TABLE public.native2_arena_game_venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_game_venues FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.native2_arena_game_venues FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.native2_arena_game_venues TO service_role;
ALTER TABLE public.native2_arena_checkins ADD COLUMN venue_id uuid;
ALTER TABLE public.native2_arena_checkins ADD COLUMN consent_recorded_at timestamptz;
-- Legacy rows remain unchanged. Never convert legacy records to verified.
REVOKE INSERT,UPDATE,DELETE ON public.native2_arena_checkins FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.native2_arena_checkins TO service_role;

CREATE FUNCTION public.request_native2_arena_checkin(p_owner uuid,p_game uuid,p_venue uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_status text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_owner IS NULL OR p_game IS NULL OR p_venue IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.moderation_status='normal' AND p.account_type IN ('player','fan'))
 OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_owner AND d.status IN ('pending','processing','failed','completed'))
 OR NOT EXISTS(SELECT 1 FROM public.membership_entitlements m WHERE m.user_id=p_owner AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing') AND (m.current_period_end IS NULL OR m.current_period_end>pg_catalog.clock_timestamp())) THEN RETURN NULL; END IF;
 -- Trusted venue mapping and game window, not client time or coordinates.
 IF NOT EXISTS(SELECT 1 FROM public.native2_arena_game_venues v JOIN public.fan_live_games g ON g.id=v.game_id
  WHERE v.game_id=p_game AND v.venue_id=p_venue AND v.enabled AND g.status IN ('scheduled','live')
  AND COALESCE(g.scheduled_at,g.started_at) BETWEEN pg_catalog.clock_timestamp()-interval '4 hours' AND pg_catalog.clock_timestamp()+interval '1 hour'
  AND (g.ends_at IS NULL OR g.ends_at>=pg_catalog.clock_timestamp())) THEN RETURN NULL; END IF;
 INSERT INTO public.native2_arena_checkins(user_id,game_id,venue_id,consent_recorded_at,status)
 VALUES(p_owner,p_game,p_venue,pg_catalog.clock_timestamp(),'pending')
 ON CONFLICT(user_id,game_id) DO NOTHING;
 SELECT status INTO v_status FROM public.native2_arena_checkins WHERE user_id=p_owner AND game_id=p_game AND venue_id=p_venue;
 RETURN v_status;
END $f$;
REVOKE ALL ON FUNCTION public.request_native2_arena_checkin(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.request_native2_arena_checkin(uuid,uuid,uuid) TO service_role;
-- Pending only. No GPS capture, automatic verification, rewards, chat unlock,
-- membership changes, or user-facing venue mapping write permission.
-- Actual schema/RLS, eligibility races, venue provenance, retention/export,
-- and device acceptance remain required.

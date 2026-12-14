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
GRANT SELECT,INSERT,DELETE ON public.native2_arena_self_checkins TO service_role;

-- Separate minimal rolling abuse counter so deleting attendance cannot reset quotas.
CREATE TABLE public.native2_arena_self_quota (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 submissions timestamptz[] NOT NULL CHECK(cardinality(submissions)<=12)
);
ALTER TABLE public.native2_arena_self_quota ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_self_quota FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.native2_arena_self_quota FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.native2_arena_self_quota TO service_role;

CREATE FUNCTION public.request_native2_arena_self_checkin(p_owner uuid,p_game uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_now timestamptz; v_events timestamptz[];
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_owner IS NULL OR p_game IS NULL THEN RETURN NULL; END IF;
 -- Share the account-deletion request/freeze lock; recheck deletion state after acquiring it.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 v_now := pg_catalog.clock_timestamp();
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.moderation_status='normal' AND p.account_type IN ('player','fan'))
 OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_owner AND d.status IN ('pending','processing','failed','completed'))
 OR NOT EXISTS(SELECT 1 FROM public.membership_entitlements m WHERE m.user_id=p_owner AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing') AND (m.current_period_end IS NULL OR m.current_period_end>v_now)) THEN RETURN NULL; END IF;
 -- Idempotent for an existing report, even after the submission window closes.
 IF EXISTS(SELECT 1 FROM public.native2_arena_self_checkins WHERE user_id=p_owner AND game_id=p_game) THEN RETURN 'self_reported'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.fan_live_games g WHERE g.id=p_game AND g.status IN ('scheduled','live')
 AND COALESCE(g.scheduled_at,g.started_at) BETWEEN v_now-interval '4 hours' AND v_now+interval '1 hour'
 AND (g.ends_at IS NULL OR g.ends_at>=v_now)) THEN RETURN NULL; END IF;
 SELECT COALESCE(array_agg(e ORDER BY e),ARRAY[]::timestamptz[]) INTO v_events
 FROM public.native2_arena_self_quota q CROSS JOIN LATERAL unnest(q.submissions) AS e
 WHERE q.user_id=p_owner AND e>=v_now-interval '24 hours';
 IF cardinality(v_events)>=12 THEN RETURN 'rate_limited'; END IF;
 INSERT INTO public.native2_arena_self_checkins(user_id,game_id,recorded_at) VALUES(p_owner,p_game,v_now)
 ON CONFLICT(user_id,game_id) DO NOTHING;
 IF NOT FOUND THEN RETURN 'self_reported'; END IF;
 INSERT INTO public.native2_arena_self_quota(user_id,submissions) VALUES(p_owner,array_append(v_events,v_now))
 ON CONFLICT(user_id) DO UPDATE SET submissions=EXCLUDED.submissions;
 RETURN 'self_reported';
END $f$;
REVOKE ALL ON FUNCTION public.request_native2_arena_self_checkin(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.request_native2_arena_self_checkin(uuid,uuid) TO service_role;
-- A separately gated owner-only privacy endpoint invokes this service RPC.
-- No membership requirement for managing already collected personal records.
CREATE FUNCTION public.manage_native2_arena_self_privacy(p_owner uuid,p_action text,p_game uuid DEFAULT NULL,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $privacy$
DECLARE v_deleted bigint; v_rows jsonb; v_more boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_owner IS NULL OR p_action IS NULL OR p_action NOT IN ('export','delete_one','delete_all')
 OR (p_action='delete_one') IS DISTINCT FROM (p_game IS NOT NULL)
 OR (p_action<>'export' AND p_after IS NOT NULL) THEN RETURN NULL; END IF;
 -- Share the account-deletion request/freeze lock; recheck deletion state after acquiring it.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.moderation_status='normal')
 OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_owner AND d.status IN ('pending','processing','failed','completed')) THEN RETURN NULL; END IF;
 IF p_action='export' THEN
  WITH page AS (SELECT game_id,recorded_at FROM public.native2_arena_self_checkins WHERE user_id=p_owner AND (p_after IS NULL OR game_id>p_after) ORDER BY game_id LIMIT 101),
  visible AS (SELECT * FROM page ORDER BY game_id LIMIT 100)
  SELECT COALESCE(jsonb_agg(jsonb_build_object('gameId',game_id,'recordedAt',recorded_at,'status','self_reported') ORDER BY game_id),'[]'::jsonb),
  (SELECT count(*)>100 FROM page) INTO v_rows,v_more FROM visible;
  RETURN jsonb_build_object('mode','self_reported','records',v_rows,'hasMore',v_more);
 END IF;
 DELETE FROM public.native2_arena_self_checkins WHERE user_id=p_owner AND (p_action='delete_all' OR game_id=p_game);
 GET DIAGNOSTICS v_deleted=ROW_COUNT;
 RETURN jsonb_build_object('mode','self_reported','deleted',v_deleted);
END $privacy$;
REVOKE ALL ON FUNCTION public.manage_native2_arena_self_privacy(uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_native2_arena_self_privacy(uuid,text,uuid,uuid) TO service_role;

-- Operator-only cleanup; schedule only after retention approval.
CREATE FUNCTION public.purge_native2_arena_self_quota()
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $purge$
DECLARE n bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 DELETE FROM public.native2_arena_self_quota q WHERE NOT EXISTS(SELECT 1 FROM unnest(q.submissions) e WHERE e>=pg_catalog.clock_timestamp()-interval '24 hours');
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $purge$;
REVOKE ALL ON FUNCTION public.purge_native2_arena_self_quota() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.purge_native2_arena_self_quota() TO service_role;
COMMIT;
-- No status column, venue mapping, coordinates, QR token, badge, reward, or verified attendance mutation.
-- Proposed rollback for empty disposable rehearsal only: drop all three functions then both tables; do not destroy live user history.

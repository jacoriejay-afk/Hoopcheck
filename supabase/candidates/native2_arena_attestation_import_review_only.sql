-- REVIEW ONLY. Actual-schema disposable restore, no hosted execution.
-- This operator-only function consumes evidence verified independently by the
-- offline signed-envelope verifier. It never approves attendance.
DO $guard$ BEGIN
 IF to_regclass('public.native2_arena_attestations') IS NULL
 OR to_regclass('public.native2_arena_attestation_issuers') IS NULL
 OR to_regclass('public.native2_arena_game_venues') IS NULL
 OR to_regclass('public.native2_arena_checkins') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regprocedure('public.import_native2_arena_attestation(uuid,uuid,uuid,uuid,uuid,text,timestamptz)') IS NOT NULL
 OR has_table_privilege('service_role','public.native2_arena_attestations','INSERT')
 OR has_table_privilege('authenticated','public.native2_arena_attestations','INSERT')
 THEN RAISE EXCEPTION 'Arena evidence baseline drift';END IF;
END $guard$;
CREATE FUNCTION public.import_native2_arena_attestation(
 p_id uuid,p_issuer uuid,p_owner uuid,p_game uuid,p_venue uuid,p_digest text,p_observed timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE r public.native2_arena_checkins%ROWTYPE;
BEGIN
 IF p_id IS NULL OR p_issuer IS NULL OR p_owner IS NULL OR p_game IS NULL OR p_venue IS NULL
 OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$'
 OR p_observed IS NULL OR NOT pg_catalog.isfinite(p_observed) OR p_observed>clock_timestamp()
 THEN RETURN false;END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.moderation_status='normal' AND p.account_type IN ('player','fan'))
 OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_owner AND d.status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
 THEN RETURN false;END IF;
 SELECT * INTO r FROM public.native2_arena_checkins
 WHERE user_id=p_owner AND game_id=p_game AND venue_id=p_venue AND status='pending' AND consent_recorded_at IS NOT NULL FOR UPDATE;
 IF NOT FOUND OR p_observed NOT BETWEEN r.checked_in_at-interval '1 hour' AND r.checked_in_at+interval '4 hours'
 THEN RETURN false;END IF;
 -- Lock the issuer and mapping for the transaction; neither a revoked issuer
 -- nor a disabled/remapped venue can authorize a fresh import.
 PERFORM 1 FROM public.native2_arena_attestation_issuers i
 JOIN public.native2_arena_game_venues v ON v.venue_id=i.venue_id
 JOIN public.fan_live_games g ON g.id=v.game_id
 WHERE i.id=p_issuer AND i.venue_id=p_venue AND i.enabled
 AND v.game_id=p_game AND v.enabled
 AND p_observed BETWEEN coalesce(g.scheduled_at,g.started_at)-interval '1 hour' AND coalesce(g.scheduled_at,g.started_at)+interval '4 hours'
 AND (g.ends_at IS NULL OR p_observed<=g.ends_at)
 FOR SHARE OF i,v,g;
 IF NOT FOUND THEN RETURN false;END IF;
 -- One pending check-in may receive at most one imported evidence record.
 -- Unique event ID and issuer/digest constraints also prevent replay.
 IF EXISTS(SELECT 1 FROM public.native2_arena_attestations WHERE user_id=p_owner AND game_id=p_game AND venue_id=p_venue)
 THEN RETURN false;END IF;
 INSERT INTO public.native2_arena_attestations(id,issuer_id,user_id,game_id,venue_id,event_digest,observed_at)
 VALUES(p_id,p_issuer,p_owner,p_game,p_venue,p_digest,p_observed) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION public.import_native2_arena_attestation(uuid,uuid,uuid,uuid,uuid,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
-- No grants. Approved operator role and key provenance must be independently
-- reviewed before actual-schema rehearsal; no automatic approval, reward,
-- user/client/service API access or hosted activation.

-- REVIEW ONLY. After Arena submission candidate. Never execute on hosted DB
-- before actual-schema, evidence provenance, retention and owner approval.
-- Only a separately reviewed operator import can populate these tables.
-- A client, reviewer or service API may not create trusted evidence.
CREATE TABLE public.native2_arena_attestation_issuers (
 id uuid PRIMARY KEY,
 venue_id uuid NOT NULL,
 enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE public.native2_arena_attestations (
 id uuid PRIMARY KEY,
 issuer_id uuid NOT NULL REFERENCES public.native2_arena_attestation_issuers(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 game_id uuid NOT NULL REFERENCES public.fan_live_games(id) ON DELETE CASCADE,
 venue_id uuid NOT NULL,
 event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$'),
 observed_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(issuer_id,event_digest),
 CHECK(observed_at<=recorded_at)
);
CREATE TABLE public.native2_arena_attendance_decisions (
 checkin_id uuid PRIMARY KEY REFERENCES public.native2_arena_checkins(id) ON DELETE CASCADE,
 attestation_id uuid UNIQUE REFERENCES public.native2_arena_attestations(id) ON DELETE CASCADE,
 reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 decision text NOT NULL CHECK(decision IN ('verified','rejected')),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((decision='verified')=(attestation_id IS NOT NULL))
);
ALTER TABLE public.native2_arena_attestation_issuers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_attestation_issuers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_attestations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_attendance_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_arena_attendance_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.native2_arena_attestation_issuers,public.native2_arena_attestations,public.native2_arena_attendance_decisions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.native2_arena_attestation_issuers,public.native2_arena_attestations,public.native2_arena_attendance_decisions TO service_role;
GRANT INSERT ON public.native2_arena_attendance_decisions TO service_role;
GRANT UPDATE(status) ON public.native2_arena_checkins TO service_role;

CREATE FUNCTION public.review_native2_arena_attendance(p_reviewer uuid,p_checkin uuid,p_decision text,p_attestation uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_owner uuid; r public.native2_arena_checkins%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_reviewer IS NULL OR p_checkin IS NULL OR p_decision IS NULL OR p_decision NOT IN ('verified','rejected')
 OR (p_decision='verified') IS DISTINCT FROM (p_attestation IS NOT NULL) THEN RETURN NULL; END IF;
 SELECT user_id INTO v_owner FROM public.native2_arena_checkins WHERE id=p_checkin;
 IF NOT FOUND OR v_owner=p_reviewer THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text,17001));
 IF NOT EXISTS(SELECT 1 FROM public.admin_roles a JOIN public.profiles p ON p.id=a.user_id
 WHERE a.user_id=p_reviewer AND pg_catalog.lower(pg_catalog.btrim(a.role))='admin' AND p.moderation_status='normal')
 OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id IN (v_owner,p_reviewer) AND d.status IN ('pending','processing','failed','completed')) THEN RETURN NULL; END IF;
 SELECT * INTO r FROM public.native2_arena_checkins WHERE id=p_checkin AND user_id=v_owner AND status='pending' FOR UPDATE;
 IF NOT FOUND OR r.venue_id IS NULL OR r.consent_recorded_at IS NULL THEN RETURN NULL; END IF;
 IF p_decision='verified' THEN
  IF NOT EXISTS(SELECT 1 FROM public.native2_arena_attestations a
   JOIN public.native2_arena_attestation_issuers i ON i.id=a.issuer_id AND i.venue_id=a.venue_id AND i.enabled
   JOIN public.native2_arena_game_venues v ON v.game_id=a.game_id AND v.venue_id=a.venue_id AND v.enabled
   JOIN public.fan_live_games g ON g.id=a.game_id
   WHERE a.id=p_attestation AND a.user_id=r.user_id AND a.game_id=r.game_id AND a.venue_id=r.venue_id
   AND a.observed_at BETWEEN COALESCE(g.scheduled_at,g.started_at)-interval '1 hour' AND COALESCE(g.scheduled_at,g.started_at)+interval '4 hours'
   AND (g.ends_at IS NULL OR a.observed_at<=g.ends_at)
   AND a.observed_at BETWEEN r.checked_in_at-interval '1 hour' AND r.checked_in_at+interval '4 hours'
   AND a.observed_at<=pg_catalog.clock_timestamp()
   AND NOT EXISTS(SELECT 1 FROM public.native2_arena_attendance_decisions x WHERE x.attestation_id=a.id)) THEN RETURN NULL; END IF;
 END IF;
 INSERT INTO public.native2_arena_attendance_decisions(checkin_id,attestation_id,reviewer_id,decision)
 VALUES(r.id,p_attestation,p_reviewer,p_decision) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.native2_arena_checkins SET status=p_decision WHERE id=r.id AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Attendance state changed'; END IF;
 RETURN p_decision;
END $f$;
REVOKE ALL ON FUNCTION public.review_native2_arena_attendance(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_native2_arena_attendance(uuid,uuid,text,uuid) TO service_role;
-- No user-facing evidence creation, rewards, location inference, chat
-- entitlement or public attendance disclosure. Independently authenticate the
-- external evidence source and preserve replay prevention on import.

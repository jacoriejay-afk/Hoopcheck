-- REVIEW ONLY. Never remove detached replay reservations during rollback.
-- Stop evidence imports before actual-schema rehearsal. No CASCADE.
BEGIN;
LOCK TABLE public.native2_arena_attestations IN ACCESS EXCLUSIVE MODE;
LOCK TABLE hoopcheck_arena_replay.reservations IN ACCESS EXCLUSIVE MODE;
DO $guard$ BEGIN
 IF EXISTS(
 SELECT 1 FROM hoopcheck_arena_replay.reservations r
 WHERE NOT EXISTS(SELECT 1 FROM public.native2_arena_attestations a
 WHERE r.event_key=pg_catalog.sha256(pg_catalog.convert_to('arena-event-v1:'||a.id::text,'UTF8'))
 AND r.issuer_digest_key=pg_catalog.sha256(pg_catalog.convert_to('arena-issuer-digest-v1:'||a.issuer_id::text||':'||a.event_digest,'UTF8'))))
 OR EXISTS(
 SELECT 1 FROM public.native2_arena_attestations a
 WHERE NOT EXISTS(SELECT 1 FROM hoopcheck_arena_replay.reservations r
 WHERE r.event_key=pg_catalog.sha256(pg_catalog.convert_to('arena-event-v1:'||a.id::text,'UTF8'))
 AND r.issuer_digest_key=pg_catalog.sha256(pg_catalog.convert_to('arena-issuer-digest-v1:'||a.issuer_id::text||':'||a.event_digest,'UTF8'))))
 THEN RAISE EXCEPTION 'Replay reservations detached or inconsistent; rollback prohibited'; END IF;
END $guard$;
DROP TRIGGER arena_evidence_replay_reserve ON public.native2_arena_attestations;
DROP TRIGGER arena_evidence_replay_key_immutable ON public.native2_arena_attestations;
DROP FUNCTION hoopcheck_arena_replay.reserve_attestation();
DROP FUNCTION hoopcheck_arena_replay.reject_key_change();
DROP TABLE hoopcheck_arena_replay.reservations;
DROP SCHEMA hoopcheck_arena_replay;
COMMIT;
-- Once evidence is erased, roll forward instead; removing replay protection
-- is not an authorized privacy or rollback operation.

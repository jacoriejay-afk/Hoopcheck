-- REVIEW ONLY. Install before allowing approved erasure of any venue evidence.
-- Pseudonymous replay reservations survive evidence/account removal. No user,
-- game, venue, issuer or raw event ID is stored. Not an anonymization claim.
-- Retention duration and expiry remain held pending a bounded evidence-validity
-- contract and legal/security approval. This file enables no venue workflow.
BEGIN;
LOCK TABLE public.native2_arena_attestations IN ACCESS EXCLUSIVE MODE;
CREATE SCHEMA hoopcheck_arena_replay;
REVOKE ALL ON SCHEMA hoopcheck_arena_replay FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_arena_replay.reservations(
 event_key bytea PRIMARY KEY CHECK(octet_length(event_key)=32),
 issuer_digest_key bytea NOT NULL UNIQUE CHECK(octet_length(issuer_digest_key)=32),
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hoopcheck_arena_replay.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_arena_replay.reservations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_arena_replay.reservations FROM PUBLIC,anon,authenticated,service_role;
-- Domain-separated fingerprints of existing uniqueness keys. No secret or
-- owner data is accepted from callers; this trigger is bound to actual inserts.
INSERT INTO hoopcheck_arena_replay.reservations(event_key,issuer_digest_key)
 SELECT pg_catalog.sha256(pg_catalog.convert_to('arena-event-v1:'||id::text,'UTF8')),
        pg_catalog.sha256(pg_catalog.convert_to('arena-issuer-digest-v1:'||issuer_id::text||':'||event_digest,'UTF8'))
 FROM public.native2_arena_attestations;
CREATE FUNCTION hoopcheck_arena_replay.reserve_attestation() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $reserve$
BEGIN
 IF TG_RELID IS DISTINCT FROM 'public.native2_arena_attestations'::regclass
 OR TG_OP IS DISTINCT FROM 'INSERT' OR TG_WHEN IS DISTINCT FROM 'AFTER'
 THEN RAISE EXCEPTION 'Unexpected evidence trigger boundary' USING ERRCODE='42501'; END IF;
 -- AFTER INSERT avoids reserving unused identifiers on ON CONFLICT DO NOTHING.
 -- A uniqueness collision aborts the evidence insertion atomically.
 INSERT INTO hoopcheck_arena_replay.reservations(event_key,issuer_digest_key)
 VALUES(pg_catalog.sha256(pg_catalog.convert_to('arena-event-v1:'||NEW.id::text,'UTF8')),
        pg_catalog.sha256(pg_catalog.convert_to('arena-issuer-digest-v1:'||NEW.issuer_id::text||':'||NEW.event_digest,'UTF8')));
 RETURN NEW;
END $reserve$;
REVOKE ALL ON FUNCTION hoopcheck_arena_replay.reserve_attestation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER arena_evidence_replay_reserve AFTER INSERT ON public.native2_arena_attestations
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_arena_replay.reserve_attestation();
CREATE FUNCTION hoopcheck_arena_replay.reject_key_change() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $guard$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.issuer_id IS DISTINCT FROM OLD.issuer_id
 OR NEW.event_digest IS DISTINCT FROM OLD.event_digest
 THEN RAISE EXCEPTION 'Evidence replay keys are immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_arena_replay.reject_key_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER arena_evidence_replay_key_immutable BEFORE UPDATE ON public.native2_arena_attestations
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_arena_replay.reject_key_change();
COMMIT;
-- No DELETE/UPDATE grants, no expiry schedule, no operator role expansion.
-- Direct database import sees a uniqueness error for a detached replay; the
-- existing offline importer rejects the failed transaction.

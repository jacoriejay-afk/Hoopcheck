-- REVIEW ONLY: disposable production-equivalent restore. No hosted apply.
-- Durable, operator-only Mux TEST ingestion. Never grant an upload to a client,
-- publish media, or reset the attempt budget automatically. Default OFF.
DO $guard$ BEGIN
 IF to_regnamespace('hoopcheck_reel_ingest_private') IS NOT NULL
 OR to_regclass('public.profiles') IS NULL
 OR to_regclass('public.account_deletion_requests') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 THEN RAISE EXCEPTION 'Reel ingestion baseline drift'; END IF;
END $guard$;
CREATE SCHEMA hoopcheck_reel_ingest_private;
REVOKE ALL ON SCHEMA hoopcheck_reel_ingest_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_reel_ingest_private TO service_role;
CREATE TABLE hoopcheck_reel_ingest_private.config(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 max_attempts integer NOT NULL DEFAULT 1 CHECK(max_attempts BETWEEN 1 AND 10)
);
INSERT INTO hoopcheck_reel_ingest_private.config DEFAULT VALUES;
CREATE TABLE hoopcheck_reel_ingest_private.allowed_owners(
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE RESTRICT
);
CREATE TABLE hoopcheck_reel_ingest_private.attempts(
 reservation_id uuid PRIMARY KEY,
 owner_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE RESTRICT,
 fixture_bytes integer NOT NULL CHECK(fixture_bytes BETWEEN 1 AND 10485760),
 state text NOT NULL DEFAULT 'creating' CHECK(state IN ('creating','issued','uncertain','withheld')),
 upload_id text UNIQUE CHECK(upload_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 CHECK((state IN ('issued','withheld'))=(upload_id IS NOT NULL)),
 CHECK((state='creating')=(finished_at IS NULL))
);
ALTER TABLE hoopcheck_reel_ingest_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_ingest_private.config FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_ingest_private.allowed_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_ingest_private.allowed_owners FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_ingest_private.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_ingest_private.attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_reel_ingest_private FROM PUBLIC,anon,authenticated,service_role;
-- Keep raw deletion/block/freeze state and the ledger inaccessible to callers.
-- This private helper is only used by the service-only reserve/finish functions.
CREATE FUNCTION hoopcheck_reel_ingest_private.eligible(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT 1 FROM hoopcheck_reel_ingest_private.allowed_owners WHERE owner_id=p_owner)
 AND EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND is_adult IS TRUE
    AND moderation_status='normal' AND account_type='player')
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE user_id=p_owner
    AND status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_ingest_private.eligible(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- The owner is an explicitly approved fixture identity verified by the trusted
-- operator. No browser route or client-supplied identity is permitted here.
CREATE FUNCTION hoopcheck_reel_ingest_private.reserve(p_owner uuid,p_reservation uuid,p_size integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_reel_ingest_private.config%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501';END IF;
 IF p_owner IS NULL OR p_reservation IS NULL OR p_size IS NULL OR p_size NOT BETWEEN 1 AND 10485760 THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_reel_ingest_private.config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT cfg.enabled THEN RETURN false;END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT hoopcheck_reel_ingest_private.eligible(p_owner)
 OR EXISTS(SELECT 1 FROM hoopcheck_reel_ingest_private.attempts WHERE owner_id=p_owner OR reservation_id=p_reservation)
 OR (SELECT count(*) FROM hoopcheck_reel_ingest_private.attempts)>=cfg.max_attempts
 THEN RETURN false;END IF;
 INSERT INTO hoopcheck_reel_ingest_private.attempts(reservation_id,owner_id,fixture_bytes) VALUES(p_reservation,p_owner,p_size);
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_reel_ingest_private.finish(p_owner uuid,p_reservation uuid,p_upload_id text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_reel_ingest_private.config%ROWTYPE; result text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501';END IF;
 IF p_owner IS NULL OR p_reservation IS NULL OR (p_upload_id IS NOT NULL AND p_upload_id !~ '^[A-Za-z0-9_-]{8,120}$') THEN RETURN NULL;END IF;
 SELECT * INTO cfg FROM hoopcheck_reel_ingest_private.config WHERE singleton FOR UPDATE;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 result:=CASE WHEN p_upload_id IS NULL THEN 'uncertain'
 WHEN cfg.enabled IS TRUE AND hoopcheck_reel_ingest_private.eligible(p_owner) THEN 'issued' ELSE 'withheld' END;
 UPDATE hoopcheck_reel_ingest_private.attempts SET state=result,upload_id=p_upload_id,finished_at=clock_timestamp()
 WHERE reservation_id=p_reservation AND owner_id=p_owner AND state='creating';
 IF NOT FOUND THEN RETURN NULL;END IF;
 RETURN result;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_ingest_private.reserve(uuid,uuid,integer),hoopcheck_reel_ingest_private.finish(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_ingest_private.reserve(uuid,uuid,integer),hoopcheck_reel_ingest_private.finish(uuid,uuid,text) TO service_role;
CREATE FUNCTION public.reserve_hoopreels_test_ingest(p_owner uuid,p_reservation uuid,p_size integer)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_ingest_private.reserve(p_owner,p_reservation,p_size)
$f$;
CREATE FUNCTION public.finish_hoopreels_test_ingest(p_owner uuid,p_reservation uuid,p_upload_id text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_ingest_private.finish(p_owner,p_reservation,p_upload_id)
$f$;
REVOKE ALL ON FUNCTION public.reserve_hoopreels_test_ingest(uuid,uuid,integer),public.finish_hoopreels_test_ingest(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_hoopreels_test_ingest(uuid,uuid,integer),public.finish_hoopreels_test_ingest(uuid,uuid,text) TO service_role;
-- No signed URLs or user media stored, no client policy, no automatic reset.
-- RESTRICT FKs retain reconciliation evidence until independently approved
-- retention/erasure integration. Actual-schema/ACL/rollback, provider cost,
-- bounded byte transfer and real moderation acceptance remain mandatory.

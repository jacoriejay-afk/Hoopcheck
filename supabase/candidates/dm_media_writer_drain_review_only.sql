-- DISCONNECTED REVIEW-ONLY candidate; no hosted execution authorized.
-- Assumes exact existing machine_backend_read_epoch and read_machine_backend_proof
-- contracts. No RPC, SECURITY DEFINER, public exposure, app/Storage gate or new roles.
-- Only the current owner can execute these internal transition shapes. Evidence
-- digests are NOT cryptographic verification; independently reviewed host must
-- validate signed receipts before invoking them. No physical upload or cleanup.
BEGIN;
CREATE TABLE hoop_dm_private.writer_drain_allocation_review (
 allocation_id uuid PRIMARY KEY, attachment_id uuid NOT NULL, slot text NOT NULL CHECK(slot IN ('source','rendition')),
 owner_id uuid NOT NULL, path_hash text NOT NULL UNIQUE CHECK(path_hash ~ '^[0-9a-f]{64}$'),
 expected_sha256 text NOT NULL CHECK(expected_sha256 ~ '^[0-9a-f]{64}$'), expected_size integer NOT NULL CHECK(expected_size BETWEEN 1 AND 104857600),
 expected_mime text NOT NULL CHECK(expected_mime IN ('image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime','audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm')),
 reserve_epoch bigint NOT NULL CHECK(reserve_epoch>=0), expires_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','inflight','unknown','present','absent','undispatched')),
 object_id uuid, version text CHECK(length(version) BETWEEN 1 AND 256 AND version ~ '^[A-Za-z0-9._:-]+$'),
 physical_evidence_hash text UNIQUE CHECK(physical_evidence_hash ~ '^[0-9a-f]{64}$'),
 cleanup_sealed boolean NOT NULL DEFAULT false,
 UNIQUE(attachment_id,slot),
 CHECK((state='present')=(object_id IS NOT NULL AND version IS NOT NULL)),
 CHECK((state IN ('present','absent'))=(physical_evidence_hash IS NOT NULL))
);
CREATE TABLE hoop_dm_private.writer_drain_stream_review (
 stream_id uuid PRIMARY KEY,
 allocation_id uuid NOT NULL UNIQUE REFERENCES hoop_dm_private.writer_drain_allocation_review(allocation_id),
 read_receipt_id uuid NOT NULL UNIQUE REFERENCES hoop_dm_private.machine_backend_read_permits(permit_id),
 proof jsonb NOT NULL CHECK(jsonb_typeof(proof)='object'),
 epoch bigint NOT NULL CHECK(epoch>=0),
 expires_at timestamptz NOT NULL,
 offset_bytes integer NOT NULL DEFAULT 0 CHECK(offset_bytes BETWEEN 0 AND 104857600),
 receipt_id uuid, terminal_receipt_id uuid UNIQUE, consumer_receipt_id uuid UNIQUE, consumer_drain_hash text UNIQUE CHECK(consumer_drain_hash ~ '^[0-9a-f]{64}$'),
 CHECK(consumer_receipt_id IS NULL OR terminal_receipt_id IS NOT NULL),
 CHECK(consumer_drain_hash IS NULL OR consumer_receipt_id IS NOT NULL)
);
CREATE TABLE hoop_dm_private.writer_drain_chunk_review (
 receipt_id uuid PRIMARY KEY, stream_id uuid NOT NULL REFERENCES hoop_dm_private.writer_drain_stream_review(stream_id),
 start_byte integer NOT NULL CHECK(start_byte>=0), end_byte integer NOT NULL CHECK(end_byte>start_byte AND end_byte-start_byte<=65536),
 drain_hash text UNIQUE CHECK(drain_hash ~ '^[0-9a-f]{64}$'), UNIQUE(stream_id,start_byte)
);
ALTER TABLE hoop_dm_private.writer_drain_stream_review ADD CONSTRAINT outstanding_chunk_fk FOREIGN KEY(receipt_id) REFERENCES hoop_dm_private.writer_drain_chunk_review(receipt_id);
ALTER TABLE hoop_dm_private.writer_drain_allocation_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoop_dm_private.writer_drain_stream_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoop_dm_private.writer_drain_chunk_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.writer_drain_allocation_review,hoop_dm_private.writer_drain_stream_review,hoop_dm_private.writer_drain_chunk_review FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;

-- Short epoch lock FIRST, then allocation, then stream, then chunk. No network,
-- Storage/auth catalog writes or external calls while any lock is held.
CREATE FUNCTION hoop_dm_private.writer_drain_epoch_review() RETURNS bigint LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 SELECT generation INTO g FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE;
 RETURN g;
END $f$;

CREATE FUNCTION hoop_dm_private.writer_drain_reserve_review(p_id uuid,p_attachment uuid,p_slot text,p_owner uuid,p_path_hash text,p_sha text,p_size integer,p_mime text,p_exp timestamptz)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review();
 IF g IS NULL OR p_exp IS NULL OR p_exp<=clock_timestamp() OR p_exp>clock_timestamp()+interval '30 seconds' THEN RETURN false; END IF;
 INSERT INTO hoop_dm_private.writer_drain_allocation_review(allocation_id,attachment_id,slot,owner_id,path_hash,expected_sha256,expected_size,expected_mime,reserve_epoch,expires_at)
 VALUES(p_id,p_attachment,p_slot,p_owner,p_path_hash,p_sha,p_size,p_mime,g,p_exp) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $f$;

CREATE FUNCTION hoop_dm_private.writer_drain_dispatch_review(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review();
 UPDATE hoop_dm_private.writer_drain_allocation_review SET state='inflight' WHERE allocation_id=p_id AND state='reserved' AND reserve_epoch=g AND expires_at>clock_timestamp() AND NOT cleanup_sealed;
 RETURN FOUND;
END $f$;

-- Exact trusted receipt required for physical outcome; "unknown" cannot clear it.
-- Late real terminal evidence may be reconciled even after epoch bump/revocation.
CREATE FUNCTION hoop_dm_private.writer_drain_physical_review(p_id uuid,p_outcome text,p_owner uuid,p_path_hash text,p_object uuid,p_version text,p_sha text,p_size integer,p_mime text,p_evidence text)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint; a hoop_dm_private.writer_drain_allocation_review;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review(); IF g IS NULL THEN RETURN false; END IF;
 SELECT * INTO a FROM hoop_dm_private.writer_drain_allocation_review WHERE allocation_id=p_id FOR UPDATE;
 IF NOT FOUND OR a.state NOT IN('inflight','unknown') OR a.cleanup_sealed OR p_owner IS DISTINCT FROM a.owner_id OR p_path_hash IS DISTINCT FROM a.path_hash THEN RETURN false; END IF;
 IF p_outcome='unknown' THEN
  UPDATE hoop_dm_private.writer_drain_allocation_review SET state='unknown' WHERE allocation_id=p_id; RETURN false;
 END IF;
 IF p_evidence IS NULL OR p_evidence !~ '^[0-9a-f]{64}$' OR p_outcome NOT IN('present','absent') OR p_outcome IS NULL THEN RETURN false; END IF;
 IF p_outcome='present' AND (p_object IS NULL OR p_version IS NULL OR length(p_version) NOT BETWEEN 1 AND 256 OR p_version !~ '^[A-Za-z0-9._:-]+$' OR p_sha IS DISTINCT FROM a.expected_sha256 OR p_size IS DISTINCT FROM a.expected_size OR p_mime IS DISTINCT FROM a.expected_mime) THEN RETURN false; END IF;
 IF p_outcome='absent' AND (p_object IS NOT NULL OR p_version IS NOT NULL OR p_sha IS NOT NULL OR p_size IS NOT NULL OR p_mime IS NOT NULL) THEN RETURN false; END IF;
 UPDATE hoop_dm_private.writer_drain_allocation_review SET state=p_outcome,object_id=p_object,version=p_version,physical_evidence_hash=p_evidence WHERE allocation_id=p_id;
 RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $f$;

-- Eliminate un-dispatched allocation only after epoch bumped; tombstone retained.
CREATE FUNCTION hoop_dm_private.writer_drain_cancel_reserved_review(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review();
 UPDATE hoop_dm_private.writer_drain_allocation_review SET state='undispatched' WHERE allocation_id=p_id AND state='reserved' AND reserve_epoch<>g;
 RETURN FOUND;
END $f$;

-- Use the existing independent current read proof, not supplied JSON alone.
-- Keep entire 11-field normalized proof shape from #1922; no broader synthetic
-- capability or provider allowance. Strict epoch equality deliberately holds on
-- any existing Storage-trigger bump pending exact reviewed legitimate transition.
CREATE FUNCTION hoop_dm_private.writer_drain_open_review(p_alloc uuid,p_stream uuid,p_receipt uuid,p_proof jsonb,p_exp timestamptz)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint; a hoop_dm_private.writer_drain_allocation_review; r hoop_dm_private.machine_backend_read_permits; raw jsonb; norm jsonb;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review(); IF g IS NULL THEN RETURN false; END IF;
 SELECT * INTO a FROM hoop_dm_private.writer_drain_allocation_review WHERE allocation_id=p_alloc FOR UPDATE;
 IF NOT FOUND OR a.state<>'present' OR a.cleanup_sealed OR a.reserve_epoch<>g OR p_exp IS NULL OR p_exp<=clock_timestamp() THEN RETURN false; END IF;
 SELECT * INTO r FROM hoop_dm_private.machine_backend_read_permits WHERE permit_id=p_receipt AND attachment_id=a.attachment_id AND slot=a.slot;
 IF NOT FOUND OR r.epoch<>g OR p_exp>r.expires_at OR r.expires_at<=clock_timestamp() THEN RETURN false; END IF;
 raw:=hoop_dm_private.read_machine_backend_proof(r.capability_id,r.attachment_id,r.scan_id);
 IF raw IS NULL OR raw->>'permit_state' IS DISTINCT FROM 'confirmed' OR raw->>'owner_id' IS DISTINCT FROM a.owner_id::text OR encode(sha256(convert_to(raw->>'path','UTF8')),'hex') IS DISTINCT FROM a.path_hash OR raw->>'object_id' IS DISTINCT FROM a.object_id::text OR raw->>'version' IS DISTINCT FROM a.version OR raw->>'sha256' IS DISTINCT FROM a.expected_sha256 OR raw->>'size' IS DISTINCT FROM a.expected_size::text OR raw->>'mime' IS DISTINCT FROM a.expected_mime THEN RETURN false; END IF;
 norm:=jsonb_build_object('permit_id',r.capability_id,'attachment_id',r.attachment_id,'scan_id',r.scan_id,'slot',r.slot,'id',raw->'object_id','version',raw->'version','mime',raw->'mime','size',raw->'size','sha256',raw->'sha256','read_epoch',r.epoch::text,'read_receipt_id',r.permit_id);
 IF norm IS DISTINCT FROM p_proof THEN RETURN false; END IF;
 INSERT INTO hoop_dm_private.writer_drain_stream_review(stream_id,allocation_id,read_receipt_id,proof,epoch,expires_at) VALUES(p_stream,p_alloc,p_receipt,norm,g,p_exp) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $f$;

CREATE FUNCTION hoop_dm_private.writer_drain_admit_review(p_stream uuid,p_proof jsonb,p_phase text,p_start integer,p_end integer)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint; s hoop_dm_private.writer_drain_stream_review; aid uuid; sz integer; rid uuid:=gen_random_uuid();
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review(); IF g IS NULL THEN RETURN NULL; END IF;
 SELECT allocation_id INTO aid FROM hoop_dm_private.writer_drain_stream_review WHERE stream_id=p_stream;
 PERFORM 1 FROM hoop_dm_private.writer_drain_allocation_review WHERE allocation_id=aid AND NOT cleanup_sealed FOR UPDATE; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO s FROM hoop_dm_private.writer_drain_stream_review WHERE stream_id=p_stream FOR UPDATE;
 IF NOT FOUND OR s.epoch<>g OR s.expires_at<=clock_timestamp() OR s.proof IS DISTINCT FROM p_proof OR s.receipt_id IS NOT NULL OR p_start IS NULL OR p_end IS NULL THEN RETURN NULL; END IF;
 sz:=(s.proof->>'size')::integer;
 IF p_phase='receive' AND s.terminal_receipt_id IS NOT NULL AND s.consumer_receipt_id IS NULL AND p_start=0 AND p_end=sz THEN
  UPDATE hoop_dm_private.writer_drain_stream_review SET consumer_receipt_id=rid WHERE stream_id=p_stream; RETURN rid;
 END IF;
 IF s.terminal_receipt_id IS NOT NULL OR s.offset_bytes<>p_start THEN RETURN NULL; END IF;
 IF p_phase='complete' AND p_start=sz AND p_end=sz THEN
  UPDATE hoop_dm_private.writer_drain_stream_review SET terminal_receipt_id=rid WHERE stream_id=p_stream; RETURN rid;
 END IF;
 IF p_phase IS DISTINCT FROM 'chunk' OR p_start>=sz OR p_end<>least(sz,p_start+65536) THEN RETURN NULL; END IF;
 INSERT INTO hoop_dm_private.writer_drain_chunk_review(receipt_id,stream_id,start_byte,end_byte) VALUES(rid,p_stream,p_start,p_end);
 UPDATE hoop_dm_private.writer_drain_stream_review SET receipt_id=rid WHERE stream_id=p_stream;
 RETURN rid;
END $f$;

-- ACK submitted only by future independently verified host. Epoch drift does
-- not discard an outstanding range; late terminal proof may drain it but cannot
-- authorize next bytes. Unique evidence, immutable committed range.
CREATE FUNCTION hoop_dm_private.writer_drain_ack_review(p_stream uuid,p_receipt uuid,p_start integer,p_end integer,p_drain_hash text)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint; s hoop_dm_private.writer_drain_stream_review; aid uuid;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review(); IF g IS NULL OR p_drain_hash IS NULL OR p_drain_hash !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 SELECT allocation_id INTO aid FROM hoop_dm_private.writer_drain_stream_review WHERE stream_id=p_stream;
 PERFORM 1 FROM hoop_dm_private.writer_drain_allocation_review WHERE allocation_id=aid FOR UPDATE; IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO s FROM hoop_dm_private.writer_drain_stream_review WHERE stream_id=p_stream FOR UPDATE;
 IF NOT FOUND OR s.receipt_id IS DISTINCT FROM p_receipt THEN RETURN false; END IF;
 UPDATE hoop_dm_private.writer_drain_chunk_review SET drain_hash=p_drain_hash WHERE receipt_id=p_receipt AND stream_id=p_stream AND start_byte=p_start AND end_byte=p_end AND drain_hash IS NULL;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE hoop_dm_private.writer_drain_stream_review SET receipt_id=NULL,offset_bytes=p_end WHERE stream_id=p_stream; RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $f$;

CREATE FUNCTION hoop_dm_private.writer_drain_consumer_ack_review(p_stream uuid,p_receipt uuid,p_hash text)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint; aid uuid;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review(); IF g IS NULL OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 SELECT allocation_id INTO aid FROM hoop_dm_private.writer_drain_stream_review WHERE stream_id=p_stream;
 PERFORM 1 FROM hoop_dm_private.writer_drain_allocation_review WHERE allocation_id=aid FOR UPDATE; IF NOT FOUND THEN RETURN false; END IF;
 UPDATE hoop_dm_private.writer_drain_stream_review SET consumer_drain_hash=p_hash WHERE stream_id=p_stream AND consumer_receipt_id=p_receipt AND consumer_drain_hash IS NULL;
 RETURN FOUND;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $f$;

-- Drain fence only; no Storage delete, attachment delete or D5/V9 receipt.
CREATE FUNCTION hoop_dm_private.writer_drain_seal_review(p_alloc uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint; a hoop_dm_private.writer_drain_allocation_review; s hoop_dm_private.writer_drain_stream_review;
BEGIN
 g:=hoop_dm_private.writer_drain_epoch_review(); IF g IS NULL THEN RETURN false; END IF;
 SELECT * INTO a FROM hoop_dm_private.writer_drain_allocation_review WHERE allocation_id=p_alloc FOR UPDATE;
 IF NOT FOUND OR a.reserve_epoch=g OR a.cleanup_sealed OR a.state NOT IN('present','absent','undispatched') THEN RETURN false; END IF;
 SELECT * INTO s FROM hoop_dm_private.writer_drain_stream_review WHERE allocation_id=p_alloc FOR UPDATE;
 IF FOUND AND (s.epoch=g OR s.receipt_id IS NOT NULL OR (s.consumer_receipt_id IS NOT NULL AND s.consumer_drain_hash IS NULL)) THEN RETURN false; END IF;
 UPDATE hoop_dm_private.writer_drain_allocation_review SET cleanup_sealed=true WHERE allocation_id=p_alloc; RETURN true;
END $f$;
DO $acl$ DECLARE r record; BEGIN
 FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoop_dm_private' AND p.proname LIKE 'writer_drain_%_review' LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator',r.sig);
 END LOOP;
END $acl$;
ROLLBACK;

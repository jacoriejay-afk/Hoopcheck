-- ROLLBACK ONLY. Tiny synthetic private DM trusted-backend alternative.
-- No custom Storage role, signer, Auth hook, worker URL/key, service-role
-- distribution or production path. Requires separate held HTTPS backend cap
-- registry/current validator first. The existing backend credential remains
-- backend-only. Provider exact-version support and signed synthetic acceptance
-- are separate prerequisites. This review adds no public RPC or provider call.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF to_regprocedure('hoop_dm_private.machine_https_backend_current(uuid,uuid,uuid)') IS NULL
 OR to_regclass('hoop_dm_private.machine_https_backend_config') IS NULL
 OR to_regclass('hoop_dm_private.machine_https_backend_capabilities') IS NULL
 OR to_regprocedure('hoop_dm_private.claim_dm_media_scan_v2(uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.scan_objects_match(uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.member_ok(uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.blocked(uuid,uuid)') IS NULL
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
    AND policyname='hoop_dm_media_emergency_hold' AND permissive='RESTRICTIVE' AND cmd='ALL'
    AND roles=ARRAY['anon','authenticated']::name[]
    AND qual='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)'
    AND with_check='(bucket_id IS DISTINCT FROM ''hoop-dm-media''::text)')
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoop-dm-media' AND NOT public AND versioning_status='DISABLED')
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoop-dm-media')
 OR EXISTS(SELECT FROM hoop_dm_private.message_attachments)
 OR EXISTS(SELECT FROM hoop_dm_private.machine_scans)
 OR to_regclass('hoop_dm_private.machine_backend_read_config') IS NOT NULL
 OR to_regclass('hoop_dm_private.machine_backend_read_epoch') IS NOT NULL
 OR to_regclass('hoop_dm_private.machine_backend_read_permits') IS NOT NULL
 THEN RAISE EXCEPTION 'Backend exact read review baseline drift'; END IF;
 -- This alternative never requires the dedicated reader/issuer installed.
 -- If present, it must remain dark. No changes to their roles or scope.
 IF to_regclass('hoop_dm_private.immutable_storage_reader_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoop_dm_private.immutable_storage_reader_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'Dedicated reader is not held'; END IF;
 END IF;
 IF to_regclass('hoopcheck_dm_reader_hook_private.issuer_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoopcheck_dm_reader_hook_private.issuer_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'Dedicated issuer is not held'; END IF;
 END IF;
END $guard$;

-- Freeze the known optional/required capability-relation topology without
-- requiring the retired custom reader/issuer to be installed. No DDL is
-- permitted during the exclusive one-use isolated run; an unexpected
-- relation or drop/recreate immediately holds current scope.
CREATE FUNCTION hoop_dm_private.machine_backend_optional_layout()
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT jsonb_build_object(
 'backend_config',to_regclass('hoop_dm_private.machine_https_backend_config')::oid::text,
 'backend_capabilities',to_regclass('hoop_dm_private.machine_https_backend_capabilities')::oid::text,
 'old_config',to_regclass('hoop_dm_private.machine_https_config')::oid::text,
 'old_capabilities',to_regclass('hoop_dm_private.machine_https_capabilities')::oid::text,
 'reader_config',to_regclass('hoop_dm_private.immutable_storage_reader_config')::oid::text,
 'issuer_config',to_regclass('hoopcheck_dm_reader_hook_private.issuer_config')::oid::text)
$f$;
REVOKE ALL ON FUNCTION hoop_dm_private.machine_backend_optional_layout() FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;

CREATE TABLE hoop_dm_private.machine_backend_read_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 provider_version_proof_sha256 text CHECK(provider_version_proof_sha256 ~ '^[0-9a-f]{64}$'),
 synthetic_owner_id uuid,
 synthetic_peer_id uuid,
 synthetic_conversation_id uuid,
 synthetic_attachment_id uuid,
 synthetic_path text,
 synthetic_object_id uuid,
 synthetic_object_version text CHECK(synthetic_object_version ~ '^[A-Za-z0-9._:-]+$' AND length(synthetic_object_version) BETWEEN 1 AND 256),
 synthetic_size_bytes integer CHECK(synthetic_size_bytes=69),
 synthetic_sha256 text CHECK(synthetic_sha256='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'),
 optional_layout jsonb NOT NULL,
 CHECK((synthetic_owner_id IS NULL AND synthetic_peer_id IS NULL AND synthetic_conversation_id IS NULL AND synthetic_attachment_id IS NULL AND synthetic_path IS NULL AND synthetic_object_id IS NULL AND synthetic_object_version IS NULL AND synthetic_size_bytes IS NULL AND synthetic_sha256 IS NULL)
 OR (synthetic_owner_id IS NOT NULL AND synthetic_peer_id IS NOT NULL AND synthetic_conversation_id IS NOT NULL AND synthetic_attachment_id IS NOT NULL AND synthetic_path IS NOT NULL AND synthetic_object_id IS NOT NULL AND synthetic_object_version IS NOT NULL AND synthetic_size_bytes IS NOT NULL AND synthetic_sha256 IS NOT NULL
 AND synthetic_owner_id<>synthetic_peer_id AND length(synthetic_path) BETWEEN 1 AND 256
 AND synthetic_path=synthetic_conversation_id::text||'/'||synthetic_owner_id::text||'/'||synthetic_attachment_id::text||'/tiny.png')),
 CHECK(NOT enabled OR (synthetic_attachment_id IS NOT NULL AND provider_version_proof_sha256 IS NOT NULL))
);
INSERT INTO hoop_dm_private.machine_backend_read_config(singleton,optional_layout) VALUES(true,hoop_dm_private.machine_backend_optional_layout());
CREATE TABLE hoop_dm_private.machine_backend_read_epoch (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 generation bigint NOT NULL DEFAULT 0 CHECK(generation>=0)
);
INSERT INTO hoop_dm_private.machine_backend_read_epoch(singleton) VALUES(true);
CREATE TABLE hoop_dm_private.machine_backend_read_permits (
 permit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 capability_id uuid NOT NULL,
 attachment_id uuid NOT NULL,
 scan_id uuid NOT NULL,
 slot text NOT NULL DEFAULT 'source' CHECK(slot='source'),
 fence uuid NOT NULL DEFAULT gen_random_uuid(),
 epoch bigint NOT NULL CHECK(epoch>=0),
 snapshot jsonb NOT NULL,
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 confirmed_at timestamptz,
 sha256 text,
 retired_at timestamptz,
 UNIQUE(capability_id), UNIQUE(scan_id,slot),
 CHECK(expires_at>reserved_at AND expires_at<=reserved_at+interval '30 seconds'),
 CHECK((sha256 IS NULL)=(confirmed_at IS NULL)),
 CHECK(sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
 CHECK(confirmed_at IS NULL OR (confirmed_at>=reserved_at AND confirmed_at<expires_at AND retired_at IS NULL)),
 CHECK(retired_at IS NULL OR (retired_at>=reserved_at AND confirmed_at IS NULL))
);
ALTER TABLE hoop_dm_private.machine_backend_read_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoop_dm_private.machine_backend_read_epoch ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoop_dm_private.machine_backend_read_permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.machine_backend_read_config,hoop_dm_private.machine_backend_read_epoch,hoop_dm_private.machine_backend_read_permits FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;

-- One target only. Scope and proof cannot be changed/reopened in this tiny
-- synthetic candidate; future changes need a different independently reviewed lane.
CREATE FUNCTION hoop_dm_private.guard_machine_backend_read_config()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE r record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Backend read config cannot disappear'; END IF;
 -- Scope pin is a short exclusive handoff; no unpinned writer may
 -- commit later without seeing the new epoch scope. Fail held on conflict.
 IF OLD.synthetic_attachment_id IS NULL AND NEW.synthetic_attachment_id IS NOT NULL THEN
  IF NEW.enabled OR NEW.optional_layout IS DISTINCT FROM hoop_dm_private.machine_backend_optional_layout() THEN RAISE EXCEPTION 'Pin backend scope dark with exact topology'; END IF;
  FOR r IN SELECT * FROM (VALUES
   ('auth','users'),('hoop_dm_private','config'),('hoop_dm_private','conversations'),('hoop_dm_private','machine_config'),
   ('hoop_dm_private','machine_scans'),('hoop_dm_private','message_attachments'),('hoop_dm_private','machine_https_backend_config'),('hoop_dm_private','machine_https_backend_capabilities'),
   ('hoop_dm_private','machine_https_config'),('hoop_dm_private','machine_https_capabilities'),('hoop_dm_private','immutable_storage_reader_config'),
   ('hoopcheck_deletion_private','frozen_accounts'),('hoopcheck_dm_reader_hook_private','issuer_config'),('public','profiles'),('public','user_blocks'),('storage','buckets'),('storage','objects')
  ) v(n,t) WHERE to_regclass(format('%I.%I',n,t)) IS NOT NULL ORDER BY n,t
  LOOP EXECUTE format('LOCK TABLE %I.%I IN SHARE MODE NOWAIT',r.n,r.t); END LOOP;
 END IF;
 IF OLD.synthetic_attachment_id IS NOT NULL AND
 (NEW.synthetic_owner_id,NEW.synthetic_peer_id,NEW.synthetic_conversation_id,NEW.synthetic_attachment_id,NEW.synthetic_path,NEW.synthetic_object_id,NEW.synthetic_object_version,NEW.synthetic_size_bytes,NEW.synthetic_sha256)
 IS DISTINCT FROM (OLD.synthetic_owner_id,OLD.synthetic_peer_id,OLD.synthetic_conversation_id,OLD.synthetic_attachment_id,OLD.synthetic_path,OLD.synthetic_object_id,OLD.synthetic_object_version,OLD.synthetic_size_bytes,OLD.synthetic_sha256)
 OR OLD.provider_version_proof_sha256 IS NOT NULL AND NEW.provider_version_proof_sha256 IS DISTINCT FROM OLD.provider_version_proof_sha256
 OR NEW.optional_layout IS DISTINCT FROM OLD.optional_layout
 THEN RAISE EXCEPTION 'Backend read synthetic scope/proof immutable'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER guard_machine_backend_read_config BEFORE UPDATE OR DELETE ON hoop_dm_private.machine_backend_read_config FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.guard_machine_backend_read_config();
CREATE FUNCTION hoop_dm_private.guard_machine_backend_read_epoch()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP='DELETE' OR TG_OP='TRUNCATE' THEN RAISE EXCEPTION 'Backend read epoch cannot disappear'; END IF;
 IF NEW.generation<>OLD.generation+1 THEN RAISE EXCEPTION 'Backend read epoch not monotonic'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER guard_machine_backend_read_epoch BEFORE UPDATE OR DELETE ON hoop_dm_private.machine_backend_read_epoch FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.guard_machine_backend_read_epoch();
CREATE TRIGGER guard_machine_backend_read_epoch_truncate BEFORE TRUNCATE ON hoop_dm_private.machine_backend_read_epoch FOR EACH STATEMENT EXECUTE FUNCTION hoop_dm_private.guard_machine_backend_read_epoch();
CREATE FUNCTION hoop_dm_private.guard_machine_backend_read_config_truncate()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN RAISE EXCEPTION 'Backend read config cannot disappear'; END $f$;
CREATE TRIGGER guard_machine_backend_read_config_truncate BEFORE TRUNCATE ON hoop_dm_private.machine_backend_read_config FOR EACH STATEMENT EXECUTE FUNCTION hoop_dm_private.guard_machine_backend_read_config_truncate();

-- Conservative monotonic ABA guard. Bump for covered writes only after pin; before a future separately authorized
-- isolated install pin exact target dark under the short NOWAIT relation lock
-- guard. Unpinned scope is a total no-op. Once pinned, increment only for the two participants, exact conversation,
-- attachment or Storage path, or the relevant global gates. Do not skip
-- while disabled (off/on or an uncommitted pre-enable writer would be ABA).
-- Never block a legitimate privacy revocation to finish a scan.
-- No storage/Auth catalog DML; provider support for these scoped triggers
-- and independent concurrent writer lock proof are required before install.
CREATE FUNCTION hoop_dm_private.bump_machine_backend_read_epoch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoop_dm_private.machine_backend_read_config; relevant boolean:=false;
BEGIN
 SELECT * INTO cfg FROM hoop_dm_private.machine_backend_read_config WHERE singleton;
 IF NOT FOUND THEN RAISE EXCEPTION 'Backend read authorization epoch unavailable'; END IF;
 IF cfg.synthetic_attachment_id IS NULL THEN RETURN NULL; END IF;
 IF TG_OP='TRUNCATE'
 OR (TG_TABLE_SCHEMA='hoop_dm_private' AND TG_TABLE_NAME IN('config','machine_config','machine_backend_read_config','machine_https_backend_config','machine_https_config','machine_https_capabilities','immutable_storage_reader_config'))
 OR (TG_TABLE_SCHEMA='hoopcheck_dm_reader_hook_private' AND TG_TABLE_NAME='issuer_config')
 THEN relevant:=true;
 ELSIF TG_TABLE_SCHEMA='hoop_dm_private' AND TG_TABLE_NAME='machine_https_backend_capabilities' THEN
  -- Legitimate forward confirmation/finalization preserves all immutable
  -- capability columns. Other updates, inserts, deletes and truncates
  -- invalidate; terminal transitions do not re-enable proof.
  relevant:=true;
  IF TG_OP='UPDATE' THEN
   IF ((OLD.state='claimed' AND NEW.state='confirmed' AND NEW.fence IS NOT DISTINCT FROM OLD.fence)
     OR (OLD.state='confirmed' AND NEW.state='finalizing' AND OLD.fence IS NULL AND NEW.fence IS NOT NULL))
   AND (to_jsonb(OLD)-ARRAY['state','fence'])=(to_jsonb(NEW)-ARRAY['state','fence']) THEN relevant:=false; END IF;
  END IF;
 ELSIF TG_TABLE_SCHEMA='hoop_dm_private' AND TG_TABLE_NAME='conversations' THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.id=cfg.synthetic_conversation_id) OR (TG_OP<>'DELETE' AND NEW.id=cfg.synthetic_conversation_id);
 ELSIF TG_TABLE_SCHEMA='hoop_dm_private' AND TG_TABLE_NAME='message_attachments' THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.id=cfg.synthetic_attachment_id) OR (TG_OP<>'DELETE' AND NEW.id=cfg.synthetic_attachment_id);
 ELSIF TG_TABLE_SCHEMA='hoop_dm_private' AND TG_TABLE_NAME='machine_scans' THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.attachment_id=cfg.synthetic_attachment_id) OR (TG_OP<>'DELETE' AND NEW.attachment_id=cfg.synthetic_attachment_id);
 ELSIF (TG_TABLE_SCHEMA='auth' AND TG_TABLE_NAME='users') OR (TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='profiles') THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id)) OR (TG_OP<>'DELETE' AND NEW.id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id));
 ELSIF TG_TABLE_SCHEMA='hoopcheck_deletion_private' AND TG_TABLE_NAME='frozen_accounts' THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.owner_id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id)) OR (TG_OP<>'DELETE' AND NEW.owner_id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id));
 ELSIF TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='user_blocks' THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.blocker_id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id) AND OLD.blocked_id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id))
   OR (TG_OP<>'DELETE' AND NEW.blocker_id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id) AND NEW.blocked_id IN(cfg.synthetic_owner_id,cfg.synthetic_peer_id));
 ELSIF TG_TABLE_SCHEMA='storage' AND TG_TABLE_NAME='objects' THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.bucket_id='hoop-dm-media' AND OLD.name=cfg.synthetic_path)
   OR (TG_OP<>'DELETE' AND NEW.bucket_id='hoop-dm-media' AND NEW.name=cfg.synthetic_path);
 ELSIF TG_TABLE_SCHEMA='storage' AND TG_TABLE_NAME='buckets' THEN
  relevant:=(TG_OP<>'INSERT' AND OLD.id='hoop-dm-media') OR (TG_OP<>'DELETE' AND NEW.id='hoop-dm-media');
 ELSE RAISE EXCEPTION 'Unreviewed backend read epoch trigger';
 END IF;
 IF relevant THEN
  UPDATE hoop_dm_private.machine_backend_read_epoch SET generation=generation+1 WHERE singleton;
  IF NOT FOUND THEN RAISE EXCEPTION 'Backend read authorization epoch unavailable'; END IF;
 END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.guard_machine_backend_read_config(),hoop_dm_private.guard_machine_backend_read_config_truncate(),hoop_dm_private.guard_machine_backend_read_epoch(),hoop_dm_private.bump_machine_backend_read_epoch()
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;
-- All touched relations reviewed below. The role/provider never obtains a
-- login or trigger function grant. Row events cover old/new identity and
-- transient delete+reinsert; TRUNCATE is conservatively invalidating.
DO $triggers$ DECLARE r record; BEGIN
 FOR r IN SELECT * FROM (VALUES
 ('hoop_dm_private','machine_backend_read_config'),('hoop_dm_private','config'),('hoop_dm_private','machine_config'),
 ('hoop_dm_private','machine_https_backend_config'),('hoop_dm_private','machine_https_backend_capabilities'),
 ('hoop_dm_private','conversations'),('hoop_dm_private','message_attachments'),('hoop_dm_private','machine_scans'),
 ('public','profiles'),('public','user_blocks'),('auth','users'),('hoopcheck_deletion_private','frozen_accounts'),
 ('storage','objects'),('storage','buckets'),
 ('hoop_dm_private','machine_https_config'),('hoop_dm_private','machine_https_capabilities'),
 ('hoop_dm_private','immutable_storage_reader_config'),('hoopcheck_dm_reader_hook_private','issuer_config')
 ) v(n,t)
 WHERE to_regclass(format('%I.%I',n,t)) IS NOT NULL
 LOOP
  EXECUTE format('CREATE TRIGGER dm_backend_read_epoch_row AFTER INSERT OR UPDATE OR DELETE ON %I.%I FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.bump_machine_backend_read_epoch()',r.n,r.t);
  EXECUTE format('CREATE TRIGGER dm_backend_read_epoch_truncate AFTER TRUNCATE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION hoop_dm_private.bump_machine_backend_read_epoch()',r.n,r.t);
 END LOOP;
END $triggers$;

-- Owner-private exact current scope. No reader principal or token issuer.
-- The separately reviewed capability helper MUST be read-only and validate
-- active backend mode, claim, expiry, provider proof and current capability.
CREATE FUNCTION hoop_dm_private.machine_backend_read_snapshot(p_capability uuid,p_attachment uuid,p_scan uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT jsonb_build_object(
 'bucket','hoop-dm-media','attachment_id',a.id,'scan_id',s.scan_id,'owner_id',a.sender_id,
 'peer_id',cfg.synthetic_peer_id,'conversation_id',a.conversation_id,
 'object_id',o.id,'version',o.version,'path',o.name,'slot','source','kind','photo',
 'expectedSize',a.size_bytes,'expected_sha256',cfg.synthetic_sha256,'maxBytes',4096,'expires',floor(extract(epoch FROM least(s.expires_at,cap.expires_at))*1000)::bigint,
 'state','claimed','archived_at',o.archived_at,'is_delete_marker',o.is_delete_marker,
 'is_versioned',o.is_versioned,'public',bucket.public,'size',(o.metadata->>'size')::integer,
 'mime',o.metadata->>'mimetype','etag',o.metadata->>'eTag')
 FROM hoop_dm_private.message_attachments a
 JOIN hoop_dm_private.machine_scans s ON s.attachment_id=a.id
 JOIN hoop_dm_private.machine_https_backend_capabilities cap ON cap.permit_id=p_capability AND cap.attachment_id=a.id AND cap.scan_id=s.scan_id
 JOIN hoop_dm_private.conversations c ON c.id=a.conversation_id
 JOIN hoop_dm_private.machine_backend_read_config cfg ON cfg.singleton AND cfg.enabled AND cfg.provider_version_proof_sha256 IS NOT NULL
 AND cfg.synthetic_attachment_id=a.id AND cfg.synthetic_owner_id=a.sender_id AND cfg.synthetic_conversation_id=c.id
 AND cfg.synthetic_path=a.storage_path AND cfg.synthetic_peer_id IN(c.participant_a_id,c.participant_b_id)
 AND cfg.synthetic_size_bytes=a.size_bytes AND cfg.synthetic_sha256='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'
 AND cfg.optional_layout=hoop_dm_private.machine_backend_optional_layout()
 JOIN hoop_dm_private.config dm ON dm.singleton AND dm.enabled AND dm.media_enabled
 JOIN hoop_dm_private.machine_config mc ON mc.singleton AND mc.enabled
 JOIN storage.objects o ON o.bucket_id='hoop-dm-media' AND o.owner_id=a.sender_id::text
 AND o.id=s.source_id AND o.version=s.source_version AND o.name=a.storage_path
 AND o.id=cfg.synthetic_object_id AND o.version=cfg.synthetic_object_version
 JOIN storage.buckets bucket ON bucket.id=o.bucket_id AND NOT bucket.public AND bucket.versioning_status='DISABLED'
 WHERE a.id=p_attachment AND s.scan_id=p_scan AND a.kind='photo' AND a.rendition_path IS NULL
 AND s.rendition_id IS NULL AND s.rendition_version IS NULL AND a.size_bytes BETWEEN 1 AND 4096
 AND a.moderation_state='pending' AND s.decision='claimed' AND s.expires_at>clock_timestamp()
 AND a.sender_id IN(c.participant_a_id,c.participant_b_id)
 AND (c.status='accepted' OR (c.status='pending' AND c.started_by=a.sender_id))
 AND hoop_dm_private.member_ok(c.participant_a_id) AND hoop_dm_private.member_ok(c.participant_b_id)
 AND NOT hoop_dm_private.blocked(c.participant_a_id,c.participant_b_id)
 AND hoop_dm_private.scan_objects_match(a.id)
 AND o.archived_at IS NULL AND NOT o.is_delete_marker AND NOT o.is_versioned
 AND CASE WHEN o.metadata->>'size' ~ '^[0-9]{1,4}$' THEN (o.metadata->>'size')::integer=a.size_bytes ELSE false END
 AND o.metadata->>'mimetype'='image/png' AND length(o.metadata->>'eTag') BETWEEN 1 AND 256
 AND hoop_dm_private.machine_https_backend_current(p_capability,p_attachment,p_scan) IS TRUE
$f$;
CREATE FUNCTION hoop_dm_private.machine_backend_read_proof(p hoop_dm_private.machine_backend_read_permits,p_phase text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT p.snapshot||jsonb_build_object('permit_id',p.permit_id,'capability_id',p.capability_id,'fence',p.fence,
 'epoch',p.epoch::text,'permit_state',p_phase,'permit_expires_at',floor(extract(epoch FROM p.expires_at)*1000)::bigint,'sha256',p.sha256)
$f$;

-- The epoch lock spans only short DB transactions; no provider call while
-- any DB lock is held. Privacy changes may proceed and invalidate the
-- snapshot. Release after final authoritative post-read confirmation only.
CREATE FUNCTION hoop_dm_private.begin_machine_backend_read(p_capability uuid,p_attachment uuid,p_scan uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint; snap jsonb; now_at timestamptz; p hoop_dm_private.machine_backend_read_permits;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 SELECT generation INTO g FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 snap:=hoop_dm_private.machine_backend_read_snapshot(p_capability,p_attachment,p_scan);
 IF snap IS NULL THEN RETURN NULL; END IF;
 now_at:=clock_timestamp();
 IF to_timestamp((snap->>'expires')::double precision/1000)<=now_at THEN RETURN NULL; END IF;
 INSERT INTO hoop_dm_private.machine_backend_read_permits(capability_id,attachment_id,scan_id,epoch,snapshot,reserved_at,expires_at)
 VALUES(p_capability,p_attachment,p_scan,g,snap,now_at,least(now_at+interval '30 seconds',to_timestamp((snap->>'expires')::double precision/1000)))
 ON CONFLICT DO NOTHING RETURNING * INTO p;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN hoop_dm_private.machine_backend_read_proof(p,'reserved');
END $f$;
CREATE FUNCTION hoop_dm_private.complete_machine_backend_read(p_permit uuid,p_fence uuid,p_epoch text,p_sha256 text,p_size integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE g bigint;p hoop_dm_private.machine_backend_read_permits;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 SELECT generation INTO g FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoop_dm_private.machine_backend_read_permits
 WHERE permit_id=p_permit AND fence=p_fence AND confirmed_at IS NULL AND retired_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p_epoch IS DISTINCT FROM p.epoch::text OR g IS DISTINCT FROM p.epoch
 OR p_sha256 IS DISTINCT FROM p.snapshot->>'expected_sha256' OR p_size IS DISTINCT FROM (p.snapshot->>'size')::integer
 OR hoop_dm_private.machine_backend_read_snapshot(p.capability_id,p.attachment_id,p.scan_id) IS DISTINCT FROM p.snapshot
 THEN
  UPDATE hoop_dm_private.machine_backend_read_permits SET retired_at=clock_timestamp() WHERE permit_id=p.permit_id;
  RETURN NULL;
 END IF;
 UPDATE hoop_dm_private.machine_backend_read_permits SET confirmed_at=clock_timestamp(),sha256=p_sha256
 WHERE permit_id=p.permit_id AND confirmed_at IS NULL AND retired_at IS NULL AND expires_at>clock_timestamp() RETURNING * INTO p;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN hoop_dm_private.machine_backend_read_proof(p,'confirmed');
END $f$;
CREATE FUNCTION hoop_dm_private.read_machine_backend_proof(p_capability uuid,p_attachment uuid,p_scan uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE p hoop_dm_private.machine_backend_read_permits;g bigint;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 SELECT generation INTO g FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoop_dm_private.machine_backend_read_permits
 WHERE capability_id=p_capability AND attachment_id=p_attachment AND scan_id=p_scan
 AND confirmed_at IS NOT NULL AND sha256 IS NOT NULL AND retired_at IS NULL AND confirmed_at<expires_at;
 IF NOT FOUND OR g IS DISTINCT FROM p.epoch
 OR hoop_dm_private.machine_backend_read_snapshot(p_capability,p_attachment,p_scan) IS DISTINCT FROM p.snapshot
 THEN RETURN NULL; END IF;
 RETURN hoop_dm_private.machine_backend_read_proof(p,'confirmed');
END $f$;
CREATE FUNCTION hoop_dm_private.retire_machine_backend_read(p_capability uuid,p_attachment uuid,p_scan uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 UPDATE hoop_dm_private.machine_backend_read_permits SET retired_at=clock_timestamp()
 WHERE capability_id=p_capability AND attachment_id=p_attachment AND scan_id=p_scan AND confirmed_at IS NULL AND retired_at IS NULL;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.machine_backend_read_snapshot(uuid,uuid,uuid),hoop_dm_private.machine_backend_read_proof(hoop_dm_private.machine_backend_read_permits,text),hoop_dm_private.begin_machine_backend_read(uuid,uuid,uuid),hoop_dm_private.complete_machine_backend_read(uuid,uuid,text,text,integer),hoop_dm_private.read_machine_backend_proof(uuid,uuid,uuid),hoop_dm_private.retire_machine_backend_read(uuid,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;
-- The separate reviewed owner-private HTTPS broker wrappers may compose
-- these after HMAC/capability checks. There is no direct callable worker RPC.

DO $final$ BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.machine_backend_read_config WHERE singleton AND NOT enabled AND synthetic_attachment_id IS NULL AND provider_version_proof_sha256 IS NULL)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton AND generation=0)
 OR EXISTS(SELECT FROM hoop_dm_private.machine_backend_read_permits)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 THEN RAISE EXCEPTION 'Backend read candidate must remain dark'; END IF;
END $final$;
ROLLBACK;

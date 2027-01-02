-- Review only. Always rolls back. Installation requires a separately approved,
-- project-bound Test procedure. No permit is created by this file.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 THEN RAISE EXCEPTION 'Isolated Test cluster required'; END IF;
 IF to_regclass('storage.objects') IS NULL OR to_regclass('auth.users') IS NULL
 OR to_regclass('hoop_dm_private.message_attachments') IS NULL
 OR to_regclass('hoopcheck_private_group.media') IS NULL
 OR to_regclass('hoop_dm_private.messages') IS NULL
 OR to_regclass('hoop_dm_private.conversations') IS NULL
 OR to_regclass('hoopcheck_private_group.messages') IS NULL
 OR to_regclass('hoopcheck_private_group.groups') IS NULL
 OR to_regclass('hoopcheck_private_group.members') IS NULL
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=to_regclass('hoopcheck_private_group.media')
  AND attname='object_version' AND atttypid='text'::regtype AND NOT attisdropped)
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=to_regclass('storage.objects')
  AND attname='is_versioned' AND atttypid='boolean'::regtype AND NOT attisdropped)
 OR NOT EXISTS (SELECT FROM pg_class WHERE oid='storage.objects'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'Private media prerequisites unavailable'; END IF;
END $guard$;
CREATE SCHEMA hc_media_qual_private;
REVOKE ALL ON SCHEMA hc_media_qual_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hc_media_qual_private.permit (
 run_id uuid PRIMARY KEY, fence uuid NOT NULL UNIQUE, owner_id uuid NOT NULL,
 revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),
 github_run text NOT NULL CHECK(github_run ~ '^[1-9][0-9]{0,19}$'),
 expires_at timestamptz NOT NULL,
 exclusive_confirmed boolean NOT NULL CHECK(exclusive_confirmed),
 frozen_at timestamptz NOT NULL DEFAULT clock_timestamp(), freeze_xid bigint NOT NULL DEFAULT txid_current(),
 drain_evidence text, drain_confirmed_at timestamptz,
 phase text NOT NULL CHECK(phase IN ('prepared','ready','active','verified','held','aborting','aborted','retired')),
 abort_coordinator text, abort_drain text, abort_expires_at timestamptz,
 UNIQUE(owner_id)
);
CREATE TABLE hc_media_qual_private.objects (
 run_id uuid NOT NULL REFERENCES hc_media_qual_private.permit(run_id),
 bucket text NOT NULL CHECK(bucket IN ('hoop-dm-media','hoopchat-group-private')),
 path text NOT NULL, id uuid NOT NULL, version text NOT NULL,
 state text NOT NULL CHECK(state IN ('listed','deleting','deleted','verified')),
 fixture_kind text NOT NULL CHECK(fixture_kind IN ('attached','orphan')),
 PRIMARY KEY(run_id,bucket,path), UNIQUE(run_id,bucket,id,version)
);
CREATE UNIQUE INDEX hc_media_qual_one_open ON hc_media_qual_private.permit ((true)) WHERE phase NOT IN ('retired','aborted');
ALTER TABLE hc_media_qual_private.permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hc_media_qual_private.objects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hc_media_qual_private FROM PUBLIC,anon,authenticated,service_role;
-- One lock serializes permit changes against the actual catalog/attachment
-- mutation triggers. A prepared permit already freezes the synthetic owner.
CREATE FUNCTION hc_media_qual_private.lock_exclusive() RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'Unsupported qualification isolation'; END IF;
 PERFORM pg_advisory_xact_lock(781240,91);
END $f$;
CREATE FUNCTION hc_media_qual_private.belongs(b text,p text,o text,u uuid) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $f$
 SELECT o=u::text OR (b='hoop-dm-media' AND split_part(p,'/',2)=u::text)
 OR (b='hoopchat-group-private' AND split_part(p,'/',1)=u::text)
$f$;
CREATE FUNCTION hc_media_qual_private.valid_path(b text,p text,u uuid) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $f$
 SELECT CASE WHEN b='hoop-dm-media' THEN
  cardinality(string_to_array(p,'/'))=4
  AND split_part(p,'/',1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  AND split_part(p,'/',2)=u::text
  AND split_part(p,'/',3) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  AND split_part(p,'/',4) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$'
 WHEN b='hoopchat-group-private' THEN
  cardinality(string_to_array(p,'/'))=2 AND split_part(p,'/',1)=u::text
  AND split_part(p,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|m4a|pdf)$'
 ELSE false END
$f$;
-- Derive the fixture role from live application references, never from an
-- operator-supplied label. An invalid or ambiguous reference fails closed.
CREATE FUNCTION hc_media_qual_private.synthetic_peer(u uuid,peer uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM auth.users a JOIN auth.users b ON b.id=peer
  WHERE a.id=u AND a.email ~ '^hc-private-media-[0-9a-f-]{36}@example[.]test$'
   AND b.email=replace(a.email,'hc-private-media-','hc-private-media-peer-') AND b.id<>a.id)
$f$;
CREATE FUNCTION hc_media_qual_private.fixture_kind(b text,p text,oid uuid,v text,u uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path='' AS $f$
DECLARE nd bigint; ng bigint;
BEGIN
 SELECT count(*) INTO nd FROM hoop_dm_private.message_attachments a
 WHERE a.storage_path=p OR a.rendition_path=p;
 SELECT count(*) INTO ng FROM hoopcheck_private_group.media a WHERE a.path=p;
 IF nd=0 AND ng=0 THEN RETURN 'orphan'; END IF;
 IF b='hoop-dm-media' AND nd=1 AND ng=0 AND EXISTS(
  SELECT FROM hoop_dm_private.message_attachments a
  JOIN hoop_dm_private.messages m ON m.id=a.message_id AND m.conversation_id=a.conversation_id
   AND m.sender_id=a.sender_id
  JOIN hoop_dm_private.conversations c ON c.id=a.conversation_id
  WHERE (a.storage_path=p OR a.rendition_path=p) AND a.sender_id=u
   AND a.storage_path=p AND a.id::text=split_part(p,'/',3) AND c.id::text=split_part(p,'/',1)
   AND u IN (c.participant_a_id,c.participant_b_id)
   AND hc_media_qual_private.synthetic_peer(u,CASE WHEN c.participant_a_id=u THEN c.participant_b_id ELSE c.participant_a_id END)
 ) THEN RETURN 'linked'; END IF;
 IF b='hoopchat-group-private' AND ng=1 AND nd=0 AND EXISTS(
  SELECT FROM hoopcheck_private_group.media a
  JOIN hoopcheck_private_group.messages m ON m.group_id=a.group_id AND m.id=a.message_id
   AND m.sender_id=a.owner_id
  JOIN hoopcheck_private_group.groups g ON g.id=a.group_id AND g.creator_id=u
  WHERE a.path=p AND a.owner_id=u AND a.id::text=split_part(split_part(p,'/',2),'.',1)
   AND a.state='approved' AND a.object_id=oid AND a.object_version=v
   AND split_part(p,'/',2)=a.id::text||'.'||CASE a.mime
    WHEN 'image/jpeg' THEN 'jpg' WHEN 'audio/mp4' THEN 'm4a' WHEN 'application/pdf' THEN 'pdf' ELSE '' END
   AND a.sha256 ~ '^[a-f0-9]{64}$'
   AND EXISTS(SELECT FROM hoopcheck_private_group.members z WHERE z.group_id=g.id AND z.user_id=u)
   AND NOT EXISTS(SELECT FROM hoopcheck_private_group.members z WHERE z.group_id=g.id
    AND z.user_id<>u AND NOT hc_media_qual_private.synthetic_peer(u,z.user_id))
   AND NOT EXISTS(SELECT FROM hoopcheck_private_group.messages z WHERE z.group_id=g.id
    AND z.sender_id<>u AND NOT hc_media_qual_private.synthetic_peer(u,z.sender_id))
 ) THEN RETURN 'linked'; END IF;
 RETURN NULL;
END $f$;
CREATE FUNCTION hc_media_qual_private.guard_permit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM hc_media_qual_private.lock_exclusive();
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Qualification history is retained'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.phase<>'prepared' OR NEW.expires_at<=clock_timestamp()
   OR NEW.expires_at>clock_timestamp()+interval '15 minutes'
   OR NEW.drain_evidence IS NOT NULL OR NEW.drain_confirmed_at IS NOT NULL
   OR NEW.abort_coordinator IS NOT NULL OR NEW.abort_drain IS NOT NULL OR NEW.abort_expires_at IS NOT NULL
   OR NOT EXISTS(SELECT FROM auth.users WHERE id=NEW.owner_id
    AND email='hc-private-media-'||NEW.run_id::text||'@example.test')
  THEN RAISE EXCEPTION 'Synthetic permit unavailable'; END IF;
  NEW.frozen_at:=clock_timestamp(); NEW.freeze_xid:=txid_current();
 ELSE
  IF (NEW.run_id,NEW.fence,NEW.owner_id,NEW.revision,NEW.github_run,NEW.expires_at,NEW.exclusive_confirmed,NEW.frozen_at,NEW.freeze_xid)
   IS DISTINCT FROM
   (OLD.run_id,OLD.fence,OLD.owner_id,OLD.revision,OLD.github_run,OLD.expires_at,OLD.exclusive_confirmed,OLD.frozen_at,OLD.freeze_xid)
  THEN RAISE EXCEPTION 'Qualification binding changed'; END IF;
  IF (OLD.phase='held' OR (OLD.phase='aborting' AND OLD.abort_expires_at<=clock_timestamp()))
   AND NEW.phase='aborting' THEN
   IF NEW.abort_coordinator IS NULL OR NEW.abort_coordinator !~ '^[1-9][0-9]{0,19}$'
    OR NEW.abort_coordinator IS NOT DISTINCT FROM OLD.abort_coordinator
    OR NEW.abort_drain IS NULL OR NEW.abort_drain !~ '^[a-f0-9]{64}$'
    OR NEW.abort_expires_at IS NULL OR NEW.abort_expires_at<=clock_timestamp()
    OR NEW.abort_expires_at>clock_timestamp()+interval '10 minutes'
    OR (NEW.drain_evidence,NEW.drain_confirmed_at) IS DISTINCT FROM (OLD.drain_evidence,OLD.drain_confirmed_at)
   THEN RAISE EXCEPTION 'Exact protected abort evidence required'; END IF;
  ELSIF OLD.phase='prepared' AND NEW.phase='ready' THEN
   IF (NEW.abort_coordinator,NEW.abort_drain,NEW.abort_expires_at)
    IS DISTINCT FROM (OLD.abort_coordinator,OLD.abort_drain,OLD.abort_expires_at)
   THEN RAISE EXCEPTION 'Abort binding changed'; END IF;
   -- Only the protected database operator can update this private row.
   -- The evidence must attest provider writer drain after the freeze committed.
   IF OLD.freeze_xid=txid_current() OR OLD.expires_at<=clock_timestamp()
    OR NEW.drain_evidence IS NULL OR NEW.drain_evidence !~ '^[a-f0-9]{64}$'
    OR NEW.drain_confirmed_at IS NOT NULL
   THEN RAISE EXCEPTION 'Post-freeze writer drain evidence required'; END IF;
   NEW.drain_confirmed_at:=clock_timestamp();
  ELSE
   IF (NEW.drain_evidence,NEW.drain_confirmed_at,NEW.abort_coordinator,NEW.abort_drain,NEW.abort_expires_at)
    IS DISTINCT FROM (OLD.drain_evidence,OLD.drain_confirmed_at,OLD.abort_coordinator,OLD.abort_drain,OLD.abort_expires_at)
    OR NOT ((OLD.phase='ready' AND NEW.phase='active')
     OR (OLD.phase='active' AND NEW.phase='verified')
     OR (OLD.phase='verified' AND NEW.phase='retired')
     OR (OLD.phase='aborting' AND NEW.phase='aborted' AND OLD.abort_expires_at>clock_timestamp())
     OR (OLD.phase IN ('prepared','ready','active','verified') AND NEW.phase='held'))
   THEN RAISE EXCEPTION 'Invalid qualification transition'; END IF;
  END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $f$;
CREATE TRIGGER permit_guard BEFORE INSERT OR UPDATE OR DELETE ON hc_media_qual_private.permit
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_permit();
CREATE FUNCTION hc_media_qual_private.guard_storage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hc_media_qual_private.permit; old_j jsonb; new_j jsonb; b text; n text; o text;
BEGIN
 IF TG_OP<>'INSERT' THEN old_j:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN new_j:=to_jsonb(NEW); END IF;
 IF coalesce(old_j->>'bucket_id','') NOT IN ('hoop-dm-media','hoopchat-group-private')
 AND coalesce(new_j->>'bucket_id','') NOT IN ('hoop-dm-media','hoopchat-group-private')
 THEN RETURN NULL; END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Unsupported qualification isolation'; END IF;
 PERFORM pg_advisory_xact_lock_shared(781240,91);
 FOR p IN SELECT * FROM hc_media_qual_private.permit WHERE phase NOT IN ('retired','aborted') LOOP
  IF (old_j IS NOT NULL AND hc_media_qual_private.belongs(old_j->>'bucket_id',old_j->>'name',old_j->>'owner_id',p.owner_id))
  OR (new_j IS NOT NULL AND hc_media_qual_private.belongs(new_j->>'bucket_id',new_j->>'name',new_j->>'owner_id',p.owner_id)) THEN
   IF TG_OP='DELETE' AND p.phase='active' AND p.expires_at>clock_timestamp()
    AND old_j->>'owner_id'=p.owner_id::text AND old_j->>'is_versioned'='false' THEN
    UPDATE hc_media_qual_private.objects SET state='deleted'
     WHERE run_id=p.run_id AND bucket=old_j->>'bucket_id' AND path=old_j->>'name'
      AND id::text=old_j->>'id' AND version=old_j->>'version' AND state='deleting';
    IF FOUND THEN RETURN NULL; END IF;
   END IF;
   IF TG_OP='DELETE' AND p.phase='aborting' AND p.abort_expires_at>clock_timestamp()
    AND old_j->>'owner_id'=p.owner_id::text AND old_j->>'is_versioned'='false'
    AND old_j->>'archived_at' IS NULL AND old_j->>'is_delete_marker'='false'
    AND to_regclass('hc_fixture_private.slots') IS NOT NULL THEN
    -- Only the fixture's durable, exact-version deletion intent can pass.
    DECLARE ok boolean;
    BEGIN
     EXECUTE 'SELECT EXISTS(SELECT FROM hc_fixture_private.slots s JOIN hc_fixture_private.runs r USING(run_id)
      WHERE r.run_id=$1 AND r.fence=$2 AND r.owner_id=$3 AND r.revision=$4 AND r.github_run=$5
       AND r.phase=''rollback'' AND s.state=''deleting'' AND s.bucket=$6 AND s.path=$7
       AND s.object_id=$8 AND s.version=$9)'
      INTO ok USING p.run_id,p.fence,p.owner_id,p.revision,p.github_run,
       old_j->>'bucket_id',old_j->>'name',(old_j->>'id')::uuid,old_j->>'version';
     IF ok THEN RETURN NULL; END IF;
    END;
   END IF;
   RAISE EXCEPTION 'Synthetic media writes are frozen';
  END IF;
 END LOOP;
 RETURN NULL;
END $f$;
CREATE TRIGGER hc_media_qual_storage AFTER INSERT OR UPDATE OR DELETE ON storage.objects
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_storage();
CREATE FUNCTION hc_media_qual_private.guard_attachment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a jsonb; b jsonb; p hc_media_qual_private.permit;
BEGIN
 IF TG_OP<>'INSERT' THEN a:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN b:=to_jsonb(NEW); END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Unsupported qualification isolation'; END IF;
 PERFORM pg_advisory_xact_lock_shared(781240,91);
 FOR p IN SELECT * FROM hc_media_qual_private.permit WHERE phase NOT IN ('retired','aborted') LOOP
  IF p.owner_id::text IN (a->>'sender_id',a->>'owner_id',b->>'sender_id',b->>'owner_id')
   OR hc_media_qual_private.belongs('hoop-dm-media',a->>'storage_path',NULL,p.owner_id)
   OR hc_media_qual_private.belongs('hoop-dm-media',b->>'storage_path',NULL,p.owner_id)
   OR hc_media_qual_private.belongs('hoop-dm-media',a->>'rendition_path',NULL,p.owner_id)
   OR hc_media_qual_private.belongs('hoop-dm-media',b->>'rendition_path',NULL,p.owner_id)
   OR hc_media_qual_private.belongs('hoopchat-group-private',a->>'path',NULL,p.owner_id)
   OR hc_media_qual_private.belongs('hoopchat-group-private',b->>'path',NULL,p.owner_id)
  THEN RAISE EXCEPTION 'Synthetic media references are frozen'; END IF;
 END LOOP;
 RETURN NULL;
END $f$;
CREATE TRIGGER hc_media_qual_dm AFTER INSERT OR UPDATE OR DELETE ON hoop_dm_private.message_attachments
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_attachment();
CREATE TRIGGER hc_media_qual_group AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.media
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_attachment();
-- Freeze the relationship context as well as attachment rows. This prevents a
-- concurrent parent or membership change from changing the proven linkage.
CREATE FUNCTION hc_media_qual_private.guard_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a jsonb; b jsonb; p hc_media_qual_private.permit; u text;
BEGIN
 IF TG_OP<>'INSERT' THEN a:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN b:=to_jsonb(NEW); END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Unsupported qualification isolation'; END IF;
 PERFORM pg_advisory_xact_lock_shared(781240,91);
 FOR p IN SELECT * FROM hc_media_qual_private.permit WHERE phase NOT IN ('retired','aborted') LOOP
  u:=p.owner_id::text;
  IF (TG_TABLE_SCHEMA='hoop_dm_private' AND (
    u IN (a->>'participant_a_id',a->>'participant_b_id',b->>'participant_a_id',b->>'participant_b_id',a->>'sender_id',b->>'sender_id')
    OR EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id::text IN (a->>'conversation_id',b->>'conversation_id')
     AND u IN (c.participant_a_id::text,c.participant_b_id::text))))
   OR (TG_TABLE_SCHEMA='hoopcheck_private_group' AND (
    u IN (a->>'creator_id',b->>'creator_id',a->>'user_id',b->>'user_id',a->>'sender_id',b->>'sender_id')
    OR EXISTS(SELECT FROM hoopcheck_private_group.groups g WHERE
     g.id::text IN (a->>'group_id',b->>'group_id') AND
     (g.creator_id=p.owner_id OR EXISTS(SELECT FROM hoopcheck_private_group.members m
       WHERE m.group_id=g.id AND m.user_id=p.owner_id)))))
  THEN RAISE EXCEPTION 'Synthetic media context is frozen'; END IF;
 END LOOP;
 RETURN NULL;
END $f$;
CREATE TRIGGER hc_media_qual_dm_message AFTER INSERT OR UPDATE OR DELETE ON hoop_dm_private.messages
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_scope();
CREATE TRIGGER hc_media_qual_group_message AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.messages
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_scope();
CREATE TRIGGER hc_media_qual_dm_conversation AFTER INSERT OR UPDATE OR DELETE ON hoop_dm_private.conversations
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_scope();
CREATE TRIGGER hc_media_qual_group_parent AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.groups
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_scope();
CREATE TRIGGER hc_media_qual_group_member AFTER INSERT OR UPDATE OR DELETE ON hoopcheck_private_group.members
FOR EACH ROW EXECUTE FUNCTION hc_media_qual_private.guard_scope();
CREATE FUNCTION hc_media_qual_private.hooks_ok() RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT count(*)=9 FROM pg_trigger t
 WHERE NOT t.tgisinternal AND t.tgenabled IN ('O','A') AND
 ((t.tgtype=29 AND t.tgrelid='storage.objects'::regclass AND t.tgname='hc_media_qual_storage'
   AND t.tgfoid='hc_media_qual_private.guard_storage()'::regprocedure)
 OR (t.tgtype=29 AND t.tgrelid='hoop_dm_private.message_attachments'::regclass AND t.tgname='hc_media_qual_dm'
   AND t.tgfoid='hc_media_qual_private.guard_attachment()'::regprocedure)
 OR (t.tgtype=29 AND t.tgrelid='hoopcheck_private_group.media'::regclass AND t.tgname='hc_media_qual_group'
   AND t.tgfoid='hc_media_qual_private.guard_attachment()'::regprocedure)
 OR (t.tgtype=29 AND t.tgfoid='hc_media_qual_private.guard_scope()'::regprocedure AND
   ((t.tgrelid='hoop_dm_private.messages'::regclass AND t.tgname='hc_media_qual_dm_message')
    OR (t.tgrelid='hoopcheck_private_group.messages'::regclass AND t.tgname='hc_media_qual_group_message')
    OR (t.tgrelid='hoop_dm_private.conversations'::regclass AND t.tgname='hc_media_qual_dm_conversation')
    OR (t.tgrelid='hoopcheck_private_group.groups'::regclass AND t.tgname='hc_media_qual_group_parent')
    OR (t.tgrelid='hoopcheck_private_group.members'::regclass AND t.tgname='hc_media_qual_group_member')))
 OR (t.tgtype=31 AND t.tgrelid='hc_media_qual_private.permit'::regclass AND t.tgname='permit_guard'
   AND t.tgfoid='hc_media_qual_private.guard_permit()'::regprocedure))
$f$;
-- Operator-only abort closure. It never changes a qualification receipt to
-- verified and cannot produce the normal retired/qualified outcome.
CREATE FUNCTION hc_media_qual_private.abort_finish(
 p_run uuid,p_fence uuid,p_revision text,p_github text,p_coordinator text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path='' AS $f$
DECLARE p hc_media_qual_private.permit; ok boolean;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Protected operator required'; END IF;
 PERFORM set_config('lock_timeout','2s',true);
 PERFORM hc_media_qual_private.lock_exclusive();
 SELECT * INTO STRICT p FROM hc_media_qual_private.permit WHERE run_id=p_run AND fence=p_fence
  AND revision=p_revision AND github_run=p_github FOR UPDATE;
 IF p.phase<>'aborting' OR p.abort_coordinator IS DISTINCT FROM p_coordinator
  OR p.abort_expires_at<=clock_timestamp() OR NOT hc_media_qual_private.hooks_ok()
  OR has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE')
  OR to_regclass('hc_fixture_private.slots') IS NULL
 THEN RAISE EXCEPTION 'Exact guarded abort required'; END IF;
 EXECUTE 'SELECT EXISTS(SELECT FROM hc_fixture_private.runs r JOIN hc_fixture_private.accounts a ON a.run_id=r.run_id AND a.fence=r.fence
   AND a.revision=r.revision AND a.github_run=r.github_run AND a.owner_id=r.owner_id
  WHERE r.run_id=$1 AND r.fence=$2 AND r.revision=$3 AND r.github_run=$4 AND r.owner_id=$5
   AND r.phase=''rollback'' AND a.coordinator_run=$6 AND a.coordinator_mode=''recovery'' AND a.coordinator_started)'
  INTO ok USING p_run,p_fence,p_revision,p_github,p.owner_id,p_coordinator;
 IF NOT ok THEN RAISE EXCEPTION 'Bound recovery coordinator required'; END IF;
 EXECUTE 'SELECT NOT EXISTS(SELECT FROM hc_fixture_private.slots WHERE run_id=$1 AND state NOT IN (''pending'',''absent''))
  AND NOT EXISTS(SELECT FROM hc_media_qual_private.objects o LEFT JOIN hc_fixture_private.slots s
   ON s.run_id=o.run_id AND s.bucket=o.bucket AND s.path=o.path AND s.object_id=o.id AND s.version=o.version
   WHERE o.run_id=$1 AND (s.slot IS NULL OR s.state<>''absent''))'
  INTO ok USING p_run;
 IF NOT ok OR EXISTS(SELECT FROM storage.objects s WHERE s.bucket_id IN ('hoop-dm-media','hoopchat-group-private')
  AND hc_media_qual_private.belongs(s.bucket_id,s.name,s.owner_id,p.owner_id))
 THEN RAISE EXCEPTION 'Independent abort absence receipts required'; END IF;
 UPDATE hc_media_qual_private.permit SET phase='aborted' WHERE run_id=p_run;
 RETURN true;
END $f$;
CREATE FUNCTION public.hc_private_media_qual_control(
 p_action text,p_run uuid,p_fence uuid,p_revision text,p_github_run text,
 p_bucket text DEFAULT NULL,p_path text DEFAULT NULL,p_id uuid DEFAULT NULL,p_version text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hc_media_qual_private.permit; o record; j jsonb; n integer; k integer; f text;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 PERFORM hc_media_qual_private.lock_exclusive();
 SELECT * INTO p FROM hc_media_qual_private.permit
 WHERE run_id=p_run AND fence=p_fence AND revision=p_revision AND github_run=p_github_run
 FOR UPDATE;
 IF NOT FOUND OR NOT p.exclusive_confirmed THEN RETURN NULL; END IF;
 -- Close even on failure or expiry. Keep the write fence on any uncertainty.
 -- The definer revokes the temporary RPC grant in the same transaction.
 IF p_action='close' THEN
  IF p.phase NOT IN ('prepared','ready','active','verified') THEN RETURN NULL; END IF;
  IF p.phase='verified' AND hc_media_qual_private.hooks_ok()
   AND NOT EXISTS(SELECT FROM hc_media_qual_private.objects WHERE run_id=p_run AND state<>'verified')
   AND NOT EXISTS(SELECT FROM storage.objects s WHERE s.bucket_id IN ('hoop-dm-media','hoopchat-group-private')
    AND hc_media_qual_private.belongs(s.bucket_id,s.name,s.owner_id,p.owner_id))
  THEN
   UPDATE hc_media_qual_private.permit SET phase='retired' WHERE run_id=p_run;
   j:=jsonb_build_object('closed',true,'retired',true);
  ELSE
   UPDATE hc_media_qual_private.permit SET phase='held' WHERE run_id=p_run;
   j:=jsonb_build_object('closed',true,'retired',false);
  END IF;
  EXECUTE 'REVOKE EXECUTE ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text) FROM service_role';
  RETURN j;
 END IF;
 IF NOT hc_media_qual_private.hooks_ok() THEN RETURN NULL; END IF;
 IF p.expires_at<=clock_timestamp() THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM auth.users WHERE id=p.owner_id
    AND email='hc-private-media-'||p.run_id::text||'@example.test') THEN RETURN NULL; END IF;
 IF p_action='consume' THEN
  IF p.phase<>'ready' OR p.drain_evidence IS NULL OR p.drain_confirmed_at IS NULL
   OR p.drain_confirmed_at<p.frozen_at OR EXISTS(SELECT FROM hc_media_qual_private.objects WHERE run_id=p_run) THEN RETURN NULL; END IF;
  FOR o IN SELECT s.* FROM storage.objects s WHERE s.bucket_id IN ('hoop-dm-media','hoopchat-group-private')
   AND hc_media_qual_private.belongs(s.bucket_id,s.name,s.owner_id,p.owner_id) LOOP
   IF o.owner_id IS DISTINCT FROM p.owner_id::text OR NOT coalesce(hc_media_qual_private.valid_path(o.bucket_id,o.name,p.owner_id),false)
    OR o.id IS NULL OR o.version IS NULL OR (length(o.version)>256 OR o.version !~ '^[A-Za-z0-9._:-]+$')
    OR o.archived_at IS NOT NULL OR o.is_delete_marker IS DISTINCT FROM false OR o.is_versioned IS DISTINCT FROM false
   THEN RAISE EXCEPTION 'Synthetic inventory unavailable'; END IF;
   IF EXISTS(SELECT FROM hoop_dm_private.message_attachments a WHERE
    (a.storage_path=o.name OR a.rendition_path=o.name) AND a.sender_id IS DISTINCT FROM p.owner_id
    AND o.bucket_id='hoop-dm-media')
   OR EXISTS(SELECT FROM hoopcheck_private_group.media a WHERE a.path=o.name AND a.owner_id IS DISTINCT FROM p.owner_id
    AND o.bucket_id='hoopchat-group-private')
   THEN RAISE EXCEPTION 'Foreign media reference'; END IF;
   -- Derive the role from exact, isolated application references.
   f:=hc_media_qual_private.fixture_kind(o.bucket_id,o.name,o.id,o.version,p.owner_id);
   IF f IS NULL THEN RAISE EXCEPTION 'Synthetic attachment proof unavailable'; END IF;
   IF f='linked' THEN f:='attached'; END IF;
   INSERT INTO hc_media_qual_private.objects VALUES(p_run,o.bucket_id,o.name,o.id,o.version,'listed',f);
  END LOOP;
  SELECT count(*),count(DISTINCT bucket) INTO n,k FROM hc_media_qual_private.objects WHERE run_id=p_run;
  IF n<>4 OR k<>2 OR (SELECT count(DISTINCT (bucket,fixture_kind)) FROM hc_media_qual_private.objects WHERE run_id=p_run)<>4
  THEN RAISE EXCEPTION 'Synthetic attachment and orphan inventory incomplete'; END IF;
  UPDATE hc_media_qual_private.permit SET phase='active' WHERE run_id=p_run;
  RETURN jsonb_build_object('project','oibsppyngtbfaitlxlvl','ownerId',p.owner_id,'runId',p.run_id,
   'fence',p.fence,'synthetic',true,'exclusive',true,'scope','private-media-cleanup-only','spendLimit',0);
 END IF;
 IF p.phase<>'active' OR p.drain_evidence IS NULL OR p.drain_confirmed_at IS NULL
  OR p.drain_confirmed_at<p.frozen_at THEN RETURN NULL; END IF;
 IF p_action='assert' THEN
  RETURN jsonb_build_object('current',true,'frozen',true,'writersDrained',true,'exclusive',true);
 ELSIF p_action='inventory' THEN
  SELECT jsonb_agg(jsonb_build_object('bucket',bucket,'path',path,'id',id,'version',version,
   'ownerId',p.owner_id,'runId',p.run_id,'fixtureKind',fixture_kind) ORDER BY bucket,path) INTO j
   FROM hc_media_qual_private.objects WHERE run_id=p_run;
  RETURN jsonb_build_object('complete',true,'includesOrphans',true,'ownerId',p.owner_id,'runId',p.run_id,'objects',j);
 ELSIF p_action IN ('read','prepare','absence') THEN
  SELECT * INTO o FROM hc_media_qual_private.objects WHERE run_id=p_run AND bucket=p_bucket AND path=p_path;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p_action='absence' THEN
   IF o.state<>'deleted' OR (o.id,o.version) IS DISTINCT FROM (p_id,p_version)
    OR EXISTS(SELECT FROM storage.objects s WHERE s.bucket_id=p_bucket AND s.name=p_path)
   THEN RETURN NULL; END IF;
   UPDATE hc_media_qual_private.objects SET state='verified' WHERE run_id=p_run AND bucket=p_bucket AND path=p_path;
   RETURN jsonb_build_object('absent',true,'bucket',p_bucket,'path',p_path,'id',p_id,'version',p_version,'independent',true);
  END IF;
  IF o.state<>'listed' OR NOT EXISTS(SELECT FROM storage.objects s WHERE s.bucket_id=o.bucket AND s.name=o.path
   AND s.id=o.id AND s.version=o.version AND s.owner_id=p.owner_id::text AND s.archived_at IS NULL
   AND s.is_delete_marker IS FALSE AND s.is_versioned IS FALSE)
  THEN RETURN NULL; END IF;
  IF p_action='prepare' THEN
   IF (o.id,o.version) IS DISTINCT FROM (p_id,p_version) THEN RETURN NULL; END IF;
   UPDATE hc_media_qual_private.objects SET state='deleting' WHERE run_id=p_run AND bucket=p_bucket AND path=p_path;
  END IF;
  RETURN jsonb_build_object('bucket',o.bucket,'path',o.path,'id',o.id,'version',o.version,
   'ownerId',p.owner_id,'runId',p.run_id,'fixtureKind',o.fixture_kind);
 ELSIF p_action='verify' THEN
  IF EXISTS(SELECT FROM hc_media_qual_private.objects WHERE run_id=p_run AND state<>'verified')
   OR NOT EXISTS(SELECT FROM hc_media_qual_private.objects WHERE run_id=p_run)
   OR EXISTS(SELECT FROM storage.objects s WHERE s.bucket_id IN ('hoop-dm-media','hoopchat-group-private')
    AND hc_media_qual_private.belongs(s.bucket_id,s.name,s.owner_id,p.owner_id))
  THEN RETURN NULL; END IF;
  UPDATE hc_media_qual_private.permit SET phase='verified' WHERE run_id=p_run;
  RETURN jsonb_build_object('absent',true,'includesOrphans',true,'runId',p.run_id,'ownerId',p.owner_id);
 END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hc_media_qual_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text) TO service_role;
ROLLBACK;

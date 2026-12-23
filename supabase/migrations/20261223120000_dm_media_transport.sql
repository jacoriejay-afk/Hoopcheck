-- DM media transport: photos, video and voice attachments for HoopChat DMs.
-- Install order: AFTER 20261219090000_dm1_basic_direct_messages.sql,
-- 20261220090000_dm_hoopchat_requests_privacy.sql and
-- 20261220090100_dm_hoopchat_message_actions.sql. This migration never edits
-- the earlier DM files; it only adds objects and one body-constraint change
-- (documented below).
--
-- Switch posture: EVERYTHING ships disabled.
--   hoop_dm_private.config.media_enabled       = false (new, this migration)
--   hoop_dm_private.config.media_video_enabled = false (new, this migration)
--   hoop_dm_private.machine_config.enabled     = false (moderation worker)
-- The pre-existing DM master switch (config.enabled) keeps its semantics and
-- value; hoop_dm_private.actor() still enforces it for every send/access RPC.
-- Production application and any flag flip are separate future owner steps.
--
-- DECISION (#2, media-only messages): hoop_dm_private.messages.body carries
-- the DM-1 table CHECK (char_length(body) <= 2000 AND body ~ '[^[:space:]]'),
-- which forbids an empty body at INSERT time. Attachments are inserted in the
-- same transaction AFTER the message row, so a plain "body non-blank OR has
-- attachment" CHECK cannot be evaluated when the message is inserted. The
-- enforceable, deferred-safe rule used here is:
--   * the table CHECK is relaxed to the length bound only (body may be '');
--   * a DEFERRABLE INITIALLY DEFERRED constraint trigger on messages rejects,
--     at COMMIT time, any message whose body is blank AND which has zero
--     attachment rows -- by commit time the attachment rows exist;
--   * the text-only RPC hoop_dm_send keeps its own in-function non-blank
--     validation (22023), so the legacy path can never create a blank body;
--   * hoop_dm_send_media (below) requires >= 1 attachment when the body is
--     blank, and the deferred trigger is the backstop for every other writer.
-- Direct table writes are not a bypass: hoop_dm_private is revoked from all
-- client roles and every table in it has RLS enabled with no client policies.
--
-- DECISION (#8, deletion wiring): the account-deletion orchestrator dispatches
-- numbered worker steps (hoopcheck_deletion_private.worker_state.next_step),
-- not a self-service registry table this migration can safely append to
-- without rewriting applied deletion migrations. This migration therefore
-- ships the provider function hoop_dm_private.purge_account_media(uuid)
-- (service_role-executable wrapper:
-- hoop_dm_private.deletion_media_cleanup(uuid)) in exactly the shape the
-- Reel cleanup bridge consumes (owner-scoped, returns the exact storage
-- paths to delete, rows removed in the same transaction), plus a
-- registration candidate note in the PR body. No applied migration is
-- rewritten and no orchestrator step number is claimed here.
BEGIN;

-- 3. Config: media switches, both default OFF --------------------------------
ALTER TABLE hoop_dm_private.config
  ADD COLUMN IF NOT EXISTS media_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS media_video_enabled boolean NOT NULL DEFAULT false;

-- 1. Attachment rows ----------------------------------------------------------
CREATE TABLE hoop_dm_private.message_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('photo','video','voice')),
  storage_path text NOT NULL UNIQUE,
  rendition_path text,
  duration_seconds numeric CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  width int CHECK (width IS NULL OR width > 0),
  height int CHECK (height IS NULL OR height > 0),
  size_bytes bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
  moderation_state text NOT NULL DEFAULT 'pending'
    CHECK (moderation_state IN ('pending','clean','held','rejected')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (kind <> 'voice' OR duration_seconds IS NULL OR duration_seconds <= 300),
  CHECK (rendition_path IS NULL OR rendition_path <> storage_path)
);
CREATE INDEX dm_attachments_conversation
  ON hoop_dm_private.message_attachments(conversation_id, created_at);
CREATE INDEX dm_attachments_message
  ON hoop_dm_private.message_attachments(message_id);
ALTER TABLE hoop_dm_private.message_attachments ENABLE ROW LEVEL SECURITY;

-- 2. Media-only messages: relax the body CHECK + deferred backstop ------------
ALTER TABLE hoop_dm_private.messages
  DROP CONSTRAINT IF EXISTS messages_body_check;
-- The DM-1 constraint was created inline (unnamed in source); drop by the
-- name Postgres assigned if it differs, via a catalog lookup.
DO $drop$
DECLARE cname text;
BEGIN
 SELECT con.conname INTO cname
 FROM pg_constraint con
 JOIN pg_class rel ON rel.oid = con.conrelid
 JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
 WHERE nsp.nspname = 'hoop_dm_private' AND rel.relname = 'messages'
   AND con.contype = 'c'
   AND pg_get_constraintdef(con.oid) LIKE '%[^[:space:]]%';
 IF cname IS NOT NULL THEN
  EXECUTE format('ALTER TABLE hoop_dm_private.messages DROP CONSTRAINT %I', cname);
 END IF;
END $drop$;
ALTER TABLE hoop_dm_private.messages
  ADD CONSTRAINT messages_body_length_check CHECK (char_length(body) <= 2000);

CREATE FUNCTION hoop_dm_private.assert_message_content()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF NEW.body !~ '[^[:space:]]'
    AND NOT EXISTS (SELECT FROM hoop_dm_private.message_attachments a
                    WHERE a.message_id = NEW.id) THEN
  RAISE EXCEPTION 'Direct message requires text or an attachment'
   USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER messages_require_content
 AFTER INSERT OR UPDATE OF body ON hoop_dm_private.messages
 DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.assert_message_content();

-- 4. Helpers for storage policies (SECURITY DEFINER, revoked from clients) ----
-- Path grammar: <conversation_id>/<sender_id>/<attachment_id>/<file name>
CREATE FUNCTION hoop_dm_private.media_path_parts(p_name text)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path='' AS $f$
 SELECT string_to_array(p_name, '/')
$f$;

CREATE FUNCTION hoop_dm_private.media_upload_ok(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE parts text[] := hoop_dm_private.media_path_parts(p_name); a uuid := auth.uid();
BEGIN
 IF a IS NULL OR array_length(parts, 1) IS DISTINCT FROM 4 THEN RETURN false; END IF;
 -- The uploader must be the sender segment and a conversation participant.
 RETURN parts[2] = a::text
  AND EXISTS (SELECT FROM hoop_dm_private.conversations c
              WHERE c.id = parts[1]::uuid
                AND a IN (c.participant_a_id, c.participant_b_id))
  AND NOT EXISTS (SELECT FROM hoop_dm_private.conversations c
              WHERE c.id = parts[1]::uuid
                AND hoop_dm_private.blocked(c.participant_a_id, c.participant_b_id));
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $f$;

CREATE FUNCTION hoop_dm_private.media_read_ok(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE parts text[] := hoop_dm_private.media_path_parts(p_name); a uuid := auth.uid();
BEGIN
 IF a IS NULL OR array_length(parts, 1) IS DISTINCT FROM 4 THEN RETURN false; END IF;
 RETURN EXISTS (
  SELECT FROM hoop_dm_private.message_attachments att
  JOIN hoop_dm_private.conversations c ON c.id = att.conversation_id
  WHERE (att.storage_path = p_name OR att.rendition_path = p_name)
    AND att.moderation_state = 'clean'
    AND a IN (c.participant_a_id, c.participant_b_id)
    AND NOT hoop_dm_private.blocked(c.participant_a_id, c.participant_b_id));
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $f$;

CREATE FUNCTION hoop_dm_private.media_delete_ok(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE parts text[] := hoop_dm_private.media_path_parts(p_name); a uuid := auth.uid();
BEGIN
 IF a IS NULL OR array_length(parts, 1) IS DISTINCT FROM 4 THEN RETURN false; END IF;
 RETURN parts[2] = a::text
  AND EXISTS (SELECT FROM hoop_dm_private.conversations c
              WHERE c.id = parts[1]::uuid
                AND a IN (c.participant_a_id, c.participant_b_id));
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $f$;

-- 4. Private bucket + storage.objects policies --------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('hoop-dm-media', 'hoop-dm-media', false, 104857600,
  array['image/jpeg','image/png','image/webp','video/mp4','video/webm',
        'video/quicktime','audio/mpeg','audio/mp4','audio/aac','audio/ogg',
        'audio/webm']::text[])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

DROP POLICY IF EXISTS hoop_dm_media_insert ON storage.objects;
CREATE POLICY hoop_dm_media_insert ON storage.objects
 FOR INSERT TO authenticated
 WITH CHECK (bucket_id = 'hoop-dm-media'
   AND hoop_dm_private.media_upload_ok(name));
DROP POLICY IF EXISTS hoop_dm_media_select ON storage.objects;
CREATE POLICY hoop_dm_media_select ON storage.objects
 FOR SELECT TO authenticated
 USING (bucket_id = 'hoop-dm-media'
   AND hoop_dm_private.media_read_ok(name));
DROP POLICY IF EXISTS hoop_dm_media_delete ON storage.objects;
CREATE POLICY hoop_dm_media_delete ON storage.objects
 FOR DELETE TO authenticated
 USING (bucket_id = 'hoop-dm-media'
   AND hoop_dm_private.media_delete_ok(name));
-- Deliberately no UPDATE policy and no anon policy on this bucket.

-- 5. Send path with attachments ------------------------------------------------
-- Mirrors the 4-arg hoop_dm_send: actor() (DM switch + session + MFA +
-- member_ok), peer(), pair lock, pending-conversation rule, rate caps and
-- idempotency on the caller-supplied message id. Attachment descriptors are
-- a jsonb array of objects:
--   {"id": uuid, "kind": "photo|video|voice", "storage_path": text,
--    "rendition_path": text|null, "duration_seconds": number|null,
--    "width": int|null, "height": int|null, "size_bytes": int|null}
-- The storage object itself is uploaded by the client to the private bucket
-- under the enforced path grammar before/after this call; the row is the
-- transport record and starts moderation_state='pending'.
CREATE FUNCTION public.hoop_dm_send_media(p_conversation_id uuid,
 p_message_id uuid, p_body text, p_reply_to_id uuid,
 p_attachments jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid := hoop_dm_private.actor(); b uuid; msg hoop_dm_private.messages;
 moment timestamptz; caps hoop_dm_private.config; st text; starter uuid;
 att jsonb; n_att int; att_id uuid; att_kind text; att_path text;
 att_rend text; att_dur numeric; att_w int; att_h int; att_size bigint;
 expected_prefix text; media_on boolean; video_on boolean;
 burst int; hourly int;
BEGIN
 SELECT media_enabled, media_video_enabled INTO media_on, video_on
 FROM hoop_dm_private.config WHERE singleton;
 IF NOT coalesce(media_on, false) THEN
  RAISE EXCEPTION 'Direct message media is disabled' USING ERRCODE = '42501';
 END IF;
 b := hoop_dm_private.peer(p_conversation_id, a);
 PERFORM hoop_dm_private.pair_lock(a, b);
 PERFORM hoop_dm_private.actor();
 b := hoop_dm_private.peer(p_conversation_id, a);
 SELECT status, started_by INTO st, starter
 FROM hoop_dm_private.conversations WHERE id = p_conversation_id;
 IF st = 'pending' AND a <> starter THEN
  RAISE EXCEPTION 'Conversation not accepted yet' USING ERRCODE = '42501'; END IF;
 IF NOT EXISTS (SELECT FROM public.profiles
                WHERE id = a AND moderation_status = 'normal') THEN
  RAISE EXCEPTION 'Direct message sending restricted' USING ERRCODE = '42501';
 END IF;
 IF p_message_id IS NULL OR p_body IS NULL OR char_length(p_body) > 2000 THEN
  RAISE EXCEPTION 'Invalid direct message' USING ERRCODE = '22023'; END IF;
 IF p_attachments IS NULL OR jsonb_typeof(p_attachments) <> 'array'
    OR jsonb_array_length(p_attachments) NOT BETWEEN 1 AND 10 THEN
  RAISE EXCEPTION 'Invalid attachment set' USING ERRCODE = '22023'; END IF;
 n_att := jsonb_array_length(p_attachments);
 IF p_body !~ '[^[:space:]]' AND n_att = 0 THEN
  RAISE EXCEPTION 'Invalid direct message' USING ERRCODE = '22023'; END IF;
 IF p_reply_to_id IS NOT NULL AND NOT EXISTS (
   SELECT FROM hoop_dm_private.messages
   WHERE id = p_reply_to_id AND conversation_id = p_conversation_id) THEN
  RAISE EXCEPTION 'Invalid reply target' USING ERRCODE = '22023'; END IF;
 -- Validate every descriptor before any write.
 FOR att IN SELECT value FROM jsonb_array_elements(p_attachments) LOOP
  att_id := (att ->> 'id')::uuid;
  att_kind := att ->> 'kind';
  att_path := att ->> 'storage_path';
  att_rend := att ->> 'rendition_path';
  att_dur := (att ->> 'duration_seconds')::numeric;
  att_w := (att ->> 'width')::int;
  att_h := (att ->> 'height')::int;
  att_size := (att ->> 'size_bytes')::bigint;
  IF att_id IS NULL OR att_kind NOT IN ('photo','video','voice')
     OR att_path IS NULL THEN
   RAISE EXCEPTION 'Invalid attachment' USING ERRCODE = '22023'; END IF;
  expected_prefix := p_conversation_id::text || '/' || a::text || '/'
                     || att_id::text || '/';
  IF att_path NOT LIKE expected_prefix || '%'
     OR att_path LIKE '%..%' OR att_path LIKE '%\%' THEN
   RAISE EXCEPTION 'Invalid attachment path' USING ERRCODE = '22023'; END IF;
  IF att_rend IS NOT NULL AND (att_rend NOT LIKE expected_prefix || '%'
     OR att_rend LIKE '%..%' OR att_rend = att_path) THEN
   RAISE EXCEPTION 'Invalid rendition path' USING ERRCODE = '22023'; END IF;
  IF att_kind = 'video' AND NOT coalesce(video_on, false) THEN
   RAISE EXCEPTION 'Direct message video is disabled' USING ERRCODE = '42501';
  END IF;
  IF att_kind = 'voice' AND att_dur IS NOT NULL AND att_dur > 300 THEN
   RAISE EXCEPTION 'Voice message exceeds 300 seconds' USING ERRCODE = '22023';
  END IF;
  IF att_kind = 'photo' AND att_rend IS NOT NULL
     AND (att_w IS NULL OR att_h IS NULL OR greatest(att_w, att_h) > 2048) THEN
   RAISE EXCEPTION 'Photo rendition exceeds 2048px long edge'
    USING ERRCODE = '22023'; END IF;
 END LOOP;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text, 92163));
 SELECT * INTO msg FROM hoop_dm_private.messages WHERE id = p_message_id;
 IF FOUND THEN
  -- Idempotent replay: the stored attachment descriptor set must match.
  IF msg.conversation_id <> p_conversation_id OR msg.sender_id <> a
     OR msg.body <> p_body OR msg.reply_to_id IS DISTINCT FROM p_reply_to_id
     OR (SELECT count(*) FROM hoop_dm_private.message_attachments x
         WHERE x.message_id = msg.id) <> n_att
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_attachments) AS e(v)
         WHERE NOT EXISTS (
           SELECT FROM hoop_dm_private.message_attachments x
           WHERE x.message_id = msg.id AND x.id = (e.v ->> 'id')::uuid
             AND x.storage_path = e.v ->> 'storage_path'
             AND x.kind = e.v ->> 'kind')) THEN
   RAISE EXCEPTION 'Invalid direct message identifier' USING ERRCODE = '22023';
  END IF;
 ELSE
  SELECT send_burst, send_hour INTO burst, hourly
  FROM hoop_dm_private.config WHERE singleton;
  moment := clock_timestamp();
  IF (SELECT count(*) FROM hoop_dm_private.messages
      WHERE sender_id = a AND created_at > moment - interval '15 seconds')
       >= burst
  OR (SELECT count(*) FROM hoop_dm_private.messages
      WHERE sender_id = a AND created_at > moment - interval '1 hour')
       >= hourly THEN
   RAISE EXCEPTION 'Direct message sending rate limit reached'
    USING ERRCODE = '54000'; END IF;
  INSERT INTO hoop_dm_private.messages(id, conversation_id, sender_id, body,
    created_at, reply_to_id)
  VALUES (p_message_id, p_conversation_id, a, p_body, moment, p_reply_to_id)
  RETURNING * INTO msg;
  FOR att IN SELECT value FROM jsonb_array_elements(p_attachments) LOOP
   INSERT INTO hoop_dm_private.message_attachments(
     id, message_id, conversation_id, sender_id, kind, storage_path,
     rendition_path, duration_seconds, width, height, size_bytes)
   VALUES ((att ->> 'id')::uuid, msg.id, p_conversation_id, a,
     att ->> 'kind', att ->> 'storage_path', att ->> 'rendition_path',
     (att ->> 'duration_seconds')::numeric, (att ->> 'width')::int,
     (att ->> 'height')::int, (att ->> 'size_bytes')::bigint);
  END LOOP;
  UPDATE hoop_dm_private.conversations
  SET last_message_at = msg.created_at,
      last_message_preview = CASE WHEN msg.body ~ '[^[:space:]]'
        THEN left(msg.body, 120) ELSE '[media]' END,
      last_message_sender_id = a
  WHERE id = p_conversation_id;
  IF st = 'pending' AND a = starter THEN
   UPDATE hoop_dm_private.participant_state SET declined_at = NULL
   WHERE conversation_id = p_conversation_id AND member_id = b;
  END IF;
  PERFORM hoop_dm_private.signal(p_conversation_id, least(a, b));
  PERFORM hoop_dm_private.signal(p_conversation_id, greatest(a, b));
 END IF;
 RETURN to_jsonb(msg) - 'read_at';
END $f$;

-- 6. Signed delivery: path-only access RPC --------------------------------------
-- Re-checks at call time: participant (peer() also enforces member_ok and no
-- block in either direction), conversation still exists, attachment is
-- moderation_state='clean'. Returns storage paths only -- the client mints
-- the actual short-TTL signed URL from the returned path. Never returns URLs.
CREATE FUNCTION public.hoop_dm_media_access(p_attachment_id uuid)
RETURNS TABLE(storage_path text, rendition_path text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid := hoop_dm_private.actor(); att hoop_dm_private.message_attachments;
BEGIN
 SELECT * INTO att FROM hoop_dm_private.message_attachments
 WHERE id = p_attachment_id;
 IF att.id IS NULL THEN
  RAISE EXCEPTION 'Attachment unavailable' USING ERRCODE = '42501'; END IF;
 PERFORM hoop_dm_private.peer(att.conversation_id, a);
 IF att.moderation_state <> 'clean' THEN
  RAISE EXCEPTION 'Attachment unavailable' USING ERRCODE = '42501'; END IF;
 RETURN QUERY SELECT att.storage_path, att.rendition_path;
END $f$;

-- 7. Machine moderation: claim / finish (mirrors the Story pattern) ------------
-- hoopcheck_story_inspection uses a dedicated NOLOGIN machine role, a
-- singleton machine_config that ships disabled, a scans table whose claim is
-- a single fenced reservation, and functions that return NULL/false when the
-- caller's role is not the machine role. The DM pair below mirrors that
-- shape exactly, scoped to message_attachments.
DO $role$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'hoopcheck_dm_machine_moderator') THEN
  CREATE ROLE hoopcheck_dm_machine_moderator
   NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
 END IF;
END $role$;

CREATE TABLE hoop_dm_private.machine_config (
  singleton boolean PRIMARY KEY CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoop_dm_private.machine_config VALUES (true, false);
ALTER TABLE hoop_dm_private.machine_config ENABLE ROW LEVEL SECURITY;

CREATE TABLE hoop_dm_private.machine_scans (
  attachment_id uuid PRIMARY KEY
    REFERENCES hoop_dm_private.message_attachments(id) ON DELETE CASCADE,
  scan_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  storage_path text NOT NULL,
  claimed_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  decision text NOT NULL DEFAULT 'claimed'
    CHECK (decision IN ('claimed','clean','held','rejected')),
  evidence_sha256 text CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  finished_at timestamptz,
  CHECK ((decision = 'claimed' AND evidence_sha256 IS NULL AND finished_at IS NULL)
      OR (decision <> 'claimed' AND evidence_sha256 IS NOT NULL AND finished_at IS NOT NULL)),
  CHECK (expires_at > claimed_at)
);
ALTER TABLE hoop_dm_private.machine_scans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.machine_config, hoop_dm_private.machine_scans
 FROM public, anon, authenticated, service_role, hoopcheck_dm_machine_moderator;
GRANT USAGE ON SCHEMA hoop_dm_private TO hoopcheck_dm_machine_moderator;

CREATE FUNCTION hoop_dm_private.claim_dm_media_scan(p_attachment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE att hoop_dm_private.message_attachments;
 s hoop_dm_private.machine_scans; now_at timestamptz;
BEGIN
 IF current_setting('role', true) IS DISTINCT FROM 'hoopcheck_dm_machine_moderator'
 THEN RETURN NULL; END IF;
 PERFORM FROM hoop_dm_private.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','disabled'); END IF;
 SELECT * INTO att FROM hoop_dm_private.message_attachments
 WHERE id = p_attachment_id AND moderation_state = 'pending' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 now_at := clock_timestamp();
 INSERT INTO hoop_dm_private.machine_scans(attachment_id, storage_path, claimed_at, expires_at)
 VALUES (att.id, att.storage_path, now_at, now_at + interval '5 minutes')
 ON CONFLICT (attachment_id) DO NOTHING RETURNING * INTO s;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','held'); END IF;
 RETURN jsonb_build_object('state','claimed','attachment_id',att.id,
  'scan_id',s.scan_id,'kind',att.kind,'storage_path',att.storage_path,
  'rendition_path',att.rendition_path,'size_bytes',att.size_bytes,
  'duration_seconds',att.duration_seconds,'expires_at',s.expires_at);
END $f$;

CREATE FUNCTION hoop_dm_private.finish_dm_media_scan(p_attachment_id uuid,
 p_scan_id uuid, p_evidence_sha256 text, p_decision text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE s hoop_dm_private.machine_scans;
BEGIN
 IF current_setting('role', true) IS DISTINCT FROM 'hoopcheck_dm_machine_moderator'
 OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[a-f0-9]{64}$'
 OR p_decision IS NULL OR p_decision NOT IN ('clean','held','rejected')
 THEN RETURN false; END IF;
 PERFORM FROM hoop_dm_private.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO s FROM hoop_dm_private.machine_scans
 WHERE attachment_id = p_attachment_id AND scan_id = p_scan_id
   AND decision = 'claimed' FOR UPDATE;
 IF NOT FOUND OR s.expires_at <= clock_timestamp() THEN RETURN false; END IF;
 UPDATE hoop_dm_private.machine_scans
 SET decision = p_decision, evidence_sha256 = p_evidence_sha256,
     finished_at = clock_timestamp()
 WHERE attachment_id = p_attachment_id AND scan_id = p_scan_id
   AND decision = 'claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 -- held / rejected media is never accessible: hoop_dm_media_access and the
 -- storage SELECT policy both require moderation_state = 'clean'.
 UPDATE hoop_dm_private.message_attachments
 SET moderation_state = p_decision WHERE id = p_attachment_id;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.claim_dm_media_scan(uuid),
 hoop_dm_private.finish_dm_media_scan(uuid, uuid, text, text)
 FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION hoop_dm_private.claim_dm_media_scan(uuid),
 hoop_dm_private.finish_dm_media_scan(uuid, uuid, text, text)
 TO hoopcheck_dm_machine_moderator;

-- 8. Exact cleanup ---------------------------------------------------------------
-- Rows are deleted in the same transaction; the returned paths are the exact
-- receipt the caller/worker uses to delete the storage objects (mirrors the
-- Reel cleanup receipt pattern: DB first, provider/storage deletion driven
-- by the returned list, nothing else is touched).
CREATE FUNCTION hoop_dm_private.purge_conversation_media(p_conversation_id uuid)
RETURNS TABLE(storage_path text) LANGUAGE plpgsql SET search_path='' AS $f$
#variable_conflict use_column
BEGIN
 RETURN QUERY
 WITH gone AS (
  DELETE FROM hoop_dm_private.message_attachments
  WHERE conversation_id = p_conversation_id
  RETURNING storage_path, rendition_path)
 SELECT g.storage_path FROM gone g
 UNION ALL
 SELECT g.rendition_path FROM gone g WHERE g.rendition_path IS NOT NULL;
END $f$;

CREATE FUNCTION hoop_dm_private.purge_account_media(p_user_id uuid)
RETURNS TABLE(storage_path text) LANGUAGE plpgsql SET search_path='' AS $f$
#variable_conflict use_column
BEGIN
 RETURN QUERY
 WITH gone AS (
  DELETE FROM hoop_dm_private.message_attachments
  WHERE sender_id = p_user_id
  RETURNING storage_path, rendition_path)
 SELECT g.storage_path FROM gone g
 UNION ALL
 SELECT g.rendition_path FROM gone g WHERE g.rendition_path IS NOT NULL;
END $f$;

-- Account-deletion provider (see DECISION #8 in the header): owner-scoped,
-- service_role only, returns the exact authored storage paths.
CREATE FUNCTION hoop_dm_private.deletion_media_cleanup(p_owner uuid)
RETURNS SETOF text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF auth.jwt() ->> 'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL THEN
  RAISE EXCEPTION 'Deletion DM media cleanup scope unavailable'
   USING ERRCODE = '42501'; END IF;
 RETURN QUERY SELECT p.storage_path
 FROM hoop_dm_private.purge_account_media(p_owner) p;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.deletion_media_cleanup(uuid)
 FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION hoop_dm_private.deletion_media_cleanup(uuid)
 TO service_role;

-- Message-level delete: for-me hides only (no storage paths); for-everyone
-- (sender only) deletes the message, cascades its attachment rows, and
-- returns the exact storage paths for the caller/worker to remove.
CREATE FUNCTION public.hoop_dm_delete_message(p_message_id uuid,
 p_for_everyone boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid := hoop_dm_private.actor(); cid uuid; sender uuid;
 paths text[];
BEGIN
 SELECT m.conversation_id, m.sender_id INTO cid, sender
 FROM hoop_dm_private.messages m WHERE m.id = p_message_id;
 IF cid IS NULL THEN
  RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = '42501'; END IF;
 PERFORM hoop_dm_private.peer(cid, a, true);
 IF NOT p_for_everyone THEN
  INSERT INTO hoop_dm_private.message_hidden(message_id, member_id)
  VALUES (p_message_id, a) ON CONFLICT (message_id, member_id) DO NOTHING;
  RETURN jsonb_build_object('deleted_for','me','storage_paths','[]'::jsonb);
 END IF;
 IF sender <> a THEN
  RAISE EXCEPTION 'Only the sender can delete for everyone'
   USING ERRCODE = '42501'; END IF;
 SELECT coalesce(array_agg(p), '{}') INTO paths FROM (
  SELECT storage_path AS p FROM hoop_dm_private.message_attachments
   WHERE message_id = p_message_id
  UNION ALL
  SELECT rendition_path FROM hoop_dm_private.message_attachments
   WHERE message_id = p_message_id AND rendition_path IS NOT NULL) q;
 DELETE FROM hoop_dm_private.messages WHERE id = p_message_id;
 RETURN jsonb_build_object('deleted_for','everyone',
  'storage_paths', to_jsonb(paths));
END $f$;

-- 9. Realtime typing authorization ------------------------------------------------
-- Guarded: on a plain-Postgres rehearsal without the realtime schema this
-- section is a no-op; on Supabase it installs participant-only policies for
-- the private broadcast topics 'hoop-dm-typing:<conversation_id>'.
CREATE FUNCTION hoop_dm_private.typing_channel_ok(p_topic text, p_write boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid := auth.uid(); cid uuid; b uuid; ep record;
BEGIN
 IF a IS NULL OR p_topic NOT LIKE 'hoop-dm-typing:%' THEN RETURN false; END IF;
 BEGIN
  cid := split_part(p_topic, ':', 2)::uuid;
 EXCEPTION WHEN invalid_text_representation THEN RETURN false;
 END;
 SELECT CASE WHEN c.participant_a_id = a THEN c.participant_b_id
             ELSE c.participant_a_id END INTO b
 FROM hoop_dm_private.conversations c
 WHERE c.id = cid AND a IN (c.participant_a_id, c.participant_b_id);
 IF b IS NULL OR hoop_dm_private.blocked(a, b) THEN RETURN false; END IF;
 -- Writing a typing event requires the WRITER's typing_visible; reading one
 -- requires the PEER's typing_visible (the peer must have opted to share).
 SELECT * INTO ep FROM hoop_dm_private.effective_privacy(
   CASE WHEN p_write THEN a ELSE b END);
 RETURN coalesce(ep.typing_visible, false);
END $f$;

DO $realtime$
DECLARE rls_on boolean;
BEGIN
 IF to_regclass('realtime.messages') IS NOT NULL THEN
  -- On Supabase, realtime.messages is owned by supabase_realtime_admin and
  -- already has RLS enabled; the ALTER below requires table ownership and
  -- fails 42501 there. Only enable RLS when it is currently disabled.
  SELECT relrowsecurity INTO rls_on FROM pg_class
   WHERE oid = 'realtime.messages'::regclass;
  IF NOT coalesce(rls_on, false) THEN
   EXECUTE 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_policies
                 WHERE schemaname = 'realtime'
                   AND tablename = 'messages'
                   AND policyname = 'hoop_dm_typing_insert') THEN
   EXECUTE $p$
    CREATE POLICY hoop_dm_typing_insert ON realtime.messages
     FOR INSERT TO authenticated
     WITH CHECK (extension = 'broadcast'
       AND hoop_dm_private.typing_channel_ok(topic, true))
   $p$;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_policies
                 WHERE schemaname = 'realtime'
                   AND tablename = 'messages'
                   AND policyname = 'hoop_dm_typing_select') THEN
   EXECUTE $p$
    CREATE POLICY hoop_dm_typing_select ON realtime.messages
     FOR SELECT TO authenticated
     USING (extension = 'broadcast'
       AND hoop_dm_private.typing_channel_ok(topic, false))
   $p$;
  END IF;
 END IF;
END $realtime$;

-- 10. Presence ----------------------------------------------------------------------
-- Recording is unconditional (any authenticated caller may stamp their own
-- row); visibility stays gated at READ time by public.hoop_dm_peer_state,
-- which only surfaces profiles.last_seen_at when the peer's effective
-- presence_visible is true (verified against 20261220090000 §13: `ls` stays
-- NULL unless ep.presence_visible). Server-side throttle: a touch within
-- 30 seconds of the stored value is a no-op. Returns true when a write ran.
CREATE FUNCTION public.hoop_dm_touch_presence()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid := auth.uid(); ls timestamptz;
BEGIN
 IF a IS NULL THEN
  RAISE EXCEPTION 'Presence unavailable' USING ERRCODE = '42501'; END IF;
 SELECT last_seen_at INTO ls FROM public.profiles WHERE id = a;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Presence unavailable' USING ERRCODE = '42501'; END IF;
 IF ls IS NOT NULL AND ls > clock_timestamp() - interval '30 seconds' THEN
  RETURN false;
 END IF;
 UPDATE public.profiles SET last_seen_at = clock_timestamp() WHERE id = a;
 RETURN true;
END $f$;

-- Permissions (DM-1 posture) ---------------------------------------------------------
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoop_dm_private
 FROM public, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA hoop_dm_private
 FROM public, anon, authenticated, service_role;
-- Re-grant the machine moderation pair to its role (revoked just above).
GRANT EXECUTE ON FUNCTION hoop_dm_private.claim_dm_media_scan(uuid),
 hoop_dm_private.finish_dm_media_scan(uuid, uuid, text, text)
 TO hoopcheck_dm_machine_moderator;
GRANT EXECUTE ON FUNCTION hoop_dm_private.deletion_media_cleanup(uuid)
 TO service_role;
DO $permissions$
DECLARE f regprocedure;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'public.hoop_dm_send_media(uuid,uuid,text,uuid,jsonb)'::regprocedure,
  'public.hoop_dm_media_access(uuid)'::regprocedure,
  'public.hoop_dm_delete_message(uuid,boolean)'::regprocedure,
  'public.hoop_dm_touch_presence()'::regprocedure
 ] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public,anon,authenticated,service_role', f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
 END LOOP;
END $permissions$;
-- The storage.objects and realtime.messages policies evaluate these
-- SECURITY DEFINER helpers as the calling role, so authenticated needs
-- EXECUTE on exactly these boolean helpers (they expose nothing but a
-- yes/no for auth.uid() and take no user-controlled identity input).
GRANT EXECUTE ON FUNCTION hoop_dm_private.media_upload_ok(text),
 hoop_dm_private.media_read_ok(text),
 hoop_dm_private.media_delete_ok(text),
 hoop_dm_private.typing_channel_ok(text, boolean)
 TO authenticated;
COMMIT;

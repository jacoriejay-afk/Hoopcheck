-- REVIEW ONLY; no shared DB execution authorized. All metadata-only. No URLs.
-- Exact live baseline hashes from production read-only catalog 2026-12-23.
-- Run rollback fixture first and compare actual role/ACL/default/owner, never blindly reapply.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
DECLARE x record; n int;
BEGIN
 FOR x IN SELECT * FROM (VALUES
 ('public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid)'::regprocedure,ARRAY['a5666aad369718bb6ab6b553e0332163','d51185ead6076417f986fd885fa6e373'],'s'::"char",'TABLE(id uuid, conversation_id uuid, sender_id uuid, body text, created_at timestamp with time zone, reply_to_id uuid, check_count bigint, checked_by_me boolean)'),
 ('public.hoop_dm_send_media(uuid,uuid,text,uuid,jsonb)'::regprocedure,ARRAY['df3638acf9941ca190dee71367f4245e'],'v'::"char",'jsonb'),
 ('public.hoop_dm_media_access(uuid)'::regprocedure,ARRAY['101c0fcc461e46f28a2ce338872ba032'],'s'::"char",'TABLE(storage_path text, rendition_path text)')) AS v(id,hashes,vol,result_type)
 LOOP
 SELECT count(*) INTO n FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
 WHERE p.oid=x.id AND md5(p.prosrc)=ANY(x.hashes) AND pg_get_function_result(p.oid)=x.result_type AND p.prosecdef AND p.provolatile=x.vol AND r.rolname='postgres'
 AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}';
 IF n<>1 THEN RAISE EXCEPTION 'DM live parity guard failed'; END IF;
 END LOOP;
 IF EXISTS (SELECT FROM pg_depend d WHERE d.refclassid='pg_proc'::regclass
 AND d.refobjid='public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid)'::regprocedure AND d.deptype='n') THEN
 RAISE EXCEPTION 'DM history dependency guard failed'; END IF;
 IF NOT EXISTS (
 SELECT FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
 WHERE p.oid='hoop_dm_private.assert_message_content()'::regprocedure AND r.rolname='postgres'
 AND md5(p.prosrc)='66a88c3e22f0fca95fca3b9d041ad5d7' AND NOT p.prosecdef
 AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}'
 AND pg_get_function_result(p.oid)='trigger'
 ) OR (SELECT count(*) FROM pg_trigger t WHERE t.tgfoid='hoop_dm_private.assert_message_content()'::regprocedure)<>1
 OR NOT EXISTS (SELECT FROM pg_trigger t WHERE t.tgfoid='hoop_dm_private.assert_message_content()'::regprocedure
 AND t.tgrelid='hoop_dm_private.messages'::regclass AND t.tgname='messages_require_content'
 AND t.tgenabled='O' AND t.tgdeferrable AND t.tginitdeferred
 AND pg_get_triggerdef(t.oid)='CREATE CONSTRAINT TRIGGER messages_require_content AFTER INSERT OR UPDATE OF body ON hoop_dm_private.messages DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.assert_message_content()')
 OR has_schema_privilege('authenticated','hoop_dm_private','USAGE')
 OR has_table_privilege('authenticated','hoop_dm_private.message_attachments','SELECT')
 THEN RAISE EXCEPTION 'DM deferred invariant baseline guard failed'; END IF;
END $guard$;
-- Only the private deferred invariant must execute under its existing owner at transaction commit.
-- The definer send RPC already returned when the trigger fires. No new grants to callers.
CREATE OR REPLACE FUNCTION hoop_dm_private.assert_message_content()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID <> 'hoop_dm_private.messages'::regclass OR TG_OP NOT IN ('INSERT','UPDATE') THEN
  RAISE EXCEPTION 'Invalid direct message content trigger' USING ERRCODE='23514';
 END IF;
 IF NEW.body !~ '[^[:space:]]'
    AND NOT EXISTS (SELECT FROM hoop_dm_private.message_attachments a
                    WHERE a.message_id = NEW.id) THEN
  RAISE EXCEPTION 'Direct message requires text or an attachment'
   USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.assert_message_content() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.hoop_dm_send_media(p_conversation_id uuid,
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
 -- Reject repeated IDs and any repeated object address before the replay check.
 IF (SELECT count(DISTINCT (e.v->>'id')::uuid) FROM jsonb_array_elements(p_attachments) e(v)) <> n_att
 OR EXISTS (
   SELECT 1 FROM (
     SELECT e.v->>'storage_path' AS path FROM jsonb_array_elements(p_attachments) e(v)
     UNION ALL SELECT e.v->>'rendition_path' FROM jsonb_array_elements(p_attachments) e(v) WHERE e.v->>'rendition_path' IS NOT NULL
   ) all_paths GROUP BY path HAVING path IS NULL OR count(*)>1
 ) THEN RAISE EXCEPTION 'Invalid attachment set' USING ERRCODE='22023'; END IF;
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
  IF att_id IS NULL OR att_kind IS NULL OR att_kind NOT IN ('photo','video','voice')
     OR att_path IS NULL OR att_size IS NULL OR att_size NOT BETWEEN 1 AND 104857600 THEN
   RAISE EXCEPTION 'Invalid attachment' USING ERRCODE = '22023'; END IF;
  expected_prefix := p_conversation_id::text || '/' || a::text || '/'
                     || att_id::text || '/';
  IF att_path NOT LIKE expected_prefix || '%'
     OR att_path LIKE '%..%' OR position(chr(92) in att_path)>0 OR position('%' in att_path)>0
     OR array_length(string_to_array(att_path,'/'),1) IS DISTINCT FROM 4 OR split_part(att_path,'/',4)='' THEN
   RAISE EXCEPTION 'Invalid attachment path' USING ERRCODE = '22023'; END IF;
  IF att_rend IS NOT NULL AND (att_rend NOT LIKE expected_prefix || '%'
     OR att_rend LIKE '%..%' OR att_rend = att_path OR position(chr(92) in att_rend)>0 OR position('%' in att_rend)>0
     OR array_length(string_to_array(att_rend,'/'),1) IS DISTINCT FROM 4 OR split_part(att_rend,'/',4)='') THEN
   RAISE EXCEPTION 'Invalid rendition path' USING ERRCODE = '22023'; END IF;
  IF att_kind = 'video' AND NOT coalesce(video_on, false) THEN
   RAISE EXCEPTION 'Direct message video is disabled' USING ERRCODE = '42501';
  END IF;
  IF att_dur IS NOT NULL AND (att_dur::text IN ('NaN','Infinity','-Infinity') OR att_dur<0) THEN
  RAISE EXCEPTION 'Invalid duration' USING ERRCODE='22023'; END IF;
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
             AND x.kind = e.v ->> 'kind'
             AND x.rendition_path IS NOT DISTINCT FROM (e.v ->> 'rendition_path')
             AND x.duration_seconds IS NOT DISTINCT FROM (e.v ->> 'duration_seconds')::numeric
             AND x.width IS NOT DISTINCT FROM (e.v ->> 'width')::int
             AND x.height IS NOT DISTINCT FROM (e.v ->> 'height')::int
             AND x.size_bytes IS NOT DISTINCT FROM (e.v ->> 'size_bytes')::bigint)) THEN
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
 RETURN (to_jsonb(msg) - 'read_at') || jsonb_build_object('check_count',
   (SELECT count(*) FROM hoop_dm_private.message_checks mc WHERE mc.message_id=msg.id),
   'checked_by_me', EXISTS(SELECT FROM hoop_dm_private.message_checks mc WHERE mc.message_id=msg.id AND mc.member_id=a),
   'attachments', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',att.id,'kind',att.kind,'storage_path',att.storage_path,'rendition_path',att.rendition_path,'duration_seconds',att.duration_seconds,'width',att.width,'height',att.height,'size_bytes',att.size_bytes) ORDER BY att.created_at,att.id),'[]'::jsonb)
     FROM hoop_dm_private.message_attachments att
     WHERE att.message_id=msg.id AND att.conversation_id=msg.conversation_id AND att.sender_id=a));
END $f$;
DROP FUNCTION public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid);
CREATE FUNCTION public.hoop_dm_history(p_conversation_id uuid,p_limit integer DEFAULT 50,p_before_at timestamptz DEFAULT null,p_before_id uuid DEFAULT null,p_after_at timestamptz DEFAULT null,p_after_id uuid DEFAULT null)
RETURNS TABLE(id uuid,conversation_id uuid,sender_id uuid,body text,created_at timestamptz,
 reply_to_id uuid, check_count bigint, checked_by_me boolean, attachments jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 PERFORM hoop_dm_private.peer(p_conversation_id,a);
 IF (p_before_at IS NULL) <> (p_before_id IS NULL) OR (p_after_at IS NULL) <> (p_after_id IS NULL)
 OR (p_before_at IS NOT NULL AND p_after_at IS NOT NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT m.id,m.conversation_id,m.sender_id,m.body,m.created_at,m.reply_to_id,
  (SELECT count(*) FROM hoop_dm_private.message_checks mc WHERE mc.message_id=m.id),
  EXISTS(SELECT FROM hoop_dm_private.message_checks mc WHERE mc.message_id=m.id AND mc.member_id=a), visible.payload
 FROM hoop_dm_private.messages m
 CROSS JOIN LATERAL (
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',att.id,'kind',att.kind,'storage_path',att.storage_path,'rendition_path',att.rendition_path,'duration_seconds',att.duration_seconds,'width',att.width,'height',att.height,'size_bytes',att.size_bytes) ORDER BY att.created_at,att.id),'[]'::jsonb) AS payload
   FROM hoop_dm_private.message_attachments att
   WHERE att.message_id=m.id AND att.conversation_id=m.conversation_id AND att.sender_id=m.sender_id
     AND att.size_bytes BETWEEN 1 AND 104857600 AND (att.sender_id=a OR att.moderation_state='clean')
 ) visible
 WHERE m.conversation_id=p_conversation_id
 AND (m.body ~ '[^[:space:]]' OR jsonb_array_length(visible.payload)>0)
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_hidden h WHERE h.message_id=m.id AND h.member_id=a)
 AND (p_before_at IS NULL OR (m.created_at,m.id)<(p_before_at,p_before_id))
 AND (p_after_at IS NULL OR (m.created_at,m.id)>(p_after_at,p_after_id))
 ORDER BY CASE WHEN p_after_at IS NOT NULL THEN m.created_at END ASC,
 CASE WHEN p_after_at IS NOT NULL THEN m.id END ASC,m.created_at DESC,m.id DESC
 LIMIT greatest(1,least(coalesce(p_limit,50),100));
END $f$;
REVOKE ALL ON FUNCTION public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid) TO authenticated;
-- Existing send_media CREATE OR REPLACE preserves owner, grants, SECURITY DEFINER and search_path.
-- Never introduce a broad service-role grant. Keep all existing provider/storage/ACL/moderation flags unchanged.
-- Fixture and exact catalog readback before any promotion. This file ROLLBACKS by design.
COMMIT;

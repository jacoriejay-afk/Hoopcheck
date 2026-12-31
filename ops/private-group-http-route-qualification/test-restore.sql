-- TEST ONLY. Run only after the media gate was durably set false and the
-- one-run permit finalizer succeeded. This restores the captured Test preimage.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
LOCK TABLE hoopcheck_private_group.media IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoopcheck_private_group.media_switch IN ACCESS EXCLUSIVE MODE;
DO $restore_guard$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled)
  OR EXISTS(SELECT FROM hoopcheck_private_group.media)
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
  OR EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE name LIKE 'Route qualification %')
  OR EXISTS(SELECT FROM auth.users WHERE email LIKE 'hc-media-route-%@example.invalid')
  OR to_regclass('hoopcheck_private_group.route_test_permit') IS NULL
  OR EXISTS(SELECT FROM hoopcheck_private_group.route_test_permit)
 THEN RAISE EXCEPTION 'Exact Test fixture or permit remains; restoration held'; END IF;
END
$restore_guard$;

DROP FUNCTION public.hoopchat_test_private_group_route_finalize(text,text);
DROP FUNCTION public.hoopchat_test_private_group_route_cleanup(text,text);
DROP FUNCTION public.hoopchat_test_private_group_route_bind(text,text,uuid,uuid);
DROP FUNCTION public.hoopchat_test_private_group_route_begin(text,text,uuid,uuid,uuid);
DROP FUNCTION public.hoopchat_test_private_group_route_ready(text,text,uuid,uuid,uuid);
DROP TABLE hoopcheck_private_group.route_test_permit;
DROP FUNCTION public.hoopchat_private_group_media_object(uuid);
DROP FUNCTION public.hoopchat_finalize_private_group_media(uuid,uuid,text,text);

CREATE OR REPLACE FUNCTION public.hoopchat_reserve_private_group_media(
 p_group uuid,p_message uuid,p_media uuid,p_mime text,p_bytes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members;
 draft hoopcheck_private_group.media; asset_path text; ext text;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled) THEN
  RAISE EXCEPTION 'Private group media unavailable' USING errcode='42501'; END IF;
 PERFORM hoopcheck_private_group.lock_group(p_group);
 m:=hoopcheck_private_group.member(p_group,v);
 ext:=CASE p_mime WHEN 'image/jpeg' THEN 'jpg' WHEN 'audio/mp4' THEN 'm4a' WHEN 'application/pdf' THEN 'pdf' END;
 IF p_media IS NULL OR ext IS NULL OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 3145728
  OR NOT EXISTS(SELECT FROM hoopcheck_private_group.messages AS message_row
   WHERE message_row.group_id=p_group AND message_row.id=p_message AND message_row.sender_id=v
    AND message_row.created_at>=m.joined_at)
 THEN RAISE EXCEPTION 'Private group media unavailable' USING errcode='42501'; END IF;
 SELECT * INTO draft FROM hoopcheck_private_group.media AS media_row
 WHERE media_row.group_id=p_group AND media_row.message_id=p_message;
 asset_path:=v::text||'/'||p_media::text||'.'||ext;
 IF FOUND THEN
  IF draft.id=p_media AND draft.owner_id=v AND draft.path=asset_path AND draft.mime=p_mime
   AND draft.bytes=p_bytes AND draft.state='pending'
   AND draft.created_at>clock_timestamp()-interval '15 minutes'
  THEN RETURN jsonb_build_object('id',draft.id,'path',draft.path); END IF;
  RAISE EXCEPTION 'Private group media unavailable' USING errcode='42501';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text,734015));
 IF (SELECT count(*) FROM hoopcheck_private_group.media AS media_row
     WHERE media_row.owner_id=v AND media_row.created_at>clock_timestamp()-interval '1 hour')>=12
 THEN RAISE EXCEPTION 'Private group media limit reached' USING errcode='54000'; END IF;
 INSERT INTO hoopcheck_private_group.media(id,group_id,message_id,owner_id,path,mime,bytes)
 VALUES(p_media,p_group,p_message,v,asset_path,p_mime,p_bytes);
 RETURN jsonb_build_object('id',p_media,'path',asset_path);
END
$function$;
ALTER FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_may_upload_private_group_media(p_path text,p_owner text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled) THEN RETURN false; END IF;
 v:=hoopcheck_private_group.actor();
 RETURN p_owner=v::text AND EXISTS(
  SELECT FROM hoopcheck_private_group.media AS media_row
  JOIN hoopcheck_private_group.members AS member_row
   ON member_row.group_id=media_row.group_id AND member_row.user_id=v
  JOIN hoopcheck_private_group.messages AS message_row
   ON message_row.group_id=media_row.group_id AND message_row.id=media_row.message_id AND message_row.sender_id=v
  WHERE media_row.owner_id=v AND media_row.path=p_path AND media_row.state='pending'
   AND message_row.created_at>=member_row.joined_at
   AND media_row.created_at>now()-interval '15 minutes');
EXCEPTION WHEN insufficient_privilege THEN RETURN false;
END
$function$;
ALTER FUNCTION public.hoopchat_may_upload_private_group_media(text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_may_upload_private_group_media(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_may_upload_private_group_media(text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_private_group_media_index(p_group uuid,p_messages uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; result jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled) THEN RETURN '[]'::jsonb; END IF;
 m:=hoopcheck_private_group.member(p_group,v);
 IF p_messages IS NULL OR cardinality(p_messages)>50 THEN RAISE EXCEPTION 'Invalid media page' USING errcode='22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('message_id',media_row.message_id,'id',media_row.id,
  'bytes',media_row.bytes,'mime',media_row.mime) ORDER BY media_row.id),'[]'::jsonb) INTO result
 FROM hoopcheck_private_group.media AS media_row
 JOIN hoopcheck_private_group.messages AS message_row ON message_row.group_id=media_row.group_id
  AND message_row.id=media_row.message_id AND message_row.sender_id=media_row.owner_id
 JOIN storage.objects AS storage_object ON storage_object.id=media_row.object_id
  AND storage_object.bucket_id='hoopchat-group-private' AND storage_object.name=media_row.path
  AND storage_object.owner_id=media_row.owner_id::text
 WHERE media_row.group_id=p_group AND media_row.message_id=ANY(p_messages) AND media_row.state='approved'
  AND message_row.created_at>=m.joined_at AND hoopcheck_private_group.may_see(v,media_row.owner_id);
 RETURN result;
END
$function$;
ALTER FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_resolve_private_group_media(p_group uuid,p_media uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; answer jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled) THEN RETURN NULL; END IF;
 m:=hoopcheck_private_group.member(p_group,v);
 SELECT jsonb_build_object('id',media_row.id,'path',media_row.path,'bytes',media_row.bytes,'mime',media_row.mime,
  'owner',media_row.owner_id,'object',media_row.object_id,'sha256',media_row.sha256) INTO answer
 FROM hoopcheck_private_group.media AS media_row
 JOIN hoopcheck_private_group.messages AS message_row ON message_row.group_id=media_row.group_id
  AND message_row.id=media_row.message_id AND message_row.sender_id=media_row.owner_id
 JOIN storage.objects AS storage_object ON storage_object.id=media_row.object_id
  AND storage_object.bucket_id='hoopchat-group-private' AND storage_object.name=media_row.path
  AND storage_object.owner_id=media_row.owner_id::text
 WHERE media_row.id=p_media AND media_row.group_id=p_group AND media_row.state='approved'
  AND message_row.created_at>=m.joined_at AND hoopcheck_private_group.may_see(v,media_row.owner_id);
 RETURN answer;
END
$function$;
ALTER FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) TO authenticated;
ALTER TABLE hoopcheck_private_group.media DROP COLUMN object_version;

CREATE OR REPLACE FUNCTION public.hoopchat_review_private_group_media(p_media uuid,p_object uuid,p_digest text,p_approved boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE media_row hoopcheck_private_group.media;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled) OR p_approved IS NULL THEN RETURN false; END IF;
 SELECT * INTO media_row FROM hoopcheck_private_group.media WHERE id=p_media FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_private_group.eligible(media_row.owner_id) THEN RETURN false; END IF;
 IF NOT p_approved THEN
  UPDATE hoopcheck_private_group.media SET state='rejected',object_id=NULL,sha256=NULL WHERE id=p_media;
  RETURN true;
 END IF;
 IF media_row.state='approved' THEN RETURN media_row.object_id=p_object AND media_row.sha256=p_digest; END IF;
 IF media_row.state<>'pending' OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$'
  OR NOT EXISTS(SELECT FROM storage.objects AS storage_object WHERE storage_object.id=p_object
    AND storage_object.bucket_id='hoopchat-group-private' AND storage_object.name=media_row.path
    AND storage_object.owner_id=media_row.owner_id::text
    AND storage_object.metadata->>'mimetype'=media_row.mime AND storage_object.metadata->>'size'=media_row.bytes::text)
 THEN RETURN false; END IF;
 UPDATE hoopcheck_private_group.media SET state='approved',object_id=p_object,sha256=p_digest WHERE id=p_media;
 RETURN true;
END
$function$;
ALTER FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) TO service_role;

DO $postrestore$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled)
  OR EXISTS(SELECT FROM hoopcheck_private_group.media)
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
  OR EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE name LIKE 'Route qualification %')
  OR EXISTS(SELECT FROM auth.users WHERE email LIKE 'hc-media-route-%@example.invalid')
  OR to_regclass('hoopcheck_private_group.route_test_permit') IS NOT NULL
  OR to_regprocedure('public.hoopchat_test_private_group_route_ready(text,text,uuid,uuid,uuid)') IS NOT NULL
  OR to_regprocedure('public.hoopchat_test_private_group_route_begin(text,text,uuid,uuid,uuid)') IS NOT NULL
  OR to_regprocedure('public.hoopchat_test_private_group_route_bind(text,text,uuid,uuid)') IS NOT NULL
  OR to_regprocedure('public.hoopchat_test_private_group_route_cleanup(text,text)') IS NOT NULL
  OR to_regprocedure('public.hoopchat_test_private_group_route_finalize(text,text)') IS NOT NULL
  OR to_regprocedure('public.hoopchat_private_group_media_object(uuid)') IS NOT NULL
  OR to_regprocedure('public.hoopchat_finalize_private_group_media(uuid,uuid,text,text)') IS NOT NULL
  OR EXISTS(SELECT FROM information_schema.columns WHERE table_schema='hoopcheck_private_group'
    AND table_name='media' AND column_name='object_version')
 THEN RAISE EXCEPTION 'Test preimage restoration did not verify'; END IF;
END
$postrestore$;
NOTIFY pgrst,'reload schema';
COMMIT;

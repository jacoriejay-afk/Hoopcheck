-- TEST ONLY. Restore the captured Test preimage after the one route qualification.
-- Pin to project oibsppyngtbfaitlxlvl.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
UPDATE hoopcheck_private_group.media_switch SET enabled=false WHERE id=true;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_private_group.media)
    OR EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 THEN RAISE EXCEPTION 'Private group media fixtures remain; restore held'; END IF;
END $$;
DROP FUNCTION public.hoopchat_test_private_group_route_cleanup(text,uuid,uuid,uuid);
DROP FUNCTION public.hoopchat_test_private_group_route_ready(text);
DROP FUNCTION public.hoopchat_private_group_media_object(uuid);
DROP FUNCTION public.hoopchat_finalize_private_group_media(uuid,uuid,text,text);
CREATE OR REPLACE FUNCTION public.hoopchat_private_group_media_index(p_group uuid, p_messages uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; result jsonb;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) then return '[]'::jsonb; end if;
 m:=hoopcheck_private_group.member(p_group,v);
 if p_messages is null or cardinality(p_messages)>50 then raise exception 'Invalid media page' using errcode='22023'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('message_id',a.message_id,'id',a.id,'bytes',a.bytes,'mime',a.mime) order by a.id),'[]'::jsonb) into result
 from hoopcheck_private_group.media a
 join hoopcheck_private_group.messages q on q.group_id=a.group_id and q.id=a.message_id and q.sender_id=a.owner_id
 join storage.objects o on o.id=a.object_id and o.bucket_id='hoopchat-group-private' and o.name=a.path and o.owner_id=a.owner_id::text
 where a.group_id=p_group and a.message_id=any(p_messages) and a.state='approved' and q.created_at>=m.joined_at
 and hoopcheck_private_group.may_see(v,a.owner_id);
 return result;
end $function$
;
REVOKE ALL ON FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) TO authenticated;
CREATE OR REPLACE FUNCTION public.hoopchat_resolve_private_group_media(p_group uuid, p_media uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; answer jsonb;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) then return null; end if;
 m:=hoopcheck_private_group.member(p_group,v);
 select jsonb_build_object('id',a.id,'path',a.path,'bytes',a.bytes,'mime',a.mime,'owner',a.owner_id,'object',a.object_id,'sha256',a.sha256) into answer
 from hoopcheck_private_group.media a
 join hoopcheck_private_group.messages q on q.group_id=a.group_id and q.id=a.message_id and q.sender_id=a.owner_id
 join storage.objects o on o.id=a.object_id and o.bucket_id='hoopchat-group-private' and o.name=a.path and o.owner_id=a.owner_id::text
 where a.id=p_media and a.group_id=p_group and a.state='approved' and q.created_at>=m.joined_at
 and hoopcheck_private_group.may_see(v,a.owner_id);
 return answer;
end $function$
;
REVOKE ALL ON FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) TO authenticated;
ALTER TABLE hoopcheck_private_group.media DROP COLUMN object_version;
CREATE OR REPLACE FUNCTION public.hoopchat_review_private_group_media(p_media uuid, p_object uuid, p_digest text, p_approved boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a hoopcheck_private_group.media;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) or p_approved is null then return false; end if;
 select * into a from hoopcheck_private_group.media where id=p_media for update;
 if not found or not hoopcheck_private_group.eligible(a.owner_id) then return false; end if;
 if not p_approved then
  update hoopcheck_private_group.media set state='rejected',object_id=null,sha256=null where id=p_media;
  return true;
 end if;
 if a.state='approved' then return a.object_id=p_object and a.sha256=p_digest; end if;
 if a.state<>'pending' or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or
    not exists(select 1 from storage.objects o where o.id=p_object and o.bucket_id='hoopchat-group-private' and o.name=a.path and
               o.owner_id=a.owner_id::text and o.metadata->>'mimetype'=a.mime and o.metadata->>'size'=a.bytes::text) then
  return false;
 end if;
 update hoopcheck_private_group.media set state='approved',object_id=p_object,sha256=p_digest where id=p_media;
 return true;
end $function$
;
ALTER FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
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

CREATE OR REPLACE FUNCTION public.hoopchat_reserve_private_group_media(p_group uuid, p_message uuid, p_media uuid, p_mime text, p_bytes integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; draft hoopcheck_private_group.media;
 asset_path text; ext text;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) then raise exception 'Private group media unavailable' using errcode='42501'; end if;
 perform hoopcheck_private_group.lock_group(p_group);
 m:=hoopcheck_private_group.member(p_group,v);
 ext:=case p_mime when 'image/jpeg' then 'jpg' when 'audio/mp4' then 'm4a' when 'application/pdf' then 'pdf' end;
 if p_media is null or ext is null or p_bytes is null or p_bytes not between 1 and 3145728 or
    not exists(select 1 from hoopcheck_private_group.messages q where q.group_id=p_group and q.id=p_message and q.sender_id=v and q.created_at>=m.joined_at) then
  raise exception 'Private group media unavailable' using errcode='42501';
 end if;
 select * into draft from hoopcheck_private_group.media where group_id=p_group and message_id=p_message;
 asset_path:=v::text||'/'||p_media::text||'.'||ext;
 if found then
   if draft.id=p_media and draft.owner_id=v and draft.path=asset_path and draft.mime=p_mime and draft.bytes=p_bytes and draft.state='pending' and
      draft.created_at>clock_timestamp()-interval '15 minutes' then
    return jsonb_build_object('id',draft.id,'path',draft.path);
   end if;
   raise exception 'Private group media unavailable' using errcode='42501';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text,734015));
 if (select count(*) from hoopcheck_private_group.media where owner_id=v and created_at>clock_timestamp()-interval '1 hour')>=12 then
   raise exception 'Private group media limit reached' using errcode='54000';
 end if;
 insert into hoopcheck_private_group.media(id,group_id,message_id,owner_id,path,mime,bytes) values(p_media,p_group,p_message,v,asset_path,p_mime,p_bytes);
 return jsonb_build_object('id',p_media,'path',asset_path);
end $function$;
ALTER FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_may_upload_private_group_media(p_path text, p_owner text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) then return false; end if;
 v:=hoopcheck_private_group.actor();
 return p_owner=v::text and exists(
  select 1 from hoopcheck_private_group.media a
  join hoopcheck_private_group.members m on m.group_id=a.group_id and m.user_id=v
  join hoopcheck_private_group.messages q on q.group_id=a.group_id and q.id=a.message_id and q.sender_id=v
  where a.owner_id=v and a.path=p_path and a.state='pending'
   and q.created_at>=m.joined_at and a.created_at>now()-interval '15 minutes');
exception when insufficient_privilege then return false;
end $function$;
ALTER FUNCTION public.hoopchat_may_upload_private_group_media(text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_may_upload_private_group_media(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_may_upload_private_group_media(text,text) TO authenticated;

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
end $function$;
ALTER FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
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
end $function$;
ALTER FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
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
 if a.state<>'pending' or p_digest is null or p_digest !~ '^[a-f0-9]{64}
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
  OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer)') AND md5(baseline.prosrc)='eb13e8712c769e4d75d728753be8cf80' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='v' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
  OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_may_upload_private_group_media(text,text)') AND md5(baseline.prosrc)='84d8e52ad6bd2501417421b95f9902c3' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='s' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
  OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_private_group_media_index(uuid,uuid[])') AND md5(baseline.prosrc)='c4ea9c74763ff6008444e863316fe4e6' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='s' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
  OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_resolve_private_group_media(uuid,uuid)') AND md5(baseline.prosrc)='e3e875e0a8f07b0c8ac2c0b34a712287' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='s' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
  OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_review_private_group_media(uuid,uuid,text,boolean)') AND md5(baseline.prosrc)='93aced5b39738ca8f3280b546dfd8131' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,service_role=X/postgres}' AND baseline.provolatile='v' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
 THEN RAISE EXCEPTION 'Test preimage restoration did not verify'; END IF;
END
$postrestore$;
NOTIFY pgrst,'reload schema';
COMMIT;
 or
    not exists(select 1 from storage.objects o where o.id=p_object and o.bucket_id='hoopchat-group-private' and o.name=a.path and
               o.owner_id=a.owner_id::text and o.metadata->>'mimetype'=a.mime and o.metadata->>'size'=a.bytes::text) then
  return false;
 end if;
 update hoopcheck_private_group.media set state='approved',object_id=p_object,sha256=p_digest where id=p_media;
 return true;
end $function$;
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

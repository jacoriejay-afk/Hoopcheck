-- TEST ONLY. Pin to project oibsppyngtbfaitlxlvl.
-- Apply only after the protected workflow's Test reviewer clearance.
-- Preconditions: the candidate asserts the held schema, zero media rows and zero private bucket objects.
-- REVIEW ONLY. Successor for an already installed private group media schema.
-- Do not install the original group media package again.
begin;
set local lock_timeout='4s';
set local statement_timeout='20s';
lock table hoopcheck_private_group.media in share row exclusive mode;
lock table hoopcheck_private_group.media_switch in access exclusive mode;
do $$ begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where not enabled)
 or exists(select 1 from hoopcheck_private_group.media)
 or exists(select 1 from storage.objects where bucket_id='hoopchat-group-private')
 or to_regprocedure('public.hoopchat_review_private_group_media(uuid,uuid,text,boolean)') is null
 then raise exception 'Private group media baseline changed; reconcile first'; end if;
end $$;
drop function public.hoopchat_review_private_group_media(uuid,uuid,text,boolean);
-- File identity verification only. No content classifier or moderation verdict.
-- These service-only functions are used by the first-party upload relay after
-- the signed sender reserves the attachment and uploads without upsert.
alter table hoopcheck_private_group.media add column object_version text
 check(object_version is null or length(object_version) between 1 and 256);
create function public.hoopchat_private_group_media_object(p_media uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) then return null; end if;
 select jsonb_build_object('id',o.id,'version',o.version) into result
 from hoopcheck_private_group.media a join storage.objects o
 on o.bucket_id='hoopchat-group-private' and o.name=a.path and o.owner_id=a.owner_id::text
 where a.id=p_media and a.state='pending' and hoopcheck_private_group.eligible(a.owner_id)
 and o.archived_at is null and not o.is_delete_marker and not o.is_versioned
 and length(o.version) between 1 and 256
 and o.metadata->>'mimetype'=a.mime and o.metadata->>'size'=a.bytes::text;
 return result;
end $$;
revoke all on function public.hoopchat_private_group_media_object(uuid) from public,anon,authenticated,service_role;
grant execute on function public.hoopchat_private_group_media_object(uuid) to service_role;
create function public.hoopchat_finalize_private_group_media(p_media uuid,p_object uuid,p_version text,p_digest text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a hoopcheck_private_group.media; o record;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled)
 or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return false; end if;
 select * into a from hoopcheck_private_group.media where id=p_media for update;
 if not found or not hoopcheck_private_group.eligible(a.owner_id) then return false; end if;
 if a.state='approved' then return a.object_id=p_object and a.object_version=p_version and a.sha256=p_digest; end if;
 if a.state<>'pending' then return false; end if;
 select * into o from storage.objects where id=p_object and version=p_version
 and bucket_id='hoopchat-group-private' and name=a.path and owner_id=a.owner_id::text
 and archived_at is null and not is_delete_marker and not is_versioned
 and metadata->>'mimetype'=a.mime and metadata->>'size'=a.bytes::text;
 if not found then return false; end if;
 update hoopcheck_private_group.media set state='approved',object_id=p_object,object_version=p_version,sha256=p_digest where id=p_media;
 return true;
end $$;
revoke all on function public.hoopchat_finalize_private_group_media(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.hoopchat_finalize_private_group_media(uuid,uuid,text,text) to service_role;

create or replace function public.hoopchat_resolve_private_group_media(p_group uuid,p_media uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; answer jsonb;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) then return null; end if;
 m:=hoopcheck_private_group.member(p_group,v);
 select jsonb_build_object('id',a.id,'path',a.path,'bytes',a.bytes,'mime',a.mime,'owner',a.owner_id,'object',a.object_id,'sha256',a.sha256) into answer
 from hoopcheck_private_group.media a
 join hoopcheck_private_group.messages q on q.group_id=a.group_id and q.id=a.message_id and q.sender_id=a.owner_id
 join storage.objects o on o.id=a.object_id and o.version=a.object_version and o.archived_at is null and not o.is_delete_marker and not o.is_versioned and o.bucket_id='hoopchat-group-private' and o.name=a.path and o.owner_id=a.owner_id::text
 where a.id=p_media and a.group_id=p_group and a.state='approved' and q.created_at>=m.joined_at
 and hoopcheck_private_group.may_see(v,a.owner_id);
 return answer;
end $$;
revoke all on function public.hoopchat_resolve_private_group_media(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.hoopchat_resolve_private_group_media(uuid,uuid) to authenticated;
create or replace function public.hoopchat_private_group_media_index(p_group uuid,p_messages uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; result jsonb;
begin
 if not exists(select 1 from hoopcheck_private_group.media_switch where enabled) then return '[]'::jsonb; end if;
 m:=hoopcheck_private_group.member(p_group,v);
 if p_messages is null or cardinality(p_messages)>50 then raise exception 'Invalid media page' using errcode='22023'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('message_id',a.message_id,'id',a.id,'bytes',a.bytes,'mime',a.mime) order by a.id),'[]'::jsonb) into result
 from hoopcheck_private_group.media a
 join hoopcheck_private_group.messages q on q.group_id=a.group_id and q.id=a.message_id and q.sender_id=a.owner_id
 join storage.objects o on o.id=a.object_id and o.version=a.object_version and o.archived_at is null and not o.is_delete_marker and not o.is_versioned and o.bucket_id='hoopchat-group-private' and o.name=a.path and o.owner_id=a.owner_id::text
 where a.group_id=p_group and a.message_id=any(p_messages) and a.state='approved' and q.created_at>=m.joined_at
 and hoopcheck_private_group.may_see(v,a.owner_id);
 return result;
end $$;
revoke all on function public.hoopchat_private_group_media_index(uuid,uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.hoopchat_private_group_media_index(uuid,uuid[]) to authenticated;

-- Test-only preflight and exact cleanup for the single signed HTTP route fixture.
CREATE OR REPLACE FUNCTION public.hoopchat_test_private_group_route_ready(p_run_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
 SELECT p_run_id ~ '^[0-9]{1,24}$'
  AND EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled)
  AND EXISTS(SELECT FROM information_schema.columns WHERE table_schema='hoopcheck_private_group' AND table_name='media' AND column_name='object_version')
  AND to_regprocedure('public.hoopchat_private_group_media_object(uuid)') IS NOT NULL
  AND to_regprocedure('public.hoopchat_finalize_private_group_media(uuid,uuid,text,text)') IS NOT NULL
  AND NOT EXISTS(SELECT FROM hoopcheck_private_group.media)
  AND NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
  AND NOT EXISTS(SELECT FROM auth.users WHERE email IN
   ('hc-media-route-'||p_run_id||'-owner@example.invalid','hc-media-route-'||p_run_id||'-outsider@example.invalid'))
  AND NOT EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE name='Route qualification '||p_run_id);
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_ready(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_ready(text) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_test_private_group_route_cleanup(
 p_run_id text,p_group_id uuid,p_message_id uuid,p_media_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_owner_id uuid; v_outsider_id uuid;
BEGIN
 IF p_run_id !~ '^[0-9]{1,24}
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_cleanup(text,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_cleanup(text,uuid,uuid,uuid) TO service_role;

UPDATE hoopcheck_private_group.media_switch SET enabled=true WHERE id=true AND NOT enabled;
DO $$
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled)
 THEN RAISE EXCEPTION 'Test media gate did not enable'; END IF;
END
$$;
NOTIFY pgrst, 'reload schema';
COMMIT;
 OR p_group_id IS NULL OR p_message_id IS NULL OR p_media_id IS NULL THEN RETURN false; END IF;
 SELECT id INTO v_owner_id FROM auth.users WHERE email='hc-media-route-'||p_run_id||'-owner@example.invalid';
 SELECT id INTO v_outsider_id FROM auth.users WHERE email='hc-media-route-'||p_run_id||'-outsider@example.invalid';

 IF EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE id=p_group_id) THEN
  IF v_owner_id IS NULL OR v_outsider_id IS NULL
   OR NOT EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE id=p_group_id AND creator_id=v_owner_id AND name='Route qualification '||p_run_id)
   OR (SELECT count(*) FROM hoopcheck_private_group.members WHERE group_id=p_group_id) <> 1
   OR NOT EXISTS(SELECT FROM hoopcheck_private_group.members WHERE group_id=p_group_id AND user_id=v_owner_id)
   OR (SELECT count(*) FROM hoopcheck_private_group.messages WHERE group_id=p_group_id) <> 1
   OR NOT EXISTS(SELECT FROM hoopcheck_private_group.messages WHERE group_id=p_group_id AND id=p_message_id AND sender_id=v_owner_id AND body='Temporary signed-route qualification fixture')
   OR EXISTS(SELECT FROM hoopcheck_private_group.media WHERE group_id=p_group_id AND
      (id<>p_media_id OR owner_id<>v_owner_id OR message_id<>p_message_id OR
       path<>v_owner_id::text||'/'||p_media_id::text||'.jpg' OR mime<>'image/jpeg' OR bytes<>8))
   OR EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE creator_id IN (v_owner_id,v_outsider_id) AND id<>p_group_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.members WHERE user_id IN (v_owner_id,v_outsider_id) AND group_id<>p_group_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.messages WHERE sender_id IN (v_owner_id,v_outsider_id) AND group_id<>p_group_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.media WHERE owner_id IN (v_owner_id,v_outsider_id) AND group_id<>p_group_id)
  THEN RETURN false; END IF;
  DELETE FROM hoopcheck_private_group.groups WHERE id=p_group_id AND creator_id=v_owner_id AND name='Route qualification '||p_run_id;
 ELSE
  IF EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE name='Route qualification '||p_run_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE creator_id IN (v_owner_id,v_outsider_id))
   OR EXISTS(SELECT FROM hoopcheck_private_group.members WHERE user_id IN (v_owner_id,v_outsider_id))
   OR EXISTS(SELECT FROM hoopcheck_private_group.messages WHERE sender_id IN (v_owner_id,v_outsider_id))
   OR EXISTS(SELECT FROM hoopcheck_private_group.media WHERE owner_id IN (v_owner_id,v_outsider_id))
  THEN RETURN false; END IF;
 END IF;
 RETURN true;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_cleanup(text,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_cleanup(text,uuid,uuid,uuid) TO service_role;

UPDATE hoopcheck_private_group.media_switch SET enabled=true WHERE id=true AND NOT enabled;
DO $$
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled)
 THEN RAISE EXCEPTION 'Test media gate did not enable'; END IF;
END
$$;
COMMIT;

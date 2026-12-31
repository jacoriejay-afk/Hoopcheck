-- ALTERNATIVE REVIEW ONLY: replaces hoopchat_private_group_media_review_only.sql.
-- No content classification. Approval state denotes verified file identity.
-- Transactional install on an approved disposable schema; blocked
-- by default. Separate private bucket, no browser SELECT/signed URL, no upserts.
-- Requires the private-group text schema and reviewed media/erasure operations.
begin;
do $$ begin
  if to_regprocedure('hoopcheck_private_group.actor()') is null or
     to_regclass('storage.objects') is null or exists(select 1 from storage.buckets where id='hoopchat-group-private') then
    raise exception 'Verify private group and Storage prerequisites first';
  end if;
end $$;
create table hoopcheck_private_group.media_switch(
 id boolean primary key default true check(id), enabled boolean not null default false
);
insert into hoopcheck_private_group.media_switch default values;
alter table hoopcheck_private_group.media_switch enable row level security;
revoke all on hoopcheck_private_group.media_switch from public, anon, authenticated, service_role;
create table hoopcheck_private_group.media(
 id uuid primary key,
 group_id uuid not null,
 message_id uuid not null,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 path text unique not null,
 mime text not null check(mime in ('image/jpeg','audio/mp4','application/pdf')),
 bytes integer not null check(bytes between 1 and 3145728),
 state text not null default 'pending' check(state in ('pending','approved','rejected')),
 object_id uuid,
 sha256 text check(sha256 is null or sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 check((state='approved')=(object_id is not null and sha256 is not null)),
 foreign key(group_id,message_id) references hoopcheck_private_group.messages(group_id,id) on delete cascade,
 unique(group_id,message_id)
);
alter table hoopcheck_private_group.media enable row level security;
revoke all on hoopcheck_private_group.media from public, anon, authenticated, service_role;
create index private_group_media_owner_quota on hoopcheck_private_group.media(owner_id,created_at desc);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('hoopchat-group-private','hoopchat-group-private',false,3145728,array['image/jpeg','audio/mp4','application/pdf']);

create function public.hoopchat_reserve_private_group_media(p_group uuid,p_message uuid,p_media uuid,p_mime text,p_bytes integer)
returns jsonb language plpgsql security definer set search_path='' as $$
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
end $$;
revoke all on function public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) from public, anon, authenticated, service_role;
grant execute on function public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) to authenticated;

create function public.hoopchat_may_upload_private_group_media(p_path text,p_owner text)
returns boolean language plpgsql stable security definer set search_path='' as $$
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
end $$;
revoke all on function public.hoopchat_may_upload_private_group_media(text,text) from public, anon, authenticated, service_role;
grant execute on function public.hoopchat_may_upload_private_group_media(text,text) to authenticated;
-- The restrictive policies protect this bucket even if a later generic
-- permissive policy exists. Client SELECT would also permit signed URLs.
create policy private_group_media_no_direct_read on storage.objects as restrictive for select to anon, authenticated
 using (bucket_id<>'hoopchat-group-private');
create policy private_group_media_no_update on storage.objects as restrictive for update to anon, authenticated
 using (bucket_id<>'hoopchat-group-private') with check(bucket_id<>'hoopchat-group-private');
create policy private_group_media_no_delete on storage.objects as restrictive for delete to anon, authenticated
 using (bucket_id<>'hoopchat-group-private');
create policy private_group_media_anon_guard on storage.objects as restrictive for insert to anon
 with check(bucket_id<>'hoopchat-group-private');
create policy private_group_media_upload_gate on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'hoopchat-group-private' or public.hoopchat_may_upload_private_group_media(name,owner_id));
create policy private_group_media_exact_upload on storage.objects for insert to authenticated
 with check(bucket_id='hoopchat-group-private' and public.hoopchat_may_upload_private_group_media(name,owner_id));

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

create function public.hoopchat_resolve_private_group_media(p_group uuid,p_media uuid)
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
create function public.hoopchat_private_group_media_index(p_group uuid,p_messages uuid[])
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
commit;

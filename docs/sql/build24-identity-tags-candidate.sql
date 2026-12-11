-- REVIEW CANDIDATE ONLY. Not an executable migration in the deployment ledger.
-- No client grants, no notification delivery, no production execution.
-- Rehearse on an isolated production-schema copy before creating a migration.
begin;
-- A revision belongs to the original attachment set, not the slot number.
-- It changes even when an old attachment is subsequently restored.
alter table public.feed_posts add column identity_tag_media_revision uuid not null default pg_catalog.gen_random_uuid();
alter table public.feed_posts add column collaboration_revision uuid not null default pg_catalog.gen_random_uuid();
create function public.hoopfeed_tag_media_revision_guard()
returns trigger language plpgsql security invoker set search_path=''
as $media$
begin
 if tg_op='INSERT' then
  new.identity_tag_media_revision:=pg_catalog.gen_random_uuid();
 elsif (new.image_url,new.image_urls,new.video_url) is distinct from (old.image_url,old.image_urls,old.video_url) then
  new.identity_tag_media_revision:=pg_catalog.gen_random_uuid();
 else
  new.identity_tag_media_revision:=old.identity_tag_media_revision;
 end if;
 if tg_op='INSERT' then
  new.collaboration_revision:=pg_catalog.gen_random_uuid();
 elsif (to_jsonb(new) - array['collaboration_revision','identity_tag_media_revision','updated_at','is_pinned','pinned_at'])
       is distinct from (to_jsonb(old) - array['collaboration_revision','identity_tag_media_revision','updated_at','is_pinned','pinned_at']) then
  new.collaboration_revision:=pg_catalog.gen_random_uuid();
 else
  new.collaboration_revision:=old.collaboration_revision;
 end if;
 return new;
end;
$media$;
revoke all on function public.hoopfeed_tag_media_revision_guard() from public,anon,authenticated,service_role;
create trigger zz_identity_tag_media_revision_guard before insert or update on public.feed_posts
 for each row execute function public.hoopfeed_tag_media_revision_guard();

create table public.hoopfeed_identity_tags (
 post_id uuid not null references public.feed_posts(id) on delete cascade,
 author_id uuid not null references public.profiles(id) on delete cascade,
 tagged_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('post','photo','video','collaboration')),
 media_index integer not null default 0,
 media_revision uuid not null,
 storage_identity jsonb not null,
 collaboration_revision uuid,
 state text not null default 'pending' check (state in ('pending','accepted','removed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(post_id,tagged_id,kind,media_index),
 check(author_id<>tagged_id),
 check((kind='collaboration') = (collaboration_revision is not null)),
 check((kind='photo' and media_index between 1 and 4) or (kind in ('post','video','collaboration') and media_index=0))
);
create index hoopfeed_identity_tags_target_idx on public.hoopfeed_identity_tags(tagged_id,state,created_at desc);
create index hoopfeed_identity_tags_author_rate_idx on public.hoopfeed_identity_tags(author_id,created_at desc);
alter table public.hoopfeed_identity_tags enable row level security;
revoke all on public.hoopfeed_identity_tags from public,anon,authenticated,service_role;
grant select,insert,update on public.hoopfeed_identity_tags to service_role;

-- A separate server endpoint must verify the real caller JWT and current
-- session before using these service-only RPCs. IDs are never trusted from
-- arbitrary client requests. This conservative candidate permits only mutual,
-- public, active paid players; it does not expand any existing feed audience.
create function public.hoopfeed_tag_pair_eligible(p_author uuid,p_target uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
 select p_author is not null and p_target is not null and p_author<>p_target
 and (select count(*)=2 from public.profiles p
      where p.id in(p_author,p_target) and p.account_type='player'
        and p.profile_visibility='public' and p.moderation_status='normal')
 and (select count(distinct m.user_id)=2 from public.membership_authorizations m
      where m.user_id in(p_author,p_target) and m.plan in('pro','premium')
        and m.status in('active','trialing')
        and coalesce(m.access_status,'active') in('active','trialing','pro','premium')
        and (m.current_period_end is null or m.current_period_end>now()))
 and exists(select 1 from public.follow_relationships f where f.follower_id=p_author and f.target_id=p_target and f.target_type='player')
 and exists(select 1 from public.follow_relationships f where f.follower_id=p_target and f.target_id=p_author and f.target_type='player')
 and not exists(select 1 from public.user_blocks b where (b.blocker_id=p_author and b.blocked_id=p_target) or (b.blocker_id=p_target and b.blocked_id=p_author))
 and not exists(select 1 from public.account_deletion_requests d where d.user_id in(p_author,p_target) and d.status in('pending','processing','failed','completed'));
$$;
revoke all on function public.hoopfeed_tag_pair_eligible(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hoopfeed_tag_pair_eligible(uuid,uuid) to service_role;

-- Capture provider object identity as well as the post revision. A client can
-- overwrite a legacy image at the same path. Fail closed for unrecognized
-- references, missing storage rows or absent provider versions. This reads
-- metadata only, never object bytes, and does not grant access to storage.
create function public.hoopfeed_tag_storage_identity(p_post public.feed_posts)
returns jsonb language plpgsql stable security invoker set search_path=''
as $storage$
declare item record; bucket text; object_name text; object_identity jsonb; result jsonb:='[]'::jsonb;
 reference text;
 -- Pin the verified HoopCheck project origin for this review candidate.
 -- A different deployment must explicitly review its own canonical origin.
 legacy_prefix constant text:='https://ucbdceaieyenljcwlhnj.supabase.co/storage/v1/object/public/';
begin
 if p_post.author_id is null or jsonb_typeof(p_post.image_urls) is distinct from 'array' then return null; end if;
 if jsonb_array_length(p_post.image_urls)>4 then return null; end if;
 for item in
  select value as ref,'image'::text as kind,ordinality as pos from jsonb_array_elements(p_post.image_urls) with ordinality
  union all select to_jsonb(p_post.image_url),'image',0 where p_post.image_url is not null
  union all select to_jsonb(p_post.video_url),'video',5 where p_post.video_url is not null
  order by pos
 loop
  if jsonb_typeof(item.ref) is distinct from 'string' then return null; end if;
  -- Match only the exact canonical project origin and legacy public buckets.
  -- No external fetch, arbitrary host, signed URL or private absolute URL.
  reference:=item.ref #>> '{}';
  if left(reference,length(legacy_prefix))=legacy_prefix then
   reference:=substr(reference,length(legacy_prefix)+1);
   if split_part(reference,'/',1) not in ('feed-images','feed-videos') then return null; end if;
  end if;
  bucket:=split_part(reference,'/',1);
  object_name:=substr(reference,length(bucket)+2);
  if item.kind='image' then
   if bucket not in ('feed-images','hoopfeed-private-images') or object_name !~ ('^'||p_post.author_id::text||'/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.](jpg|jpeg|png|webp)$') then return null; end if;
  else
   if bucket not in ('feed-videos','hoopfeed-private-videos') or object_name !~ ('^'||p_post.author_id::text||'/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.](mp4|webm|mov)$') then return null; end if;
  end if;
  select jsonb_build_array(o.id,o.version,extract(epoch from o.updated_at)) into object_identity
  from storage.objects o where o.bucket_id=bucket and o.name=object_name
    and nullif(o.version,'') is not null and o.updated_at is not null;
  if not found or object_identity is null then return null; end if;
  result:=result||jsonb_build_array(object_identity);
 end loop;
 return result;
end;
$storage$;
revoke all on function public.hoopfeed_tag_storage_identity(public.feed_posts) from public,anon,authenticated;
grant execute on function public.hoopfeed_tag_storage_identity(public.feed_posts) to service_role;

-- Existing moderated publication is required. No publication, editing or media
-- authorization is performed here. Original permanent posts only, no reshares.
create function public.hoopfeed_tag_create_candidate(p_post uuid,p_author uuid,p_target uuid,p_kind text,p_index integer)
returns text language plpgsql security invoker set search_path=''
as $$
declare row_post public.feed_posts%rowtype; existing_state text; existing_revision uuid; existing_collaboration uuid; current_storage jsonb; existing_storage jsonb;
begin
 if p_post is null or p_author is null or p_target is null or p_kind is null or p_index is null
 or not ((p_kind='photo' and p_index between 1 and 4) or (p_kind in('post','video','collaboration') and p_index=0)) then return 'unavailable'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_author::text, 38261));
 select * into row_post from public.feed_posts where id=p_post and author_id=p_author for update;
 if not found or row_post.status is distinct from 'approved' or row_post.expires_at is not null
 or row_post.shared_post_id is not null or row_post.post_kind is null or row_post.post_kind='story'
 or not public.hoopfeed_tag_pair_eligible(p_author,p_target) then return 'unavailable'; end if;
 if p_kind='video' and nullif(row_post.video_url,'') is null then return 'unavailable'; end if;
 if p_kind='photo' and not coalesce((
  case when jsonb_typeof(row_post.image_urls)='array' then
    case when jsonb_array_length(row_post.image_urls)>0 then
      jsonb_typeof(row_post.image_urls->(p_index-1))='string' and coalesce(length(row_post.image_urls->>(p_index-1)),0)>0
    else p_index=1 and nullif(row_post.image_url,'') is not null end
  else false end
 ),false) then return 'unavailable'; end if;
 current_storage:=public.hoopfeed_tag_storage_identity(row_post);
 if current_storage is null then return 'unavailable'; end if;
 select state,media_revision,storage_identity,collaboration_revision into existing_state,existing_revision,existing_storage,existing_collaboration from public.hoopfeed_identity_tags
 where post_id=p_post and tagged_id=p_target and kind=p_kind and media_index=p_index;
 if found then return case when existing_state='removed' or existing_revision is distinct from row_post.identity_tag_media_revision or existing_storage is distinct from current_storage or (p_kind='collaboration' and existing_collaboration is distinct from row_post.collaboration_revision) then 'unavailable' else 'duplicate' end; end if;
 if (select count(*) from public.hoopfeed_identity_tags where post_id=p_post)>=10
 or (select count(*) from public.hoopfeed_identity_tags where author_id=p_author and created_at>=now()-interval '1 minute')>=5 then return 'rate_limited'; end if;
 insert into public.hoopfeed_identity_tags(post_id,author_id,tagged_id,kind,media_index,media_revision,storage_identity,collaboration_revision)
 values(p_post,p_author,p_target,p_kind,p_index,row_post.identity_tag_media_revision,current_storage,case when p_kind='collaboration' then row_post.collaboration_revision end);
 return 'pending';
end;
$$;
revoke all on function public.hoopfeed_tag_create_candidate(uuid,uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.hoopfeed_tag_create_candidate(uuid,uuid,uuid,text,integer) to service_role;

-- Only the tagged account may accept. Either participant may permanently
-- remove a tag even after membership loss. Removed rows are tombstones.
create function public.hoopfeed_tag_decide_candidate(p_post uuid,p_actor uuid,p_target uuid,p_kind text,p_index integer,p_action text)
returns text language plpgsql security invoker set search_path=''
as $$
declare tag public.hoopfeed_identity_tags%rowtype;
begin
 if p_actor is null or p_action is null or p_action not in('accept','remove') then return 'unavailable'; end if;
 -- Maintain lock order: post then tag, matching create.
 perform 1 from public.feed_posts where id=p_post for update;
 if not found then return 'unavailable'; end if;
 select * into tag from public.hoopfeed_identity_tags where post_id=p_post and tagged_id=p_target and kind=p_kind and media_index=p_index for update;
 if not found or p_actor not in(tag.author_id,tag.tagged_id) then return 'unavailable'; end if;
 if p_action='remove' then
  update public.hoopfeed_identity_tags set state='removed',updated_at=now()
   where post_id=p_post and tagged_id=p_target and kind=p_kind and media_index=p_index and state<>'removed';
  return 'removed';
 end if;
 if p_actor<>tag.tagged_id or tag.state='removed' or not public.hoopfeed_tag_pair_eligible(tag.author_id,tag.tagged_id)
 or not exists(select 1 from public.feed_posts p where p.id=p_post and p.author_id=tag.author_id and p.status='approved'
     and p.expires_at is null and p.shared_post_id is null and p.post_kind<>'story' and p.identity_tag_media_revision=tag.media_revision and public.hoopfeed_tag_storage_identity(p)=tag.storage_identity and (tag.kind<>'collaboration' or p.collaboration_revision=tag.collaboration_revision)) then return 'unavailable'; end if;
 if tag.state='accepted' then return 'duplicate'; end if;
 update public.hoopfeed_identity_tags set state='accepted',updated_at=now()
 where post_id=p_post and tagged_id=p_target and kind=p_kind and media_index=p_index and state='pending';
 return 'accepted';
end;
$$;
revoke all on function public.hoopfeed_tag_decide_candidate(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.hoopfeed_tag_decide_candidate(uuid,uuid,uuid,text,integer,text) to service_role;
-- Return references only to a verified participant. The future HTTP adapter
-- must additionally check the caller's actual feed_posts RLS and archive
-- state before disclosing any reference. No third-party profile listing yet.
create function public.hoopfeed_tag_list_candidate(p_actor uuid,p_post uuid default null)
returns table(post_id uuid,author_id uuid,tagged_id uuid,kind text,media_index integer,state text,created_at timestamptz)
language sql stable security invoker set search_path=''
as $$
 select t.post_id,t.author_id,t.tagged_id,t.kind,t.media_index,t.state,t.created_at
 from public.hoopfeed_identity_tags t join public.feed_posts p on p.id=t.post_id and p.author_id=t.author_id
 where p_actor in(t.author_id,t.tagged_id) and t.state in('pending','accepted')
   and (p_post is null or t.post_id=p_post)
   and p.status='approved' and p.expires_at is null and p.shared_post_id is null and p.post_kind<>'story'
   and p.identity_tag_media_revision=t.media_revision
   and (t.kind<>'collaboration' or p.collaboration_revision=t.collaboration_revision)
   and public.hoopfeed_tag_storage_identity(p)=t.storage_identity
   and public.hoopfeed_tag_pair_eligible(t.author_id,t.tagged_id)
   and not exists(select 1 from public.feed_post_archives a where a.post_id=t.post_id and a.user_id=p_actor)
 order by t.created_at desc,t.post_id,t.tagged_id,t.kind,t.media_index limit 50;
$$;
revoke all on function public.hoopfeed_tag_list_candidate(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hoopfeed_tag_list_candidate(uuid,uuid) to service_role;
-- The HTTP adapter supplies only posts proven visible via caller RLS.
-- Collaborators credit the same original post and gain no write or audience rights.
create function public.hoopfeed_collaborators_candidate(p_viewer uuid,p_posts uuid[])
returns table(post_id uuid,profile_id uuid,username text)
language sql stable security invoker set search_path=''
as $$
 select t.post_id,t.tagged_id,c.username
 from public.hoopfeed_identity_tags t
 join public.feed_posts p on p.id=t.post_id and p.author_id=t.author_id
 join public.profiles c on c.id=t.tagged_id
 where p_viewer is not null and cardinality(p_posts) between 1 and 25
 and t.post_id=any(p_posts) and t.kind='collaboration' and t.state='accepted'
 and p.status='approved' and p.expires_at is null and p.shared_post_id is null and p.post_kind<>'story'
 and p.identity_tag_media_revision=t.media_revision and p.collaboration_revision=t.collaboration_revision
 and public.hoopfeed_tag_storage_identity(p)=t.storage_identity
 and public.hoopfeed_tag_pair_eligible(t.author_id,t.tagged_id)
 and not exists(select from public.user_blocks b
   where (b.blocker_id=p_viewer and b.blocked_id=t.tagged_id) or (b.blocker_id=t.tagged_id and b.blocked_id=p_viewer))
 and c.username ~ '^[A-Za-z0-9_]{3,20}$'
 order by t.post_id,t.created_at,t.tagged_id;
$$;
revoke all on function public.hoopfeed_collaborators_candidate(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.hoopfeed_collaborators_candidate(uuid,uuid[]) to service_role;
commit;

-- Candidate for isolated rehearsal. Depends on the canonical bookmark and active-session policies.
begin;

create table public.feed_bookmark_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60 and name !~ '[[:cntrl:]]'),
  unique (id, user_id)
);
create unique index feed_bookmark_collection_name on public.feed_bookmark_collections (user_id, lower(name));

create table public.feed_bookmark_collection_items (
  collection_id uuid not null,
  post_id uuid not null,
  user_id uuid not null default auth.uid(),
  primary key (collection_id, post_id),
  foreign key (collection_id,user_id) references public.feed_bookmark_collections(id,user_id) on delete cascade,
  foreign key (post_id,user_id) references public.feed_post_bookmarks(post_id,user_id) on delete cascade
);
create index feed_bookmark_collection_items_bookmark on public.feed_bookmark_collection_items(post_id,user_id);

alter table public.feed_bookmark_collections enable row level security;
alter table public.feed_bookmark_collection_items enable row level security;
revoke all on public.feed_bookmark_collections, public.feed_bookmark_collection_items from public, anon, authenticated;
grant select, delete on public.feed_bookmark_collections, public.feed_bookmark_collection_items to authenticated;
grant insert (name), update (name) on public.feed_bookmark_collections to authenticated;
grant insert (collection_id,post_id) on public.feed_bookmark_collection_items to authenticated;

create policy owner_collections on public.feed_bookmark_collections for all to authenticated
using (user_id = (select auth.uid()) and (select public.confirm_active_account_session()) and (select hoopcheck_security.mfa_satisfied()))
with check (user_id = (select auth.uid()) and (select public.confirm_active_account_session()) and (select hoopcheck_security.mfa_satisfied()));
create policy read_collection_items on public.feed_bookmark_collection_items for select to authenticated using (
  user_id = (select auth.uid()) and (select public.confirm_active_account_session()) and (select hoopcheck_security.mfa_satisfied())
);
create policy remove_collection_items on public.feed_bookmark_collection_items for delete to authenticated using (
  user_id = (select auth.uid()) and (select public.confirm_active_account_session()) and (select hoopcheck_security.mfa_satisfied())
);
create policy add_collection_items on public.feed_bookmark_collection_items for insert to authenticated with check (
  user_id = (select auth.uid()) and (select public.confirm_active_account_session()) and (select hoopcheck_security.mfa_satisfied())
  and (select public.can_use_unified_hoopfeed())
  and exists (
    select from public.feed_bookmark_collections c
    where c.id=collection_id and c.user_id=(select auth.uid())
  )
  and exists (
    select from public.feed_posts p where p.id=post_id and p.status='approved'
    and p.post_kind <> 'story' and (p.expires_at is null or p.expires_at > now())
  )
  and not exists (
    select from public.feed_post_archives a where a.user_id=(select auth.uid()) and a.post_id=feed_bookmark_collection_items.post_id
  )
);
commit;

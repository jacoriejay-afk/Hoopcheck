-- Isolated rehearsal rollback only. Destructive after tag creation; no production authorization.
begin;
drop function public.hoopfeed_collaborators_candidate(uuid,uuid[]);
drop function public.hoopfeed_tag_list_candidate(uuid,uuid);
drop function public.hoopfeed_tag_decide_candidate(uuid,uuid,uuid,text,integer,text);
drop function public.hoopfeed_tag_create_candidate(uuid,uuid,uuid,text,integer);
drop function public.hoopfeed_tag_pair_eligible(uuid,uuid);
drop function public.hoopfeed_tag_storage_identity(public.feed_posts);
drop table public.hoopfeed_identity_tags;
drop trigger zz_identity_tag_media_revision_guard on public.feed_posts;
drop function public.hoopfeed_tag_media_revision_guard();
alter table public.feed_posts drop column identity_tag_media_revision, drop column collaboration_revision;
commit;

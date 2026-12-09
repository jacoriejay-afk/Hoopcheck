-- Isolated rehearsal rollback only. Destructive after tag creation; no production authorization.
begin;
drop function public.hoopfeed_tag_list_candidate(uuid,uuid);
drop function public.hoopfeed_tag_decide_candidate(uuid,uuid,uuid,text,integer,text);
drop function public.hoopfeed_tag_create_candidate(uuid,uuid,uuid,text,integer);
drop function public.hoopfeed_tag_pair_eligible(uuid,uuid);
drop table public.hoopfeed_identity_tags;
commit;

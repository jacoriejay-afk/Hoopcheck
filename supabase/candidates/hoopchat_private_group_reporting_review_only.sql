-- REVIEW ONLY: no content copied from the transcript. Existing confidential
-- security tickets retain their existing Staff/owner authorization boundaries.
begin;
create function public.hoopchat_report_private_group_message(p_group uuid,p_message uuid,p_report uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; reason text:=btrim(p_reason); detail text; receipt uuid;
begin
 m:=hoopcheck_private_group.member(p_group,v);
 if p_report is null or reason is null or char_length(reason) not between 10 and 500 or reason ~ '[[:cntrl:]]' then
  raise exception 'Invalid private report' using errcode='22023';
 end if;
 if not exists(select 1 from hoopcheck_private_group.messages q
      where q.group_id=p_group and q.id=p_message and q.sender_id<>v and q.created_at>=m.joined_at
      and hoopcheck_private_group.may_see(v,q.sender_id)) then
  raise exception 'Private group report unavailable' using errcode='42501';
 end if;
 detail:='Private group: '||p_group::text||E'\nMessage: '||p_message::text||E'\nReason: '||reason;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text,734017));
 select id into receipt from public.support_tickets where id=p_report and requester_id=v and category='security' and
  subject='Report a private HoopChat group message' and description=detail;
 if found then return receipt; end if;
 if (select count(*) from public.support_tickets where requester_id=v and
  subject='Report a private HoopChat group message' and created_at>clock_timestamp()-interval '1 hour')>=5 then
  raise exception 'Private group report unavailable' using errcode='54000';
 end if;
 insert into public.support_tickets(id,requester_id,subject,category,priority,description)
  values(p_report,v,'Report a private HoopChat group message','security','normal',detail)
  on conflict(id) do nothing returning id into receipt;
 if receipt is null then raise exception 'Private group report unavailable' using errcode='42501'; end if;
 return receipt;
end $$;
revoke all on function public.hoopchat_report_private_group_message(uuid,uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.hoopchat_report_private_group_message(uuid,uuid,uuid,text) to authenticated;
commit;

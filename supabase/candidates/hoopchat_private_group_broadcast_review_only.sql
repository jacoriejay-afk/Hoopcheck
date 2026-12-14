-- REVIEW ONLY, optional after the exact private group text candidate.
-- Require approved Supabase Realtime configuration and signed-client testing.
-- An opaque invalidation is addressed to a verified *session*, never a room.
-- Each emit reselects membership, blocks, and active sessions; a joined
-- websocket for a removed member or revoked session receives no later events.
do $$ begin
 if to_regclass('realtime.messages') is null
    or to_regprocedure('realtime.topic()') is null
    or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null
    or to_regclass('auth.sessions') is null
    or to_regclass('auth.users') is null
    or to_regclass('hoopcheck_deletion_private.frozen_accounts') is null
    or to_regclass('hoopcheck_private_group.reactions') is null
    or not exists(select 1 from pg_catalog.pg_class where oid='realtime.messages'::regclass and relrowsecurity)
 then raise exception 'Private group broadcast prerequisites are not confirmed'; end if;
end $$;

create function public.hoopchat_private_group_topic_allowed(p_topic text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(
   p_topic=('hoopchat-pg-session:' || (auth.jwt()->>'session_id'))
   and (auth.jwt()->>'session_id') ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   and auth.uid() is not null
   and public.confirm_active_account_session() is true
   and hoopcheck_security.mfa_satisfied() is true
   and hoopcheck_private_group.eligible(auth.uid()), false);
$$;
revoke all on function public.hoopchat_private_group_topic_allowed(text) from public,anon,authenticated,service_role;
grant execute on function public.hoopchat_private_group_topic_allowed(text) to authenticated;

-- Restrictive policies isolate the namespace even if a more general
-- Supabase Realtime policy already permits the same operations.
create policy hoopchat_pg_own_broadcast_receive on realtime.messages
 for select to authenticated using (
   extension='broadcast' and (select public.hoopchat_private_group_topic_allowed(realtime.topic()))
 );
create policy hoopchat_pg_broadcast_namespace_read on realtime.messages as restrictive
 for select to authenticated using (
   case when split_part((select realtime.topic()),':',1)='hoopchat-pg-session'
     or split_part(topic,':',1)='hoopchat-pg-session'
   then extension='broadcast' and topic=(select realtime.topic())
    and (select public.hoopchat_private_group_topic_allowed(realtime.topic()))
   else true end
 );
create policy hoopchat_pg_broadcast_namespace_anon_read on realtime.messages as restrictive
 for select to anon using (
   coalesce(split_part((select realtime.topic()),':',1),'')<>'hoopchat-pg-session'
   and coalesce(split_part(topic,':',1),'')<>'hoopchat-pg-session'
 );
create policy hoopchat_pg_broadcast_namespace_insert on realtime.messages as restrictive
 for insert to anon,authenticated with check (
   coalesce(split_part((select realtime.topic()),':',1),'')<>'hoopchat-pg-session'
   and coalesce(split_part(topic,':',1),'')<>'hoopchat-pg-session'
 );

create function hoopcheck_private_group.emit_invalidation() returns trigger
language plpgsql security definer set search_path='' as $$
declare g uuid; originator uuid; recipient record;
begin
 if tg_table_name='messages' then
   g := new.group_id; originator := new.sender_id;
 elsif tg_op='DELETE' then
   g := old.group_id; originator := old.actor_id;
 else
   g := new.group_id; originator := new.actor_id;
 end if;
 -- A reaction cascade during account/group removal must not emit activity.
 if not exists(select 1 from hoopcheck_private_group.members m where m.group_id=g and m.user_id=originator)
   or not hoopcheck_private_group.eligible(originator) then return null; end if;
 for recipient in
   select s.id from hoopcheck_private_group.members m join auth.users u on u.id=m.user_id
   cross join lateral (
     select active.id from auth.sessions active where active.user_id=u.id
       and (active.not_after is null or active.not_after>now())
       order by active.created_at desc nulls last,active.id limit 2
   ) s
   where m.group_id=g and u.role='authenticated' and (u.banned_until is null or u.banned_until<=now())
     and not exists(select 1 from hoopcheck_deletion_private.frozen_accounts f where f.owner_id=u.id)
     and hoopcheck_private_group.may_see(originator,u.id)
 loop
   begin
     perform realtime.send('{}'::jsonb,'invalidate','hoopchat-pg-session:' || recipient.id::text,true);
   exception when others then
     -- Presence of optional socket workers must not prevent a durable send.
     raise warning 'Private-group invalidation unavailable';
   end;
 end loop;
 return null;
end $$;
revoke all on function hoopcheck_private_group.emit_invalidation() from public,anon,authenticated,service_role;
create trigger private_group_message_hint after insert on hoopcheck_private_group.messages
 for each row execute function hoopcheck_private_group.emit_invalidation();
create trigger private_group_reaction_hint after insert or delete on hoopcheck_private_group.reactions
 for each row execute function hoopcheck_private_group.emit_invalidation();

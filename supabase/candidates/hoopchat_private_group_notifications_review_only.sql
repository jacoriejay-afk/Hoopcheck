-- REVIEW ONLY: apply on disposable Auth/RLS schema solely after private groups.
-- Disabled by default. No backfill, hosted job, key, push or provider action.
begin;
set local lock_timeout='4s';
set local statement_timeout='20s';
do $$ begin
 if to_regclass('hoopcheck_private_group.messages') is null
   or to_regclass('public.user_preferences') is null
   or to_regclass('hoopcheck_deletion_private.frozen_accounts') is null
   or to_regprocedure('hoopcheck_private_group.actor()') is null
   or not exists(select 1 from pg_class where oid='public.notifications'::regclass and relrowsecurity)
 then raise exception 'Verify private-group notification prerequisites'; end if;
end $$;

-- Compose with existing, independently reviewed notification types.
do $constraints$ declare c record; begin
 if (select count(*) from pg_constraint
   where conrelid='public.notifications'::regclass and contype='c' and convalidated
    and conname in ('notifications_target_type_check','notifications_notification_type_check'))<>2
 then raise exception 'Notification type constraints have drifted'; end if;
 for c in select conname,pg_get_expr(conbin,conrelid) expression from pg_constraint
 where conrelid='public.notifications'::regclass and contype='c' and convalidated
   and conname in ('notifications_target_type_check','notifications_notification_type_check')
 loop
   execute format('alter table public.notifications drop constraint %I',c.conname);
   execute format('alter table public.notifications add constraint %I check ((%s) or %s)',c.conname,c.expression,
     case c.conname when 'notifications_target_type_check' then 'target_type = ''private_group_event'''
     else 'notification_type = ''private_group_message''' end);
 end loop;
end $constraints$;
alter table public.notifications add constraint private_group_notice_pair
 check ((target_type='private_group_event')=(notification_type='private_group_message'));
alter table public.notifications add constraint private_group_notice_generic_fields
 check (target_type<>'private_group_event' or (target_id=id and title='New HoopChat group message' and body='Open HoopChat to view your private message.'));

create table hoopcheck_private_group.notification_config(
 singleton boolean primary key default true check(singleton), enabled boolean not null default false
);
insert into hoopcheck_private_group.notification_config default values;
alter table hoopcheck_private_group.members add column notifications_muted boolean not null default false;
create table hoopcheck_private_group.notification_events(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null,
 message_id uuid not null,
 recipient_id uuid not null,
 unique(group_id,message_id,recipient_id),
 foreign key(group_id,message_id) references hoopcheck_private_group.messages(group_id,id) on delete cascade,
 foreign key(group_id,recipient_id) references hoopcheck_private_group.members(group_id,user_id) on delete cascade
);
create index private_group_notification_recipient on hoopcheck_private_group.notification_events(group_id,recipient_id);
alter table hoopcheck_private_group.notification_events enable row level security;
alter table hoopcheck_private_group.notification_config enable row level security;
revoke all on hoopcheck_private_group.notification_config,hoopcheck_private_group.notification_events from public,anon,authenticated,service_role;

-- This private definer-callee never trusts network input as identity. The
-- caller-facing functions additionally check actor() and use auth.uid().
create function hoopcheck_private_group.notification_visible(p_recipient uuid,p_event_id uuid,p_unread boolean default false)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(
  select 1 from hoopcheck_private_group.notification_events e
  join hoopcheck_private_group.messages x on x.group_id=e.group_id and x.id=e.message_id
  join hoopcheck_private_group.members m on m.group_id=e.group_id and m.user_id=e.recipient_id
  join public.user_preferences p on p.user_id=e.recipient_id and p.notifications_enabled is true
  where e.id=p_event_id and e.recipient_id=p_recipient and not m.notifications_muted
    and exists(select 1 from hoopcheck_private_group.notification_config where enabled)
    and x.sender_id<>p_recipient and x.created_at>=m.joined_at
    and hoopcheck_private_group.eligible(p_recipient)
    and not exists(select 1 from hoopcheck_deletion_private.frozen_accounts f where f.owner_id in (p_recipient,x.sender_id))
    and hoopcheck_private_group.may_see(p_recipient,x.sender_id)
    and (p_unread is false or (
      (m.read_at is null or (x.created_at,x.id)>(m.read_at,m.read_id))
      and exists(select 1 from public.notifications n where n.id=e.id and n.target_id=e.id and n.user_id=p_recipient
        and n.target_type='private_group_event' and n.notification_type='private_group_message' and n.read_at is null)
    ))
 );
$$;
revoke all on function hoopcheck_private_group.notification_visible(uuid,uuid,boolean) from public,anon,authenticated,service_role;

create function public.hoopchat_private_group_notification_target(p_event_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid; found_group uuid;
begin
 v:=hoopcheck_private_group.actor();
 if not hoopcheck_private_group.notification_visible(v,p_event_id,false) then return null; end if;
 select group_id into found_group from hoopcheck_private_group.notification_events where id=p_event_id and recipient_id=v;
 if found_group is null then return null; end if;
 return jsonb_build_object('group_id',found_group);
exception when insufficient_privilege then return null;
end $$;
create function public.hoopchat_private_group_notification_preferences(p_group_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid:=hoopcheck_private_group.actor(); muted boolean;
begin
 select m.notifications_muted into muted from hoopcheck_private_group.members m where m.group_id=p_group_id and m.user_id=v;
 if not found then raise exception 'Private group access unavailable' using errcode='42501'; end if;
 return jsonb_build_object('muted',muted);
end $$;
create function public.hoopchat_private_group_notification_set(p_group_id uuid,p_muted boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare v uuid:=hoopcheck_private_group.actor();
begin
 if p_muted is null then raise exception 'Invalid notification preference' using errcode='22023'; end if;
 perform hoopcheck_private_group.lock_group(p_group_id);
 update hoopcheck_private_group.members set notifications_muted=p_muted where group_id=p_group_id and user_id=v;
 if not found then raise exception 'Private group access unavailable' using errcode='42501'; end if;
 -- Mute also ends pending delivery, so unmuting does not send the backlog.
 if p_muted then
  update public.notifications n set read_at=clock_timestamp() from hoopcheck_private_group.notification_events e
   where e.group_id=p_group_id and e.recipient_id=v and n.user_id=v and n.id=e.id and n.target_id=e.id
     and n.target_type='private_group_event' and n.notification_type='private_group_message' and n.read_at is null;
 end if;
 return true;
end $$;
revoke all on function public.hoopchat_private_group_notification_target(uuid),public.hoopchat_private_group_notification_preferences(uuid),
 public.hoopchat_private_group_notification_set(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.hoopchat_private_group_notification_target(uuid),public.hoopchat_private_group_notification_preferences(uuid),
 public.hoopchat_private_group_notification_set(uuid,boolean) to authenticated;

create policy private_group_notice_guard on public.notifications as restrictive for all to authenticated
 using(target_type<>'private_group_event' or (user_id=(select auth.uid()) and public.hoopchat_private_group_notification_target(target_id) is not null))
 with check(target_type<>'private_group_event' or (user_id=(select auth.uid()) and public.hoopchat_private_group_notification_target(target_id) is not null));
-- Existing grants can include UPDATE of the whole table. Do not allow a
-- private event to be reassigned, rewritten or converted to another type.
create function hoopcheck_private_group.immutable_notice()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.target_type='private_group_event' or new.target_type='private_group_event' then
  if (to_jsonb(new)-'read_at') is distinct from (to_jsonb(old)-'read_at')
   or (old.read_at is not null and new.read_at is distinct from old.read_at)
  then raise exception 'Private group alert may only be marked read' using errcode='42501'; end if;
 end if;
 return new;
end $$;
create trigger private_group_immutable_notice before update on public.notifications
 for each row execute function hoopcheck_private_group.immutable_notice();

create function hoopcheck_private_group.enqueue_message_notices()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from hoopcheck_private_group.notification_config where enabled)
   or auth.uid() is distinct from new.sender_id
   or public.confirm_active_account_session() is not true or hoopcheck_security.mfa_satisfied() is not true
   or not hoopcheck_private_group.eligible(new.sender_id)
 then return new; end if;
 with queued as (
  insert into hoopcheck_private_group.notification_events(group_id,message_id,recipient_id)
  select new.group_id,new.id,m.user_id
   from hoopcheck_private_group.members m join public.user_preferences p on p.user_id=m.user_id and p.notifications_enabled is true
   where m.group_id=new.group_id and m.user_id<>new.sender_id and not m.notifications_muted and m.joined_at<=new.created_at
    and not exists(select 1 from hoopcheck_deletion_private.frozen_accounts f where f.owner_id=m.user_id)
    and hoopcheck_private_group.may_see(new.sender_id,m.user_id)
  on conflict(group_id,message_id,recipient_id) do nothing
  returning id,recipient_id
 )
 insert into public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
 select id,recipient_id,'private_group_event',id,'private_group_message','New HoopChat group message','Open HoopChat to view your private message.'
 from queued;
 return new;
end $$;
create trigger private_group_enqueue_alert after insert on hoopcheck_private_group.messages
 for each row execute function hoopcheck_private_group.enqueue_message_notices();
create function hoopcheck_private_group.acknowledge_group_notices()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.read_at is null then return new; end if;
 update public.notifications n set read_at=clock_timestamp()
 from hoopcheck_private_group.notification_events e
 join hoopcheck_private_group.messages x on x.group_id=e.group_id and x.id=e.message_id
 where e.group_id=new.group_id and e.recipient_id=new.user_id and n.user_id=new.user_id
   and n.id=e.id and n.target_id=e.id and n.target_type='private_group_event' and n.notification_type='private_group_message'
   and n.read_at is null and (x.created_at,x.id)<=(new.read_at,new.read_id);
 return new;
end $$;
create trigger private_group_acknowledge_alerts after update of read_at,read_id on hoopcheck_private_group.members
 for each row execute function hoopcheck_private_group.acknowledge_group_notices();
create function hoopcheck_private_group.remove_group_notice()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.notifications where id=old.id and target_id=old.id and user_id=old.recipient_id
   and target_type='private_group_event' and notification_type='private_group_message';
 return old;
end $$;
create trigger private_group_remove_alert after delete on hoopcheck_private_group.notification_events
 for each row execute function hoopcheck_private_group.remove_group_notice();
revoke all on function hoopcheck_private_group.immutable_notice(),hoopcheck_private_group.enqueue_message_notices(),
 hoopcheck_private_group.acknowledge_group_notices(),hoopcheck_private_group.remove_group_notice() from public,anon,authenticated,service_role;
commit;

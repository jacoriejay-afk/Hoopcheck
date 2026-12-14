-- REVIEW ONLY. Apply transactionally to an approved disposable schema first.
-- Requires established confirmed-session, MFA, profile/age, block and contact
-- boundaries. Does not register any table with Supabase Realtime or add grants
-- for anon/service_role. A production review/activation is a separate decision.
do $$ begin
  if to_regprocedure('public.confirm_active_account_session()') is null
    or to_regprocedure('hoopcheck_security.mfa_satisfied()') is null
    or to_regclass('public.user_blocks') is null
    or to_regclass('public.player_contact_requests') is null
    or to_regclass('public.account_deletion_requests') is null then
    raise exception 'Verify private chat prerequisites first';
  end if;
end $$;
create schema hoopcheck_private_group;
revoke all on schema hoopcheck_private_group from public, anon, authenticated, service_role;

create table hoopcheck_private_group.groups(
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(name) between 1 and 80),
 creator_id uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default clock_timestamp()
);
create table hoopcheck_private_group.members(
 group_id uuid not null references hoopcheck_private_group.groups(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 role text not null check(role in ('owner','admin','member')),
 joined_at timestamptz not null default clock_timestamp(),
 read_at timestamptz,
 read_id uuid,
 primary key(group_id,user_id)
);
create unique index private_group_one_owner on hoopcheck_private_group.members(group_id) where role='owner';
create index private_group_members_user on hoopcheck_private_group.members(user_id,group_id);
create table hoopcheck_private_group.invites(
 group_id uuid not null references hoopcheck_private_group.groups(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 inviter_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 primary key(group_id,user_id)
);
create index private_group_invites_user on hoopcheck_private_group.invites(user_id,created_at);
create table hoopcheck_private_group.messages(
 group_id uuid not null references hoopcheck_private_group.groups(id) on delete cascade,
 id uuid not null,
 sender_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 1200),
 created_at timestamptz not null default clock_timestamp(),
 reply_to_id uuid,
 primary key(group_id,id),
 foreign key(group_id,reply_to_id) references hoopcheck_private_group.messages(group_id,id) on delete set null (reply_to_id),
 check(reply_to_id is null or reply_to_id<>id)
);
create index private_group_messages_page on hoopcheck_private_group.messages(group_id,created_at desc,id desc);
create index private_group_messages_sender on hoopcheck_private_group.messages(sender_id,created_at);
create index private_group_replies_target on hoopcheck_private_group.messages(group_id,reply_to_id) where reply_to_id is not null;
create table hoopcheck_private_group.reactions(
 group_id uuid not null,
 message_id uuid not null,
 actor_id uuid not null,
 emoji text not null check(emoji in ('👍','❤️','🔥','🏀','👏')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(group_id,message_id,actor_id,emoji),
 foreign key(group_id,message_id) references hoopcheck_private_group.messages(group_id,id) on delete cascade,
 foreign key(group_id,actor_id) references hoopcheck_private_group.members(group_id,user_id) on delete cascade
);
create index private_group_reactions_actor on hoopcheck_private_group.reactions(group_id,actor_id);
create table hoopcheck_private_group.typing(
 group_id uuid not null,
 actor_id uuid not null,
 expires_at timestamptz not null,
 primary key(group_id,actor_id),
 foreign key(group_id,actor_id) references hoopcheck_private_group.members(group_id,user_id) on delete cascade
);
create table hoopcheck_private_group.quota(
 user_id uuid not null references public.profiles(id) on delete cascade,
 action text not null check(action in ('create','invite','send','react')),
 bucket bigint not null,
 used integer not null check(used between 1 and 30),
 primary key(user_id,action)
);
alter table hoopcheck_private_group.groups enable row level security;
alter table hoopcheck_private_group.members enable row level security;
alter table hoopcheck_private_group.invites enable row level security;
alter table hoopcheck_private_group.messages enable row level security;
alter table hoopcheck_private_group.quota enable row level security;
alter table hoopcheck_private_group.reactions enable row level security;
alter table hoopcheck_private_group.typing enable row level security;
revoke all on all tables in schema hoopcheck_private_group from public, anon, authenticated, service_role;

create function hoopcheck_private_group.eligible(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=p_user and p.is_adult is true and p.moderation_status is distinct from 'suspended')
 and not exists(select 1 from public.account_deletion_requests d where d.user_id=p_user and d.status in ('pending','processing','failed','completed'));
$$;
create function hoopcheck_private_group.actor() returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare v uuid := auth.uid();
begin
 if v is null or public.confirm_active_account_session() is not true
    or hoopcheck_security.mfa_satisfied() is not true
    or not hoopcheck_private_group.eligible(v) then
   raise exception 'Private group access unavailable' using errcode='42501';
 end if;
 return v;
end $$;
create function hoopcheck_private_group.may_see(p_viewer uuid,p_other uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select hoopcheck_private_group.eligible(p_other)
 and not exists(select 1 from public.user_blocks b
   where (b.blocker_id=p_viewer and b.blocked_id=p_other) or (b.blocker_id=p_other and b.blocked_id=p_viewer));
$$;
create function hoopcheck_private_group.accepted_contact(p_left uuid,p_right uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.player_contact_requests r where r.status='accepted' and
   ((r.requester_id=p_left and r.player_id=p_right) or (r.requester_id=p_right and r.player_id=p_left)));
$$;
create function hoopcheck_private_group.member(p_group uuid,p_actor uuid)
returns hoopcheck_private_group.members
language plpgsql stable security invoker set search_path='' as $$
declare m hoopcheck_private_group.members;
begin
 select * into m from hoopcheck_private_group.members where group_id=p_group and user_id=p_actor;
 if not found then raise exception 'Private group access unavailable' using errcode='42501'; end if;
 return m;
end $$;
create function hoopcheck_private_group.lock_group(p_group uuid) returns void
language sql volatile security invoker set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_group::text,734011));
$$;
create function hoopcheck_private_group.lock_membership_limit(p_actor uuid) returns void
language plpgsql volatile security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text,734012));
 if (select count(*) from hoopcheck_private_group.members where user_id=p_actor)>=50 then
  raise exception 'Private group membership limit reached' using errcode='54000';
 end if;
end $$;
create function hoopcheck_private_group.take_quota(p_actor uuid,p_action text,p_seconds integer,p_limit integer) returns void
language plpgsql volatile security invoker set search_path='' as $$
declare slot_moment bigint := floor(extract(epoch from clock_timestamp())/p_seconds)::bigint;
begin
 insert into hoopcheck_private_group.quota as old(user_id,action,bucket,used) values(p_actor,p_action,slot_moment,1)
 on conflict(user_id,action) do update set bucket=excluded.bucket,
  used=case when old.bucket=excluded.bucket then old.used+1 else 1 end
 where old.bucket<excluded.bucket or (old.bucket=excluded.bucket and old.used<p_limit);
 if not found then raise exception 'Private group action limit reached. Try again later.' using errcode='54000'; end if;
end $$;
revoke all on all functions in schema hoopcheck_private_group from public, anon, authenticated, service_role;

create function public.hoopchat_private_group_create(p_name text,p_group_id uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); new_id uuid; n text := btrim(p_name);
begin
 if n is null or char_length(n) not between 1 and 80 or n ~ '[[:cntrl:]]' then
  raise exception 'Invalid private group name' using errcode='22023';
 end if;
 if p_group_id is not null then
  perform hoopcheck_private_group.lock_group(p_group_id);
  if exists(select 1 from hoopcheck_private_group.groups where id=p_group_id) then
   if exists(select 1 from hoopcheck_private_group.groups g
      join hoopcheck_private_group.members m on m.group_id=g.id
      where g.id=p_group_id and g.creator_id=v and g.name=n and m.user_id=v and m.role='owner') then
    return p_group_id;
   end if;
   raise exception 'Private group creation could not be confirmed' using errcode='22023';
  end if;
 end if;
 perform hoopcheck_private_group.lock_membership_limit(v);
 if (select count(*) from hoopcheck_private_group.members where user_id=v and role='owner')>=10 then
  raise exception 'Private group ownership limit reached' using errcode='54000';
 end if;
 perform hoopcheck_private_group.take_quota(v,'create',86400,6);
 insert into hoopcheck_private_group.groups(id,name,creator_id) values(coalesce(p_group_id,gen_random_uuid()),n,v) returning id into new_id;
 insert into hoopcheck_private_group.members(group_id,user_id,role) values(new_id,v,'owner');
 return new_id;
end $$;

create function public.hoopchat_private_group_invite(p_group_id uuid,p_user_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); m hoopcheck_private_group.members;
begin
 perform hoopcheck_private_group.lock_group(p_group_id);
 m := hoopcheck_private_group.member(p_group_id,v);
 if m.role not in ('owner','admin') or p_user_id is null or p_user_id=v
    or not hoopcheck_private_group.may_see(v,p_user_id)
    or not hoopcheck_private_group.accepted_contact(v,p_user_id) then
  raise exception 'Private group invitation unavailable' using errcode='42501';
 end if;
 if exists(select 1 from hoopcheck_private_group.members where group_id=p_group_id and user_id=p_user_id)
   or exists(select 1 from hoopcheck_private_group.invites where group_id=p_group_id and user_id=p_user_id and created_at>now()-interval '7 days') then return true; end if;
 delete from hoopcheck_private_group.invites where group_id=p_group_id and created_at<=now()-interval '7 days';
 if (select count(*) from hoopcheck_private_group.members where group_id=p_group_id)
    +(select count(*) from hoopcheck_private_group.invites where group_id=p_group_id)>=30 then
  raise exception 'Private group capacity reached' using errcode='54000';
 end if;
 -- Bound inbound invitations account-wide; take the same recipient lock
 -- used for membership changes after the per-group lock to avoid inversion.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,734012));
 if (select count(*) from hoopcheck_private_group.invites where user_id=p_user_id and created_at>now()-interval '7 days')>=50 then
  raise exception 'Private group invitation unavailable' using errcode='42501';
 end if;
 perform hoopcheck_private_group.take_quota(v,'invite',86400,20);
 insert into hoopcheck_private_group.invites(group_id,user_id,inviter_id) values(p_group_id,p_user_id,v);
 return true;
end $$;

create function public.hoopchat_private_group_respond(p_group_id uuid,p_accept boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); invitation hoopcheck_private_group.invites;
begin
 if p_accept is null then raise exception 'Invalid invitation response' using errcode='22023'; end if;
 perform hoopcheck_private_group.lock_group(p_group_id);
 select * into invitation from hoopcheck_private_group.invites where group_id=p_group_id and user_id=v;
 if not found then return p_accept and exists(select 1 from hoopcheck_private_group.members where group_id=p_group_id and user_id=v); end if;
 if p_accept then
  if invitation.created_at<=now()-interval '7 days'
   or not hoopcheck_private_group.may_see(v,invitation.inviter_id)
   or not hoopcheck_private_group.accepted_contact(v,invitation.inviter_id)
   or not exists(select 1 from hoopcheck_private_group.members where group_id=p_group_id and user_id=invitation.inviter_id and role in ('owner','admin'))
  then return false; end if;
  perform hoopcheck_private_group.lock_membership_limit(v);
  insert into hoopcheck_private_group.members(group_id,user_id,role) values(p_group_id,v,'member')
   on conflict(group_id,user_id) do nothing;
 end if;
 delete from hoopcheck_private_group.invites where group_id=p_group_id and user_id=v;
 return true;
end $$;

create function public.hoopchat_private_group_send(p_group_id uuid,p_message_id uuid,p_body text,p_reply_to_id uuid default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); text_body text := btrim(p_body); existing hoopcheck_private_group.messages; m hoopcheck_private_group.members;
begin
 if p_message_id is null or p_message_id=p_reply_to_id or text_body is null or char_length(text_body) not between 1 and 1200 then
  raise exception 'Invalid private group message' using errcode='22023';
 end if;
 perform hoopcheck_private_group.lock_group(p_group_id);
 m := hoopcheck_private_group.member(p_group_id,v);
 select * into existing from hoopcheck_private_group.messages where group_id=p_group_id and id=p_message_id;
 if found then
  if existing.sender_id=v and existing.created_at>=m.joined_at and existing.body=text_body and existing.reply_to_id is not distinct from p_reply_to_id then return true; end if;
  raise exception 'Private group delivery could not be confirmed' using errcode='22023';
 end if;
 if p_reply_to_id is not null and not exists(select 1 from hoopcheck_private_group.messages x
  where x.group_id=p_group_id and x.id=p_reply_to_id and x.created_at>=m.joined_at and hoopcheck_private_group.may_see(v,x.sender_id))
 then raise exception 'Private group reply unavailable' using errcode='42501'; end if;
 perform hoopcheck_private_group.take_quota(v,'send',60,30);
 insert into hoopcheck_private_group.messages(group_id,id,sender_id,body,reply_to_id) values(p_group_id,p_message_id,v,text_body,p_reply_to_id);
 delete from hoopcheck_private_group.typing where group_id=p_group_id and actor_id=v;
 return true;
end $$;

create function public.hoopchat_private_group_members(p_group_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor();
begin
 perform hoopcheck_private_group.member(p_group_id,v);
 return coalesce((select jsonb_agg(jsonb_build_object('user_id',m.user_id,'role',m.role,'display_name',p.display_name) order by m.joined_at,m.user_id)
   from hoopcheck_private_group.members m join public.profiles p on p.id=m.user_id
   where m.group_id=p_group_id and hoopcheck_private_group.may_see(v,m.user_id)),'[]'::jsonb);
end $$;

create function public.hoopchat_private_group_manage(p_group_id uuid,p_user_id uuid,p_action text) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); m hoopcheck_private_group.members; target_role text;
begin
 perform hoopcheck_private_group.lock_group(p_group_id);
 m := hoopcheck_private_group.member(p_group_id,v);
 select role into target_role from hoopcheck_private_group.members where group_id=p_group_id and user_id=p_user_id;
 if target_role is null or target_role='owner' then raise exception 'Private group action unavailable' using errcode='42501'; end if;
 if (p_action='leave' and p_user_id=v)
 or (p_action='remove' and p_user_id<>v and (m.role='owner' or (m.role='admin' and target_role='member'))) then
  delete from hoopcheck_private_group.members where group_id=p_group_id and user_id=p_user_id;
  delete from hoopcheck_private_group.invites where group_id=p_group_id and (inviter_id=p_user_id or user_id=p_user_id);
  return true;
 end if;
 if p_action in ('admin','member') and m.role='owner' and p_user_id<>v then
  update hoopcheck_private_group.members set role=p_action where group_id=p_group_id and user_id=p_user_id;
  if p_action='member' then delete from hoopcheck_private_group.invites where group_id=p_group_id and inviter_id=p_user_id; end if;
  return true;
 end if;
 raise exception 'Private group action unavailable' using errcode='42501';
end $$;

create function public.hoopchat_private_group_messages(p_group_id uuid,p_before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); m hoopcheck_private_group.members; cursor_at timestamptz;
begin
 m := hoopcheck_private_group.member(p_group_id,v);
 if p_before_id is not null then
  select x.created_at into cursor_at from hoopcheck_private_group.messages x
   where x.group_id=p_group_id and x.id=p_before_id and x.created_at>=m.joined_at
     and hoopcheck_private_group.may_see(v,x.sender_id);
  if not found then raise exception 'Private group cursor unavailable' using errcode='22023'; end if;
 end if;
 return (
  with page as (
   select x.id,x.sender_id,x.body,x.created_at from hoopcheck_private_group.messages x
    where x.group_id=p_group_id and x.created_at>=m.joined_at
      and (cursor_at is null or (x.created_at,x.id)<(cursor_at,p_before_id))
      and hoopcheck_private_group.may_see(v,x.sender_id)
    order by x.created_at desc,x.id desc limit 51
  ), displayed as (
   select * from page order by created_at desc,id desc limit 50
  )
  select jsonb_build_object(
   'messages',coalesce((select jsonb_agg(to_jsonb(d) || jsonb_build_object(
      'reply_to_id',reply.id,'reply_preview',case when reply.id is not null then jsonb_build_object(
        'id',reply.id,'sender_id',reply.sender_id,'body',left(reply.body,160)) end,
      'reactions',reaction.items) order by d.created_at,d.id)
     from displayed d
     join hoopcheck_private_group.messages actual on actual.group_id=p_group_id and actual.id=d.id
     left join hoopcheck_private_group.messages reply on reply.group_id=p_group_id and reply.id=actual.reply_to_id
       and reply.created_at>=m.joined_at and hoopcheck_private_group.may_see(v,reply.sender_id)
     cross join lateral(select coalesce(jsonb_agg(jsonb_build_object(
       'emoji',r.emoji,'count',r.total,'reacted',r.reacted) order by r.emoji),'[]'::jsonb) items from (
       select x.emoji,count(*)::integer total,bool_or(x.actor_id=v) reacted
       from hoopcheck_private_group.reactions x
       where x.group_id=p_group_id and x.message_id=d.id and hoopcheck_private_group.may_see(v,x.actor_id)
       group by x.emoji
     ) r) reaction),'[]'::jsonb),
   'has_more',(select count(*)>50 from page))
 );
end $$;

create function public.hoopchat_private_group_read(p_group_id uuid,p_message_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); m hoopcheck_private_group.members; target_at timestamptz;
begin
 perform hoopcheck_private_group.lock_group(p_group_id);
 m := hoopcheck_private_group.member(p_group_id,v);
 select x.created_at into target_at from hoopcheck_private_group.messages x
  where x.group_id=p_group_id and x.id=p_message_id and x.created_at>=m.joined_at
   and hoopcheck_private_group.may_see(v,x.sender_id);
 if not found then return false; end if;
 update hoopcheck_private_group.members set read_at=target_at,read_id=p_message_id
  where group_id=p_group_id and user_id=v and (read_at is null or (read_at,read_id)<(target_at,p_message_id));
 return true;
end $$;

create function public.hoopchat_private_groups() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor();
begin
 return jsonb_build_object('groups',coalesce((
   select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'role',m.role,
     'unread_count',visible.unread_count,'last_message_at',recent.latest_at) order by recent.latest_at desc nulls last,g.created_at desc,g.id)
   from hoopcheck_private_group.members m
   join hoopcheck_private_group.groups g on g.id=m.group_id
   cross join lateral(select max(recent_row.created_at) latest_at from (
     select x.created_at from hoopcheck_private_group.messages x where x.group_id=m.group_id and x.created_at>=m.joined_at
       and hoopcheck_private_group.may_see(v,x.sender_id) order by x.created_at desc,x.id desc limit 1
   ) recent_row) recent
   cross join lateral(select count(*)::integer unread_count from (
     select 1 from hoopcheck_private_group.messages x where x.group_id=m.group_id and x.sender_id<>v and x.created_at>=m.joined_at
      and (m.read_at is null or (x.created_at,x.id)>(m.read_at,m.read_id))
      and hoopcheck_private_group.may_see(v,x.sender_id) limit 100
   ) unread_row) visible
   where m.user_id=v
 ),'[]'::jsonb),'invitations',coalesce((
   select jsonb_agg(jsonb_build_object('group_id',g.id,'name',g.name,'created_at',i.created_at) order by i.created_at desc,g.id)
   from hoopcheck_private_group.invites i join hoopcheck_private_group.groups g on g.id=i.group_id
   where i.user_id=v and i.created_at>now()-interval '7 days'
     and hoopcheck_private_group.may_see(v,i.inviter_id)
     and hoopcheck_private_group.accepted_contact(v,i.inviter_id)
     and exists(select 1 from hoopcheck_private_group.members m where m.group_id=i.group_id and m.user_id=i.inviter_id and m.role in ('owner','admin'))
 ),'[]'::jsonb));
end $$;

create function public.hoopchat_private_group_react(p_group_id uuid,p_message_id uuid,p_emoji text,p_reacted boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor(); m hoopcheck_private_group.members;
begin
 if p_reacted is null or p_emoji is null or p_emoji not in ('👍','❤️','🔥','🏀','👏') then
  raise exception 'Unsupported reaction' using errcode='22023';
 end if;
 perform hoopcheck_private_group.lock_group(p_group_id);
 m := hoopcheck_private_group.member(p_group_id,v);
 if not exists(select 1 from hoopcheck_private_group.messages x where x.group_id=p_group_id and x.id=p_message_id
   and x.created_at>=m.joined_at and hoopcheck_private_group.may_see(v,x.sender_id))
 then raise exception 'Private group message unavailable' using errcode='42501'; end if;
 if p_reacted = exists(select 1 from hoopcheck_private_group.reactions where group_id=p_group_id and message_id=p_message_id and actor_id=v and emoji=p_emoji) then return true; end if;
 perform hoopcheck_private_group.take_quota(v,'react',60,30);
 if p_reacted then
  insert into hoopcheck_private_group.reactions(group_id,message_id,actor_id,emoji) values(p_group_id,p_message_id,v,p_emoji);
 else
  delete from hoopcheck_private_group.reactions where group_id=p_group_id and message_id=p_message_id and actor_id=v and emoji=p_emoji;
 end if;
 return true;
end $$;

create function public.hoopchat_private_group_typing_set(p_group_id uuid,p_typing boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor();
begin
 if p_typing is null then raise exception 'Invalid typing state' using errcode='22023'; end if;
 perform hoopcheck_private_group.lock_group(p_group_id);
 perform hoopcheck_private_group.member(p_group_id,v);
 if not p_typing then
  delete from hoopcheck_private_group.typing where group_id=p_group_id and actor_id=v;
 else
  insert into hoopcheck_private_group.typing as current_typing(group_id,actor_id,expires_at)
    values(p_group_id,v,clock_timestamp()+interval '8 seconds')
  on conflict(group_id,actor_id) do update set expires_at=excluded.expires_at
    where current_typing.expires_at<=clock_timestamp()+interval '5 seconds';
 end if;
 return true;
end $$;

create function public.hoopchat_private_group_typing(p_group_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v uuid := hoopcheck_private_group.actor();
begin
 perform hoopcheck_private_group.member(p_group_id,v);
 return coalesce((select jsonb_agg(jsonb_build_object('user_id',t.actor_id,'display_name',p.display_name) order by t.actor_id)
   from hoopcheck_private_group.typing t join public.profiles p on p.id=t.actor_id
   where t.group_id=p_group_id and t.actor_id<>v and t.expires_at>statement_timestamp()
     and hoopcheck_private_group.may_see(v,t.actor_id)),'[]'::jsonb);
end $$;

revoke all on function public.hoopchat_private_groups(), public.hoopchat_private_group_create(text,uuid),
 public.hoopchat_private_group_invite(uuid,uuid), public.hoopchat_private_group_respond(uuid,boolean),
 public.hoopchat_private_group_messages(uuid,uuid), public.hoopchat_private_group_send(uuid,uuid,text,uuid),
 public.hoopchat_private_group_read(uuid,uuid), public.hoopchat_private_group_members(uuid),
 public.hoopchat_private_group_manage(uuid,uuid,text), public.hoopchat_private_group_react(uuid,uuid,text,boolean),
 public.hoopchat_private_group_typing_set(uuid,boolean), public.hoopchat_private_group_typing(uuid) from public,anon,authenticated,service_role;
grant execute on function public.hoopchat_private_groups(), public.hoopchat_private_group_create(text,uuid),
 public.hoopchat_private_group_invite(uuid,uuid), public.hoopchat_private_group_respond(uuid,boolean),
 public.hoopchat_private_group_messages(uuid,uuid), public.hoopchat_private_group_send(uuid,uuid,text,uuid),
 public.hoopchat_private_group_read(uuid,uuid), public.hoopchat_private_group_members(uuid),
 public.hoopchat_private_group_manage(uuid,uuid,text), public.hoopchat_private_group_react(uuid,uuid,text,boolean),
 public.hoopchat_private_group_typing_set(uuid,boolean), public.hoopchat_private_group_typing(uuid) to authenticated;

-- Private projection for a separately reviewed account-export worker. It is
-- not granted to any app or worker role by this candidate. The export
-- worker must join a verified request owner internally, not take a caller
-- UUID as authority. Never include another member's messages or identifier.
create function hoopcheck_private_group.export_owned(p_owner uuid)
returns table(section text,payload jsonb)
language sql stable security invoker set search_path='' as $$
 select 'private_group_memberships'::text, jsonb_build_object('group_id',m.group_id,'role',m.role,'joined_at',m.joined_at,'read_at',m.read_at)
 from hoopcheck_private_group.members m where m.user_id=p_owner
 union all
 select 'private_group_messages',jsonb_build_object('group_id',x.group_id,'id',x.id,'body',x.body,'created_at',x.created_at,'reply_to_id',x.reply_to_id)
 from hoopcheck_private_group.messages x where x.sender_id=p_owner
 union all
 select 'private_group_reactions',jsonb_build_object('group_id',r.group_id,'message_id',r.message_id,'emoji',r.emoji,'created_at',r.created_at)
 from hoopcheck_private_group.reactions r where r.actor_id=p_owner
 union all
 select 'created_private_groups',jsonb_build_object('group_id',g.id,'name',g.name,'created_at',g.created_at)
 from hoopcheck_private_group.groups g where g.creator_id=p_owner
 union all
 select case when i.user_id=p_owner then 'received_private_group_invitations' else 'sent_private_group_invitations' end,
        jsonb_build_object('group_id',i.group_id,'created_at',i.created_at)
 from hoopcheck_private_group.invites i where i.user_id=p_owner or i.inviter_id=p_owner;
$$;
revoke all on function hoopcheck_private_group.export_owned(uuid) from public,anon,authenticated,service_role;

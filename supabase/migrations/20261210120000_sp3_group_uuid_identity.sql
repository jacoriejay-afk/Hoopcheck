-- SP-3: stable UUID group identity for HoopGroups.
-- Spec: docs/sp3-group-identity-spec-2026-12-10.md
-- Additive only. Legacy team_id keys, RLS policies, Report/Block tables and
-- moderation linkage are untouched. Membership-by-UUID ships behind the
-- hoop_group_identity_config flag row, which defaults to OFF; only
-- service_role can flip it, after the migration has been verified.

-- 1. Stable identity on the club fan group itself.
alter table public.team_fan_groups
  add column if not exists group_id uuid not null default gen_random_uuid();
create unique index if not exists team_fan_groups_group_id_key
  on public.team_fan_groups(group_id);

create or replace function public.hoop_group_guard_group_id()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.group_id is distinct from old.group_id then
    raise exception 'group_id is immutable' using errcode = '42501';
  end if;
  return new;
end; $$;
revoke all on function public.hoop_group_guard_group_id() from public, anon, authenticated;
drop trigger if exists team_fan_groups_group_id_guard on public.team_fan_groups;
create trigger team_fan_groups_group_id_guard
  before update of group_id on public.team_fan_groups
  for each row execute function public.hoop_group_guard_group_id();

-- 2. The unified identity map: one stable UUID per group, either kind.
create table if not exists public.hoop_group_identity_map (
  group_id uuid primary key,
  kind text not null check (kind in ('team_fan','community')),
  team_id uuid unique references public.team_fan_groups(team_id) on delete cascade,
  space_id uuid unique references public.hoop_group_spaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint hoop_group_identity_map_backing_check check (
    (kind = 'team_fan' and team_id is not null and space_id is null)
    or (kind = 'community' and space_id is not null and team_id is null)
  )
);
alter table public.hoop_group_identity_map enable row level security;
revoke all on public.hoop_group_identity_map from public, anon, authenticated;

-- 3. Backfill: every existing fan group and community space, exactly once.
insert into public.hoop_group_identity_map(group_id, kind, team_id)
select group_id, 'team_fan', team_id from public.team_fan_groups
on conflict (group_id) do nothing;
insert into public.hoop_group_identity_map(group_id, kind, space_id)
select id, 'community', id from public.hoop_group_spaces
on conflict (group_id) do nothing;

-- Keep the map populated atomically with group creation.
create or replace function public.hoop_group_register_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'team_fan_groups' then
    insert into public.hoop_group_identity_map(group_id, kind, team_id)
    values (new.group_id, 'team_fan', new.team_id)
    on conflict (group_id) do nothing;
  elsif tg_table_name = 'hoop_group_spaces' then
    insert into public.hoop_group_identity_map(group_id, kind, space_id)
    values (new.id, 'community', new.id)
    on conflict (group_id) do nothing;
  end if;
  return new;
end; $$;
revoke all on function public.hoop_group_register_identity() from public, anon, authenticated;
drop trigger if exists team_fan_groups_register_identity on public.team_fan_groups;
create trigger team_fan_groups_register_identity
  after insert on public.team_fan_groups
  for each row execute function public.hoop_group_register_identity();
drop trigger if exists hoop_group_spaces_register_identity on public.hoop_group_spaces;
create trigger hoop_group_spaces_register_identity
  after insert on public.hoop_group_spaces
  for each row execute function public.hoop_group_register_identity();

-- 4. Identity-mapping preservation on the dependent fan-group tables.
-- team_id stays; group_id is added, backfilled, and kept in sync for
-- legacy writers that only supply team_id.
alter table public.team_fan_group_members
  add column if not exists group_id uuid references public.team_fan_groups(group_id) on delete cascade;
alter table public.team_fan_group_moderators
  add column if not exists group_id uuid references public.team_fan_groups(group_id) on delete cascade;
alter table public.team_fan_group_join_requests
  add column if not exists group_id uuid references public.team_fan_groups(group_id) on delete cascade;
alter table public.team_fan_group_posts
  add column if not exists group_id uuid references public.team_fan_groups(group_id) on delete cascade;
alter table public.team_fan_group_reports
  add column if not exists group_id uuid references public.team_fan_groups(group_id) on delete cascade;

update public.team_fan_group_members m set group_id = g.group_id
  from public.team_fan_groups g where g.team_id = m.team_id and m.group_id is null;
update public.team_fan_group_moderators m set group_id = g.group_id
  from public.team_fan_groups g where g.team_id = m.team_id and m.group_id is null;
update public.team_fan_group_join_requests r set group_id = g.group_id
  from public.team_fan_groups g where g.team_id = r.team_id and r.group_id is null;
update public.team_fan_group_posts p set group_id = g.group_id
  from public.team_fan_groups g where g.team_id = p.team_id and p.group_id is null;
update public.team_fan_group_reports r set group_id = g.group_id
  from public.team_fan_groups g where g.team_id = r.team_id and r.group_id is null;

create index if not exists team_fan_group_members_group_idx
  on public.team_fan_group_members(group_id, user_id);
create index if not exists team_fan_group_posts_group_idx
  on public.team_fan_group_posts(group_id, created_at desc);
create index if not exists team_fan_group_join_requests_group_idx
  on public.team_fan_group_join_requests(group_id, user_id) where status = 'pending';

create or replace function public.hoop_group_sync_group_id()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.group_id is null and new.team_id is not null then
    select group_id into new.group_id from public.team_fan_groups where team_id = new.team_id;
  end if;
  return new;
end; $$;
revoke all on function public.hoop_group_sync_group_id() from public, anon, authenticated;
drop trigger if exists team_fan_group_members_sync_group on public.team_fan_group_members;
create trigger team_fan_group_members_sync_group before insert or update of team_id
  on public.team_fan_group_members for each row execute function public.hoop_group_sync_group_id();
drop trigger if exists team_fan_group_moderators_sync_group on public.team_fan_group_moderators;
create trigger team_fan_group_moderators_sync_group before insert or update of team_id
  on public.team_fan_group_moderators for each row execute function public.hoop_group_sync_group_id();
drop trigger if exists team_fan_group_join_requests_sync_group on public.team_fan_group_join_requests;
create trigger team_fan_group_join_requests_sync_group before insert or update of team_id
  on public.team_fan_group_join_requests for each row execute function public.hoop_group_sync_group_id();
drop trigger if exists team_fan_group_posts_sync_group on public.team_fan_group_posts;
create trigger team_fan_group_posts_sync_group before insert or update of team_id
  on public.team_fan_group_posts for each row execute function public.hoop_group_sync_group_id();
drop trigger if exists team_fan_group_reports_sync_group on public.team_fan_group_reports;
create trigger team_fan_group_reports_sync_group before insert or update of team_id
  on public.team_fan_group_reports for each row execute function public.hoop_group_sync_group_id();

-- 5. Resolver: the only client-visible read of the identity map.
create or replace function public.hoop_group_resolve(p_group_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'groupId', m.group_id, 'kind', m.kind,
    'teamId', m.team_id, 'spaceId', m.space_id)
  into result
  from public.hoop_group_identity_map m where m.group_id = p_group_id;
  if result is null then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  return result;
end; $$;
revoke all on function public.hoop_group_resolve(uuid) from public, anon;
grant execute on function public.hoop_group_resolve(uuid) to authenticated;

-- 6. The verification gate: membership-by-UUID stays off until an operator
-- flips this row after the migration has been verified. Default OFF.
create table if not exists public.hoop_group_identity_config (
  singleton boolean primary key default true check (singleton),
  membership_by_uuid_enabled boolean not null default false
);
insert into public.hoop_group_identity_config(singleton, membership_by_uuid_enabled)
values (true, false) on conflict (singleton) do nothing;
alter table public.hoop_group_identity_config enable row level security;
revoke all on public.hoop_group_identity_config from public, anon, authenticated;

-- 7. Membership operations by stable UUID. Caller is always auth.uid();
-- there is no target-user parameter. Fails closed while the flag is off.
create or replace function public.hoop_group_set_membership_by_id(p_group_id uuid, p_join boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a uuid := auth.uid();
  m record;
  mode text;
  is_member boolean;
begin
  if a is null or p_join is null then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.hoop_group_identity_config
    where singleton and membership_by_uuid_enabled
  ) then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  select * into m from public.hoop_group_identity_map where group_id = p_group_id;
  if not found then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.profiles p
    where p.id = a and p.moderation_status = 'suspended'
  ) then
    raise exception 'Unavailable' using errcode = '42501';
  end if;

  if m.kind = 'community' then
    if p_join then
      insert into public.hoop_group_members(space_id, user_id) values (m.space_id, a)
      on conflict do nothing;
    else
      delete from public.hoop_group_members where space_id = m.space_id and user_id = a;
    end if;
    select exists(select 1 from public.hoop_group_members
      where space_id = m.space_id and user_id = a) into is_member;
    return jsonb_build_object('groupId', m.group_id, 'kind', m.kind,
      'userId', a, 'member', is_member, 'pending', false);
  end if;

  -- Club fan group: honour the group's join_mode.
  select join_mode into mode from public.team_fan_groups where team_id = m.team_id;
  if p_join and mode = 'approval' then
    insert into public.team_fan_group_join_requests(team_id, user_id)
    values (m.team_id, a) on conflict do nothing;
    select exists(select 1 from public.team_fan_group_members
      where team_id = m.team_id and user_id = a) into is_member;
    return jsonb_build_object('groupId', m.group_id, 'kind', m.kind,
      'userId', a, 'member', is_member, 'pending', not is_member);
  end if;
  if p_join then
    insert into public.team_fan_group_members(team_id, user_id) values (m.team_id, a)
    on conflict do nothing;
  else
    delete from public.team_fan_group_members where team_id = m.team_id and user_id = a;
    delete from public.team_fan_group_join_requests
      where team_id = m.team_id and user_id = a and status = 'pending';
  end if;
  select exists(select 1 from public.team_fan_group_members
    where team_id = m.team_id and user_id = a) into is_member;
  return jsonb_build_object('groupId', m.group_id, 'kind', m.kind,
    'userId', a, 'member', is_member, 'pending', false);
end; $$;
revoke all on function public.hoop_group_set_membership_by_id(uuid, boolean) from public, anon;
grant execute on function public.hoop_group_set_membership_by_id(uuid, boolean) to authenticated;

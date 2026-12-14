-- SP-3 rollback: drops every object added by
-- 20261210120000_sp3_group_uuid_identity.sql and asserts the pre-migration
-- shape is restored. Run against the disposable 'rehearsal' database only.
begin;
do $guard$ begin
  if current_database() <> 'rehearsal' then
    raise exception 'Only the disposable rehearsal database is permitted';
  end if;
end $guard$;

drop function if exists public.hoop_group_set_membership_by_id(uuid, boolean);
drop function if exists public.hoop_group_resolve(uuid);
drop table if exists public.hoop_group_identity_config;
drop trigger if exists team_fan_group_members_sync_group on public.team_fan_group_members;
drop trigger if exists team_fan_group_moderators_sync_group on public.team_fan_group_moderators;
drop trigger if exists team_fan_group_join_requests_sync_group on public.team_fan_group_join_requests;
drop trigger if exists team_fan_group_posts_sync_group on public.team_fan_group_posts;
drop trigger if exists team_fan_group_reports_sync_group on public.team_fan_group_reports;
drop function if exists public.hoop_group_sync_group_id();
drop trigger if exists team_fan_groups_register_identity on public.team_fan_groups;
drop trigger if exists hoop_group_spaces_register_identity on public.hoop_group_spaces;
drop function if exists public.hoop_group_register_identity();
drop table if exists public.hoop_group_identity_map;
alter table public.team_fan_group_members drop column if exists group_id;
alter table public.team_fan_group_moderators drop column if exists group_id;
alter table public.team_fan_group_join_requests drop column if exists group_id;
alter table public.team_fan_group_posts drop column if exists group_id;
alter table public.team_fan_group_reports drop column if exists group_id;
drop trigger if exists team_fan_groups_group_id_guard on public.team_fan_groups;
drop function if exists public.hoop_group_guard_group_id();
alter table public.team_fan_groups drop column if exists group_id;

do $assert$ begin
  if exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'team_fan_groups' and column_name = 'group_id') then
    raise exception 'rollback left group_id behind';
  end if;
  if to_regclass('public.hoop_group_identity_map') is not null then
    raise exception 'rollback left identity map behind';
  end if;
end $assert$;
commit;

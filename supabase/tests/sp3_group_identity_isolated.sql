-- SP-3 rehearsal: run AFTER supabase/migrations/20261210120000_sp3_group_uuid_identity.sql
-- has been applied to a disposable database named 'rehearsal' restored from
-- hoopcheck-schema-full.sql. Everything here runs in one transaction and
-- rolls back; the rollback-shape assertions for the migration itself live in
-- sp3_group_identity_rollback.sql.
begin;
do $guard$ begin
  if current_database() <> 'rehearsal' then
    raise exception 'Only the disposable rehearsal database is permitted';
  end if;
  if to_regclass('public.hoop_group_identity_map') is null then
    raise exception 'SP-3 migration has not been applied';
  end if;
end $guard$;

-- Fixtures: two users, one club (its fan group is created by the existing
-- teams_ensure_fan_group trigger), one community space.
insert into auth.users(id, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"fixture_fan","account_type":"fan","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"fixture_other","account_type":"fan","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb)
on conflict (id) do nothing;
insert into public.teams(id, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Fixture Club');
insert into public.hoop_group_spaces(id, slug, name, category) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'fixture-space', 'Fixture Space', 'fans');

do $assert$ declare g uuid; c uuid;
begin
  -- Backfill/registration coverage: the fan group (via trigger on teams
  -- insert + migration backfill path) and the community space are mapped.
  select group_id into g from public.team_fan_groups
    where team_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if g is null then raise exception 'fan group has no group_id'; end if;
  if not exists (select 1 from public.hoop_group_identity_map
    where group_id = g and kind = 'team_fan'
      and team_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then
    raise exception 'identity map missing fan group';
  end if;
  if not exists (select 1 from public.hoop_group_identity_map
    where group_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and kind = 'community'
      and space_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') then
    raise exception 'identity map missing community space';
  end if;
  -- group_id immutability.
  begin
    update public.team_fan_groups set group_id = gen_random_uuid()
      where team_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    raise exception 'group_id update was allowed';
  exception when insufficient_privilege or others then
    if sqlerrm <> 'group_id is immutable' then raise; end if;
  end;
  -- Dependent-table sync trigger fills group_id from the legacy key.
  insert into public.team_fan_group_members(team_id, user_id)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111');
  select group_id into c from public.team_fan_group_members
    where team_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if c <> g then raise exception 'member group_id not synced'; end if;
end $assert$;

-- Resolver + membership flag behaviour as an authenticated fan.
create temp table fixture_ids on commit drop as
  select group_id from public.team_fan_groups
  where team_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
grant select on fixture_ids to authenticated, anon;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
do $assert$ declare g uuid; r jsonb;
begin
  select group_id into g from fixture_ids;
  r := public.hoop_group_resolve(g);
  if r ->> 'kind' <> 'team_fan' or (r ->> 'groupId')::uuid <> g then
    raise exception 'resolver returned wrong identity';
  end if;
  -- Flag is OFF by default: membership-by-UUID must fail closed.
  begin
    perform public.hoop_group_set_membership_by_id(g, true);
    raise exception 'membership-by-UUID allowed while flag off';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;

-- Operator flips the flag (service_role-owned row; rehearsed here as the
-- database owner, which is how the fixture verifies the gate logic).
update public.hoop_group_identity_config set membership_by_uuid_enabled = true;

set local role authenticated;
set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
do $assert$ declare g uuid; r jsonb;
begin
  select group_id into g from fixture_ids;
  r := public.hoop_group_set_membership_by_id(g, true);
  if (r ->> 'member')::boolean is not true then raise exception 'join by UUID failed'; end if;
  if (r ->> 'groupId')::uuid <> g then raise exception 'join receipt group mismatch'; end if;
  r := public.hoop_group_set_membership_by_id(g, false);
  if (r ->> 'member')::boolean is not false then raise exception 'leave by UUID failed'; end if;
  -- Community group join/leave by the same stable identity.
  r := public.hoop_group_set_membership_by_id('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
  if (r ->> 'member')::boolean is not true or r ->> 'kind' <> 'community' then
    raise exception 'community join by UUID failed';
  end if;
end $assert$;
reset role;

-- Anon cannot resolve or mutate.
set local role anon;
do $assert$ declare g uuid;
begin
  select group_id into g from fixture_ids;
  begin
    perform public.hoop_group_resolve(g);
    raise exception 'anon resolve was allowed';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;

rollback;

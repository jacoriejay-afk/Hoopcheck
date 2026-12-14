BEGIN; SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='60s'; DO $pre$ BEGIN IF to_regnamespace('phase19_hq_staff_fixture') IS NOT NULL THEN RAISE EXCEPTION 'Fixture conflict'; END IF; END $pre$;
CREATE SCHEMA phase19_hq_staff_fixture; REVOKE ALL ON SCHEMA phase19_hq_staff_fixture FROM PUBLIC,anon,authenticated,service_role; GRANT USAGE ON SCHEMA phase19_hq_staff_fixture TO service_role;
CREATE TABLE phase19_hq_staff_fixture.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE phase19_hq_staff_fixture.profiles(id uuid PRIMARY KEY,account_type text,is_adult boolean,moderation_status text);
CREATE TABLE phase19_hq_staff_fixture.teams(id uuid PRIMARY KEY,active boolean);
CREATE TABLE phase19_hq_staff_fixture.womens_teams(id uuid PRIMARY KEY);
CREATE TABLE phase19_hq_staff_fixture.account_deletion_requests(user_id uuid,status text);
CREATE TABLE phase19_hq_staff_fixture.profile_claim_requests(requester_id uuid,entity_type text,entity_id uuid,status text);
INSERT INTO phase19_hq_staff_fixture.users VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','owner@example.test',now()),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','staff@example.test',now()),('cccccccc-cccc-4ccc-8ccc-cccccccccccc','other@example.test',now());
INSERT INTO phase19_hq_staff_fixture.profiles VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','manager',true,'normal'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','coach',true,'normal'),('cccccccc-cccc-4ccc-8ccc-cccccccccccc','manager',true,'normal');
INSERT INTO phase19_hq_staff_fixture.teams VALUES ('11111111-1111-4111-8111-111111111111',true),('22222222-2222-4222-8222-222222222222',true); INSERT INTO phase19_hq_staff_fixture.womens_teams VALUES('22222222-2222-4222-8222-222222222222');
INSERT INTO phase19_hq_staff_fixture.profile_claim_requests VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','team','11111111-1111-4111-8111-111111111111','approved'),('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','team','22222222-2222-4222-8222-222222222222','approved');
-- TEAMHQ-1 Part A: private, club-scoped manager grants and immutable audit events.
-- Migration is staged only; do not apply to production without review.
-- One approved team owner per club, prerequisite for atomic transfer.
-- Read-only production preflight found zero duplicate approved rows.
CREATE FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(p_actor uuid,p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT p_actor IS NOT NULL AND p_club IS NOT NULL AND EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.teams t WHERE t.id=p_club AND t.active IS TRUE)
 AND NOT EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.womens_teams w WHERE w.id=p_club)
 AND EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.profile_claim_requests c WHERE c.requester_id=p_actor AND c.entity_type='team' AND c.entity_id=p_club AND c.status='approved')
$fn$;
REVOKE ALL ON FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid) TO service_role;
create unique index profile_claim_one_approved_team_owner_idx
  on phase19_hq_staff_fixture.profile_claim_requests (entity_id)
  where entity_type = 'team' and status = 'approved';

create table phase19_hq_staff_fixture.team_hq_staff (
  club_id uuid not null references phase19_hq_staff_fixture.teams(id) on delete cascade,
  user_id uuid not null references phase19_hq_staff_fixture.users(id) on delete cascade,
  invited_by uuid not null references phase19_hq_staff_fixture.users(id),
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (club_id, user_id)
);
create table phase19_hq_staff_fixture.team_hq_invitations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references phase19_hq_staff_fixture.teams(id) on delete cascade,
  invitee_email text not null,
  invited_by uuid not null references phase19_hq_staff_fixture.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references phase19_hq_staff_fixture.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint team_hq_invite_seven_days check (expires_at <= created_at + interval '7 days'),
  constraint team_hq_invite_email_valid check (length(trim(invitee_email)) between 3 and 254)
);
create table phase19_hq_staff_fixture.team_hq_audit (
  id bigint generated always as identity primary key,
  club_id uuid not null references phase19_hq_staff_fixture.teams(id),
  actor_id uuid not null references phase19_hq_staff_fixture.users(id),
  target_user_id uuid references phase19_hq_staff_fixture.users(id),
  action text not null check (action in ('invite','accept','revoke','transfer','profile_edit','roster_change','verify_stint','review_reply','fan_pin','fan_remove','fan_mute')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists team_hq_invitations_club_expiry_idx on phase19_hq_staff_fixture.team_hq_invitations(club_id,expires_at);
create index if not exists team_hq_audit_club_created_idx on phase19_hq_staff_fixture.team_hq_audit(club_id,created_at desc);
alter table phase19_hq_staff_fixture.team_hq_staff enable row level security;
alter table phase19_hq_staff_fixture.team_hq_invitations enable row level security;
alter table phase19_hq_staff_fixture.team_hq_audit enable row level security;
alter table phase19_hq_staff_fixture.team_hq_staff force row level security;
alter table phase19_hq_staff_fixture.team_hq_invitations force row level security;
alter table phase19_hq_staff_fixture.team_hq_audit force row level security;
revoke all on phase19_hq_staff_fixture.team_hq_staff from public,anon,authenticated,service_role;
revoke all on phase19_hq_staff_fixture.team_hq_invitations from public,anon,authenticated,service_role;
revoke all on phase19_hq_staff_fixture.team_hq_audit from public,anon,authenticated,service_role;
revoke all on sequence phase19_hq_staff_fixture.team_hq_audit_id_seq from public,anon,authenticated,service_role;
-- No client-side policies or direct mutation privileges. A future authenticated,
-- atomic server/RPC flow must validate approved owner claim, verified invitee
-- identity and invitation expiry, then write staff + audit in one transaction.

-- Atomic invitation creation: the caller identity must come from a verified
-- server session. Never expose this function to browser roles.
create or replace function phase19_hq_staff_fixture.team_hq_create_invitation(
  p_actor uuid, p_club uuid, p_email text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_email text := lower(trim(p_email));
begin
  if p_actor is null or p_club is null or v_email is null or
     length(v_email) not between 3 and 254 or position('@' in v_email) < 2 then
    raise exception 'Invalid invitation request';
  end if;
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  -- Prevent invitation spam and duplicate outstanding invitations.
  -- Serialize owner invitation creation so concurrent requests cannot bypass
  -- the per-club limit or duplicate check.
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  if (select count(*) from phase19_hq_staff_fixture.team_hq_invitations
      where invited_by = p_actor and club_id = p_club
        and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Invitation rate limit reached';
  end if;
  if exists (
    select 1 from phase19_hq_staff_fixture.team_hq_invitations
    where club_id = p_club and lower(trim(invitee_email)) = v_email
      and accepted_at is null and revoked_at is null and expires_at > now()
  ) then
    raise exception 'An active invitation already exists for this email';
  end if;
  insert into phase19_hq_staff_fixture.team_hq_invitations (club_id,invitee_email,invited_by)
    values (p_club,v_email,p_actor) returning id into v_id;
  insert into phase19_hq_staff_fixture.team_hq_audit (club_id,actor_id,action,detail)
    values (p_club,p_actor,'invite',jsonb_build_object('invitation_id',v_id));
  return v_id;
end;
$$;
revoke all on function phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text) from public,anon,authenticated;
grant execute on function phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text) to service_role;

-- Accept an invitation and create staff access + audit atomically.
-- Only the service role may call this function; the API must authenticate the
-- bearer token and pass the verified auth user ID, never a client-supplied ID.
create or replace function phase19_hq_staff_fixture.team_hq_accept_invitation(
  p_actor uuid, p_invitation uuid
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv phase19_hq_staff_fixture.team_hq_invitations%rowtype;
  v_email text;
begin
  if p_actor is null or p_invitation is null then
    raise exception 'Invalid invitation request';
  end if;
  select * into v_inv from phase19_hq_staff_fixture.team_hq_invitations where id = p_invitation;
  if not found then raise exception 'Invitation is unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || v_inv.club_id::text, 0));
  select * into v_inv from phase19_hq_staff_fixture.team_hq_invitations where id = p_invitation for update;
  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null
     or now() >= v_inv.expires_at then
    raise exception 'Invitation is unavailable';
  end if;
  select lower(trim(email)) into v_email from phase19_hq_staff_fixture.users
    where id = p_actor and email_confirmed_at is not null;
  if v_email is null or v_email <> lower(trim(v_inv.invitee_email)) then
    raise exception 'Verified invitee email does not match';
  end if;
  if p_actor = v_inv.invited_by or not phase19_hq_staff_fixture.team_hq_claim_owner(v_inv.invited_by,v_inv.club_id) or not (EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))) then
    raise exception 'Inviting club owner is no longer eligible';
  end if;
  insert into phase19_hq_staff_fixture.team_hq_staff (club_id,user_id,invited_by,accepted_at,revoked_at)
    values (v_inv.club_id,p_actor,v_inv.invited_by,now(),null)
    on conflict (club_id,user_id) do update
      set invited_by = excluded.invited_by, accepted_at = excluded.accepted_at, revoked_at = null;
  update phase19_hq_staff_fixture.team_hq_invitations
    set accepted_by = p_actor, accepted_at = now()
    where id = p_invitation;
  insert into phase19_hq_staff_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (v_inv.club_id,p_actor,p_actor,'accept',jsonb_build_object('invitation_id',p_invitation));
  return v_inv.club_id;
end;
$$;
revoke all on function phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid) to service_role;

-- Atomic owner-only revocation; lock the target grant to serialize changes.
create or replace function phase19_hq_staff_fixture.team_hq_revoke_manager(
  p_actor uuid, p_club uuid, p_target uuid
) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_staff phase19_hq_staff_fixture.team_hq_staff%rowtype;
begin
  if p_actor is null or p_club is null or p_target is null or p_actor = p_target then
    raise exception 'Invalid revocation';
  end if;
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  select * into v_staff from phase19_hq_staff_fixture.team_hq_staff
    where club_id = p_club and user_id = p_target and revoked_at is null
    for update;
  if not found then raise exception 'Active manager grant not found'; end if;
  update phase19_hq_staff_fixture.team_hq_staff set revoked_at = now()
    where club_id = p_club and user_id = p_target;
  update phase19_hq_staff_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and accepted_by = p_target and revoked_at is null;
  -- Invalidate pending invitations addressed to the same verified account.
  -- Otherwise an owner could revoke a manager while a second invitation
  -- remains available for immediate re-acceptance.
  update phase19_hq_staff_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and revoked_at is null and accepted_at is null
      and lower(trim(invitee_email)) = (
        select lower(trim(email)) from phase19_hq_staff_fixture.users where id = p_target
      );
  insert into phase19_hq_staff_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (p_club,p_actor,p_target,'revoke',jsonb_build_object('prior_inviter',v_staff.invited_by));
  return true;
end;
$$;
revoke all on function phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid) to service_role;

DO $verify$ BEGIN IF EXISTS(SELECT FROM pg_class c WHERE c.oid IN ('phase19_hq_staff_fixture.team_hq_staff'::regclass,'phase19_hq_staff_fixture.team_hq_invitations'::regclass,'phase19_hq_staff_fixture.team_hq_audit'::regclass) AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role'))r(role) WHERE has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid)'::regprocedure,'phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR NOT has_function_privilege('service_role',p.oid,'EXECUTE') OR NOT p.prosecdef OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[])) THEN RAISE EXCEPTION 'Staff access boundary incorrect'; END IF; END $verify$;
DROP FUNCTION phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid); DROP FUNCTION phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid); DROP FUNCTION phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text); DROP FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid); DROP TABLE phase19_hq_staff_fixture.team_hq_audit; DROP TABLE phase19_hq_staff_fixture.team_hq_invitations; DROP TABLE phase19_hq_staff_fixture.team_hq_staff; DROP INDEX phase19_hq_staff_fixture.profile_claim_one_approved_team_owner_idx;
-- TEAMHQ-1 Part A: private, club-scoped manager grants and immutable audit events.
-- Migration is staged only; do not apply to production without review.
-- One approved team owner per club, prerequisite for atomic transfer.
-- Read-only production preflight found zero duplicate approved rows.
CREATE FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(p_actor uuid,p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT p_actor IS NOT NULL AND p_club IS NOT NULL AND EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.teams t WHERE t.id=p_club AND t.active IS TRUE)
 AND NOT EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.womens_teams w WHERE w.id=p_club)
 AND EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.profile_claim_requests c WHERE c.requester_id=p_actor AND c.entity_type='team' AND c.entity_id=p_club AND c.status='approved')
$fn$;
REVOKE ALL ON FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid) TO service_role;
create unique index profile_claim_one_approved_team_owner_idx
  on phase19_hq_staff_fixture.profile_claim_requests (entity_id)
  where entity_type = 'team' and status = 'approved';

create table phase19_hq_staff_fixture.team_hq_staff (
  club_id uuid not null references phase19_hq_staff_fixture.teams(id) on delete cascade,
  user_id uuid not null references phase19_hq_staff_fixture.users(id) on delete cascade,
  invited_by uuid not null references phase19_hq_staff_fixture.users(id),
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (club_id, user_id)
);
create table phase19_hq_staff_fixture.team_hq_invitations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references phase19_hq_staff_fixture.teams(id) on delete cascade,
  invitee_email text not null,
  invited_by uuid not null references phase19_hq_staff_fixture.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references phase19_hq_staff_fixture.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint team_hq_invite_seven_days check (expires_at <= created_at + interval '7 days'),
  constraint team_hq_invite_email_valid check (length(trim(invitee_email)) between 3 and 254)
);
create table phase19_hq_staff_fixture.team_hq_audit (
  id bigint generated always as identity primary key,
  club_id uuid not null references phase19_hq_staff_fixture.teams(id),
  actor_id uuid not null references phase19_hq_staff_fixture.users(id),
  target_user_id uuid references phase19_hq_staff_fixture.users(id),
  action text not null check (action in ('invite','accept','revoke','transfer','profile_edit','roster_change','verify_stint','review_reply','fan_pin','fan_remove','fan_mute')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists team_hq_invitations_club_expiry_idx on phase19_hq_staff_fixture.team_hq_invitations(club_id,expires_at);
create index if not exists team_hq_audit_club_created_idx on phase19_hq_staff_fixture.team_hq_audit(club_id,created_at desc);
alter table phase19_hq_staff_fixture.team_hq_staff enable row level security;
alter table phase19_hq_staff_fixture.team_hq_invitations enable row level security;
alter table phase19_hq_staff_fixture.team_hq_audit enable row level security;
alter table phase19_hq_staff_fixture.team_hq_staff force row level security;
alter table phase19_hq_staff_fixture.team_hq_invitations force row level security;
alter table phase19_hq_staff_fixture.team_hq_audit force row level security;
revoke all on phase19_hq_staff_fixture.team_hq_staff from public,anon,authenticated,service_role;
revoke all on phase19_hq_staff_fixture.team_hq_invitations from public,anon,authenticated,service_role;
revoke all on phase19_hq_staff_fixture.team_hq_audit from public,anon,authenticated,service_role;
revoke all on sequence phase19_hq_staff_fixture.team_hq_audit_id_seq from public,anon,authenticated,service_role;
-- No client-side policies or direct mutation privileges. A future authenticated,
-- atomic server/RPC flow must validate approved owner claim, verified invitee
-- identity and invitation expiry, then write staff + audit in one transaction.

-- Atomic invitation creation: the caller identity must come from a verified
-- server session. Never expose this function to browser roles.
create or replace function phase19_hq_staff_fixture.team_hq_create_invitation(
  p_actor uuid, p_club uuid, p_email text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_email text := lower(trim(p_email));
begin
  if p_actor is null or p_club is null or v_email is null or
     length(v_email) not between 3 and 254 or position('@' in v_email) < 2 then
    raise exception 'Invalid invitation request';
  end if;
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  -- Prevent invitation spam and duplicate outstanding invitations.
  -- Serialize owner invitation creation so concurrent requests cannot bypass
  -- the per-club limit or duplicate check.
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  if (select count(*) from phase19_hq_staff_fixture.team_hq_invitations
      where invited_by = p_actor and club_id = p_club
        and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Invitation rate limit reached';
  end if;
  if exists (
    select 1 from phase19_hq_staff_fixture.team_hq_invitations
    where club_id = p_club and lower(trim(invitee_email)) = v_email
      and accepted_at is null and revoked_at is null and expires_at > now()
  ) then
    raise exception 'An active invitation already exists for this email';
  end if;
  insert into phase19_hq_staff_fixture.team_hq_invitations (club_id,invitee_email,invited_by)
    values (p_club,v_email,p_actor) returning id into v_id;
  insert into phase19_hq_staff_fixture.team_hq_audit (club_id,actor_id,action,detail)
    values (p_club,p_actor,'invite',jsonb_build_object('invitation_id',v_id));
  return v_id;
end;
$$;
revoke all on function phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text) from public,anon,authenticated;
grant execute on function phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text) to service_role;

-- Accept an invitation and create staff access + audit atomically.
-- Only the service role may call this function; the API must authenticate the
-- bearer token and pass the verified auth user ID, never a client-supplied ID.
create or replace function phase19_hq_staff_fixture.team_hq_accept_invitation(
  p_actor uuid, p_invitation uuid
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv phase19_hq_staff_fixture.team_hq_invitations%rowtype;
  v_email text;
begin
  if p_actor is null or p_invitation is null then
    raise exception 'Invalid invitation request';
  end if;
  select * into v_inv from phase19_hq_staff_fixture.team_hq_invitations where id = p_invitation;
  if not found then raise exception 'Invitation is unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || v_inv.club_id::text, 0));
  select * into v_inv from phase19_hq_staff_fixture.team_hq_invitations where id = p_invitation for update;
  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null
     or now() >= v_inv.expires_at then
    raise exception 'Invitation is unavailable';
  end if;
  select lower(trim(email)) into v_email from phase19_hq_staff_fixture.users
    where id = p_actor and email_confirmed_at is not null;
  if v_email is null or v_email <> lower(trim(v_inv.invitee_email)) then
    raise exception 'Verified invitee email does not match';
  end if;
  if p_actor = v_inv.invited_by or not phase19_hq_staff_fixture.team_hq_claim_owner(v_inv.invited_by,v_inv.club_id) or not (EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM phase19_hq_staff_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))) then
    raise exception 'Inviting club owner is no longer eligible';
  end if;
  insert into phase19_hq_staff_fixture.team_hq_staff (club_id,user_id,invited_by,accepted_at,revoked_at)
    values (v_inv.club_id,p_actor,v_inv.invited_by,now(),null)
    on conflict (club_id,user_id) do update
      set invited_by = excluded.invited_by, accepted_at = excluded.accepted_at, revoked_at = null;
  update phase19_hq_staff_fixture.team_hq_invitations
    set accepted_by = p_actor, accepted_at = now()
    where id = p_invitation;
  insert into phase19_hq_staff_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (v_inv.club_id,p_actor,p_actor,'accept',jsonb_build_object('invitation_id',p_invitation));
  return v_inv.club_id;
end;
$$;
revoke all on function phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid) to service_role;

-- Atomic owner-only revocation; lock the target grant to serialize changes.
create or replace function phase19_hq_staff_fixture.team_hq_revoke_manager(
  p_actor uuid, p_club uuid, p_target uuid
) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_staff phase19_hq_staff_fixture.team_hq_staff%rowtype;
begin
  if p_actor is null or p_club is null or p_target is null or p_actor = p_target then
    raise exception 'Invalid revocation';
  end if;
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not phase19_hq_staff_fixture.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  select * into v_staff from phase19_hq_staff_fixture.team_hq_staff
    where club_id = p_club and user_id = p_target and revoked_at is null
    for update;
  if not found then raise exception 'Active manager grant not found'; end if;
  update phase19_hq_staff_fixture.team_hq_staff set revoked_at = now()
    where club_id = p_club and user_id = p_target;
  update phase19_hq_staff_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and accepted_by = p_target and revoked_at is null;
  -- Invalidate pending invitations addressed to the same verified account.
  -- Otherwise an owner could revoke a manager while a second invitation
  -- remains available for immediate re-acceptance.
  update phase19_hq_staff_fixture.team_hq_invitations set revoked_at = now()
    where club_id = p_club and revoked_at is null and accepted_at is null
      and lower(trim(invitee_email)) = (
        select lower(trim(email)) from phase19_hq_staff_fixture.users where id = p_target
      );
  insert into phase19_hq_staff_fixture.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (p_club,p_actor,p_target,'revoke',jsonb_build_object('prior_inviter',v_staff.invited_by));
  return true;
end;
$$;
revoke all on function phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid) to service_role;

DO $verify$ BEGIN IF EXISTS(SELECT FROM pg_class c WHERE c.oid IN ('phase19_hq_staff_fixture.team_hq_staff'::regclass,'phase19_hq_staff_fixture.team_hq_invitations'::regclass,'phase19_hq_staff_fixture.team_hq_audit'::regclass) AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role'))r(role) WHERE has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid)'::regprocedure,'phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR NOT has_function_privilege('service_role',p.oid,'EXECUTE') OR NOT p.prosecdef OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[])) THEN RAISE EXCEPTION 'Staff access boundary incorrect'; END IF; END $verify$;
GRANT USAGE ON SCHEMA phase19_hq_staff_fixture TO authenticated,anon;
CREATE FUNCTION phase19_hq_staff_fixture.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce(auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND auth.jwt()->>'session_id'='fixture-session' AND coalesce(auth.jwt()->>'is_anonymous','false')='false',false) $$;
CREATE FUNCTION phase19_hq_staff_fixture.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT auth.jwt()->>'aal'='aal2' $$;
CREATE FUNCTION phase19_hq_staff_fixture.team_hq_staff_execute(p_operation jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); op text; club uuid; invitation uuid; target uuid; expected text[]; result jsonb;
BEGIN
 IF a IS NULL OR phase19_hq_staff_fixture.confirm_active_account_session() IS DISTINCT FROM true OR phase19_hq_staff_fixture.mfa_satisfied() IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM phase19_hq_staff_fixture.profiles p WHERE p.id=a AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') OR EXISTS(SELECT FROM phase19_hq_staff_fixture.account_deletion_requests d WHERE d.user_id=a AND d.status IN ('pending','processing','failed','completed')) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_operation) IS DISTINCT FROM 'object' OR length(p_operation::text)>2048 THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 op:=p_operation->>'action';
 expected:=CASE op WHEN 'list_clubs' THEN ARRAY['action'] WHEN 'list_staff' THEN ARRAY['action','directory','clubId'] WHEN 'invite' THEN ARRAY['action','directory','clubId','email'] WHEN 'accept' THEN ARRAY['action','invitationId'] WHEN 'revoke' THEN ARRAY['action','directory','clubId','userId'] ELSE NULL END;
 IF expected IS NULL OR NOT (p_operation ?& expected) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) k(key) WHERE NOT(k.key=ANY(expected))) OR EXISTS(SELECT 1 FROM jsonb_each(p_operation) j WHERE jsonb_typeof(j.value)<>'string') THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 IF op='list_clubs' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (SELECT DISTINCT c.entity_id AS "clubId", 'men'::text AS directory FROM phase19_hq_staff_fixture.profile_claim_requests c WHERE c.requester_id=a AND c.entity_type='team' AND c.status='approved' AND phase19_hq_staff_fixture.team_hq_claim_owner(a,c.entity_id) ORDER BY c.entity_id LIMIT 100) q;
  RETURN result;
 END IF;
 IF op='accept' THEN
  invitation:=(p_operation->>'invitationId')::uuid;
  RETURN jsonb_build_object('clubId',phase19_hq_staff_fixture.team_hq_accept_invitation(a,invitation),'directory','men');
 END IF;
 IF p_operation->>'directory' IS DISTINCT FROM 'men' THEN RAISE EXCEPTION 'Unavailable directory' USING ERRCODE='42501'; END IF;
 club:=(p_operation->>'clubId')::uuid;
 IF NOT phase19_hq_staff_fixture.team_hq_claim_owner(a,club) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF op='invite' THEN
  IF length(p_operation->>'email')>254 OR (p_operation->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid email' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('invitationId',phase19_hq_staff_fixture.team_hq_create_invitation(a,club,p_operation->>'email'));
 ELSIF op='revoke' THEN
  target:=(p_operation->>'userId')::uuid;
  RETURN to_jsonb(phase19_hq_staff_fixture.team_hq_revoke_manager(a,club,target));
 ELSIF op='list_staff' THEN
  SELECT jsonb_build_object('staff',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT s.user_id AS "userId",s.accepted_at AS "acceptedAt" FROM phase19_hq_staff_fixture.team_hq_staff s WHERE s.club_id=club AND s.revoked_at IS NULL ORDER BY s.accepted_at DESC,s.user_id LIMIT 100) q),'[]'::jsonb),'invitations',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT i.id AS "invitationId",i.invitee_email AS email,i.expires_at AS "expiresAt" FROM phase19_hq_staff_fixture.team_hq_invitations i WHERE i.club_id=club AND i.invited_by=a AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC,i.id LIMIT 100) q),'[]'::jsonb)) INTO result;
  RETURN result;
 END IF;
 RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_staff_fixture.team_hq_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_staff_fixture.team_hq_staff_execute(jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid),phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text),phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid),phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid) FROM service_role;

DO $verify$ BEGIN
IF NOT has_function_privilege('authenticated','phase19_hq_staff_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('anon','phase19_hq_staff_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('service_role','phase19_hq_staff_fixture.team_hq_staff_execute(jsonb)','EXECUTE') OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('phase19_hq_staff_fixture.team_hq_claim_owner(uuid,uuid)'::regprocedure,'phase19_hq_staff_fixture.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'phase19_hq_staff_fixture.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'phase19_hq_staff_fixture.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND EXISTS(SELECT FROM (VALUES('authenticated'),('anon'),('service_role'))r(role) WHERE has_function_privilege(r.role,p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Dispatcher ACL failure'; END IF;
END $verify$;
CREATE TEMP TABLE hq_invite_fixture(id uuid); GRANT SELECT,INSERT ON hq_invite_fixture TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture-session","aal":"aal2"}',true);
DO $test$ DECLARE r jsonb; BEGIN r:=phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_clubs"}'::jsonb); IF jsonb_array_length(r)<>1 OR r->0->>'clubId'<>'11111111-1111-4111-8111-111111111111' THEN RAISE EXCEPTION 'owner club scope'; END IF; r:=phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"invite","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","email":"staff@example.test"}'::jsonb); INSERT INTO hq_invite_fixture VALUES((r->>'invitationId')::uuid); r:=phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); IF jsonb_array_length(r->'invitations')<>1 THEN RAISE EXCEPTION 'invite not visible'; END IF; BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"women","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); RAISE EXCEPTION 'women scope accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"22222222-2222-4222-8222-222222222222"}'::jsonb); RAISE EXCEPTION 'ambiguous scope accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","actorId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}'::jsonb); RAISE EXCEPTION 'actor spoof accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END; END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true),set_config('request.jwt.claims','{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","session_id":"fixture-session","aal":"aal2"}',true);
DO $test$ DECLARE r jsonb; BEGIN BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); RAISE EXCEPTION 'other owner data exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute(jsonb_build_object('action','accept','invitationId',(SELECT id FROM hq_invite_fixture))); RAISE EXCEPTION 'wrong email accepted' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END; END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture-session","aal":"aal2"}',true);
DO $test$ DECLARE r jsonb; BEGIN r:=phase19_hq_staff_fixture.team_hq_staff_execute(jsonb_build_object('action','accept','invitationId',(SELECT id FROM hq_invite_fixture))); IF r->>'clubId'<>'11111111-1111-4111-8111-111111111111' THEN RAISE EXCEPTION 'accept failed'; END IF; BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); RAISE EXCEPTION 'manager staff admin'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture-session","aal":"aal2"}',true);
DO $test$ DECLARE r jsonb; BEGIN r:=phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); IF jsonb_array_length(r->'staff')<>1 OR r->'staff'->0->>'userId'<>'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' THEN RAISE EXCEPTION 'staff list failed'; END IF; IF phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"revoke","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","userId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}'::jsonb)<>'true'::jsonb THEN RAISE EXCEPTION 'revoke failed'; END IF; BEGIN PERFORM count(*) FROM phase19_hq_staff_fixture.team_hq_staff; RAISE EXCEPTION 'direct staff read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture-session","aal":"aal1"}',true);
DO $test$ DECLARE r jsonb; BEGIN BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); RAISE EXCEPTION 'MFA bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"replaced","aal":"aal2"}',true);
DO $test$ DECLARE r jsonb; BEGIN BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); RAISE EXCEPTION 'session bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ DECLARE r jsonb; BEGIN BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); RAISE EXCEPTION 'anon accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $test$ DECLARE r jsonb; BEGIN BEGIN PERFORM phase19_hq_staff_fixture.team_hq_create_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','staff@example.test'); RAISE EXCEPTION 'raw actor allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;
RESET ROLE;
UPDATE phase19_hq_staff_fixture.profile_claim_requests SET status='rejected' WHERE requester_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' AND entity_id='11111111-1111-4111-8111-111111111111';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture-session","aal":"aal2"}',true);
DO $test$ DECLARE r jsonb; BEGIN BEGIN PERFORM phase19_hq_staff_fixture.team_hq_staff_execute('{"action":"list_staff","directory":"men","clubId":"11111111-1111-4111-8111-111111111111"}'::jsonb); RAISE EXCEPTION 'revoked owner retained data'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;
RESET ROLE;
DROP FUNCTION phase19_hq_staff_fixture.team_hq_staff_execute(jsonb); SELECT 'authenticated dispatcher list, invite, accept, revoke, scope, malformed input, MFA/session and direct denial passed' AS result; ROLLBACK;
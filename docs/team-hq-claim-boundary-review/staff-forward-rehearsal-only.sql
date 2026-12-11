-- Review only: men's-only restricted staff foundation. No app routes enabled.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN IF current_user<>'postgres' OR EXISTS(SELECT FROM public.profile_claim_requests WHERE entity_type='team') OR to_regclass('public.team_hq_staff') IS NOT NULL OR to_regclass('public.team_hq_invitations') IS NOT NULL OR to_regclass('public.team_hq_audit') IS NOT NULL OR to_regprocedure('public.team_hq_claim_owner(uuid,uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_create_invitation(uuid,uuid,text)') IS NOT NULL OR to_regprocedure('public.team_hq_accept_invitation(uuid,uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_revoke_manager(uuid,uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Staff foundation baseline changed'; END IF; END $guard$;
-- TEAMHQ-1 Part A: private, club-scoped manager grants and immutable audit events.
-- Migration is staged only; do not apply to production without review.
-- One approved team owner per club, prerequisite for atomic transfer.
-- Read-only production preflight found zero duplicate approved rows.
CREATE FUNCTION public.team_hq_claim_owner(p_actor uuid,p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT p_actor IS NOT NULL AND p_club IS NOT NULL AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT 1 FROM public.teams t WHERE t.id=p_club AND t.active IS TRUE)
 AND NOT EXISTS(SELECT 1 FROM public.womens_teams w WHERE w.id=p_club)
 AND EXISTS(SELECT 1 FROM public.profile_claim_requests c WHERE c.requester_id=p_actor AND c.entity_type='team' AND c.entity_id=p_club AND c.status='approved')
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_claim_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_claim_owner(uuid,uuid) TO service_role;
create unique index profile_claim_one_approved_team_owner_idx
  on public.profile_claim_requests (entity_id)
  where entity_type = 'team' and status = 'approved';

create table public.team_hq_staff (
  club_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid not null references auth.users(id),
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (club_id, user_id)
);
create table public.team_hq_invitations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.teams(id) on delete cascade,
  invitee_email text not null,
  invited_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint team_hq_invite_seven_days check (expires_at <= created_at + interval '7 days'),
  constraint team_hq_invite_email_valid check (length(trim(invitee_email)) between 3 and 254)
);
create table public.team_hq_audit (
  id bigint generated always as identity primary key,
  club_id uuid not null references public.teams(id),
  actor_id uuid not null references auth.users(id),
  target_user_id uuid references auth.users(id),
  action text not null check (action in ('invite','accept','revoke','transfer','profile_edit','roster_change','verify_stint','review_reply','fan_pin','fan_remove','fan_mute')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists team_hq_invitations_club_expiry_idx on public.team_hq_invitations(club_id,expires_at);
create index if not exists team_hq_audit_club_created_idx on public.team_hq_audit(club_id,created_at desc);
alter table public.team_hq_staff enable row level security;
alter table public.team_hq_invitations enable row level security;
alter table public.team_hq_audit enable row level security;
alter table public.team_hq_staff force row level security;
alter table public.team_hq_invitations force row level security;
alter table public.team_hq_audit force row level security;
revoke all on public.team_hq_staff from public,anon,authenticated,service_role;
revoke all on public.team_hq_invitations from public,anon,authenticated,service_role;
revoke all on public.team_hq_audit from public,anon,authenticated,service_role;
revoke all on sequence public.team_hq_audit_id_seq from public,anon,authenticated,service_role;
-- No client-side policies or direct mutation privileges. A future authenticated,
-- atomic server/RPC flow must validate approved owner claim, verified invitee
-- identity and invitation expiry, then write staff + audit in one transaction.

-- Atomic invitation creation: the caller identity must come from a verified
-- server session. Never expose this function to browser roles.
create or replace function public.team_hq_create_invitation(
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
  if not public.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  -- Prevent invitation spam and duplicate outstanding invitations.
  -- Serialize owner invitation creation so concurrent requests cannot bypass
  -- the per-club limit or duplicate check.
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not public.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  if (select count(*) from public.team_hq_invitations
      where invited_by = p_actor and club_id = p_club
        and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Invitation rate limit reached';
  end if;
  if exists (
    select 1 from public.team_hq_invitations
    where club_id = p_club and lower(trim(invitee_email)) = v_email
      and accepted_at is null and revoked_at is null and expires_at > now()
  ) then
    raise exception 'An active invitation already exists for this email';
  end if;
  insert into public.team_hq_invitations (club_id,invitee_email,invited_by)
    values (p_club,v_email,p_actor) returning id into v_id;
  insert into public.team_hq_audit (club_id,actor_id,action,detail)
    values (p_club,p_actor,'invite',jsonb_build_object('invitation_id',v_id));
  return v_id;
end;
$$;
revoke all on function public.team_hq_create_invitation(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.team_hq_create_invitation(uuid,uuid,text) to service_role;

-- Accept an invitation and create staff access + audit atomically.
-- Only the service role may call this function; the API must authenticate the
-- bearer token and pass the verified auth user ID, never a client-supplied ID.
create or replace function public.team_hq_accept_invitation(
  p_actor uuid, p_invitation uuid
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv public.team_hq_invitations%rowtype;
  v_email text;
begin
  if p_actor is null or p_invitation is null then
    raise exception 'Invalid invitation request';
  end if;
  select * into v_inv from public.team_hq_invitations where id = p_invitation;
  if not found then raise exception 'Invitation is unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || v_inv.club_id::text, 0));
  select * into v_inv from public.team_hq_invitations where id = p_invitation for update;
  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null
     or now() >= v_inv.expires_at then
    raise exception 'Invitation is unavailable';
  end if;
  select lower(trim(email)) into v_email from auth.users
    where id = p_actor and email_confirmed_at is not null;
  if v_email is null or v_email <> lower(trim(v_inv.invitee_email)) then
    raise exception 'Verified invitee email does not match';
  end if;
  if p_actor = v_inv.invited_by or not public.team_hq_claim_owner(v_inv.invited_by,v_inv.club_id) or not (EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))) then
    raise exception 'Inviting club owner is no longer eligible';
  end if;
  insert into public.team_hq_staff (club_id,user_id,invited_by,accepted_at,revoked_at)
    values (v_inv.club_id,p_actor,v_inv.invited_by,now(),null)
    on conflict (club_id,user_id) do update
      set invited_by = excluded.invited_by, accepted_at = excluded.accepted_at, revoked_at = null;
  update public.team_hq_invitations
    set accepted_by = p_actor, accepted_at = now()
    where id = p_invitation;
  insert into public.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (v_inv.club_id,p_actor,p_actor,'accept',jsonb_build_object('invitation_id',p_invitation));
  return v_inv.club_id;
end;
$$;
revoke all on function public.team_hq_accept_invitation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.team_hq_accept_invitation(uuid,uuid) to service_role;

-- Atomic owner-only revocation; lock the target grant to serialize changes.
create or replace function public.team_hq_revoke_manager(
  p_actor uuid, p_club uuid, p_target uuid
) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_staff public.team_hq_staff%rowtype;
begin
  if p_actor is null or p_club is null or p_target is null or p_actor = p_target then
    raise exception 'Invalid revocation';
  end if;
  if not public.team_hq_claim_owner(p_actor,p_club) then
    raise exception 'Approved club owner required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('team-hq:' || p_club::text, 0));
  if not public.team_hq_claim_owner(p_actor,p_club) then raise exception 'Approved club owner required'; end if;
  select * into v_staff from public.team_hq_staff
    where club_id = p_club and user_id = p_target and revoked_at is null
    for update;
  if not found then raise exception 'Active manager grant not found'; end if;
  update public.team_hq_staff set revoked_at = now()
    where club_id = p_club and user_id = p_target;
  update public.team_hq_invitations set revoked_at = now()
    where club_id = p_club and accepted_by = p_target and revoked_at is null;
  -- Invalidate pending invitations addressed to the same verified account.
  -- Otherwise an owner could revoke a manager while a second invitation
  -- remains available for immediate re-acceptance.
  update public.team_hq_invitations set revoked_at = now()
    where club_id = p_club and revoked_at is null and accepted_at is null
      and lower(trim(invitee_email)) = (
        select lower(trim(email)) from auth.users where id = p_target
      );
  insert into public.team_hq_audit (club_id,actor_id,target_user_id,action,detail)
    values (p_club,p_actor,p_target,'revoke',jsonb_build_object('prior_inviter',v_staff.invited_by));
  return true;
end;
$$;
revoke all on function public.team_hq_revoke_manager(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.team_hq_revoke_manager(uuid,uuid,uuid) to service_role;

DO $verify$ BEGIN IF EXISTS(SELECT FROM pg_class c WHERE c.oid IN ('public.team_hq_staff'::regclass,'public.team_hq_invitations'::regclass,'public.team_hq_audit'::regclass) AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role'))r(role) WHERE has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('public.team_hq_claim_owner(uuid,uuid)'::regprocedure,'public.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'public.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'public.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR NOT has_function_privilege('service_role',p.oid,'EXECUTE') OR NOT p.prosecdef OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[])) THEN RAISE EXCEPTION 'Staff access boundary incorrect'; END IF; END $verify$;
ROLLBACK;

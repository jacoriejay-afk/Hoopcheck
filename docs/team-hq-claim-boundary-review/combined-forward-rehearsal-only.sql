-- Review only: combined candidate supersedes standalone directory/staff/dispatcher files. Women's approval remains held. No production execution authorized.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL search_path TO public;
DO $guard$ BEGIN
IF current_user<>'postgres' OR EXISTS(SELECT FROM public.profile_claim_requests) OR EXISTS(SELECT FROM public.team_fan_group_moderators WHERE moderator_type='club_admin') OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profile_claim_requests'::regclass AND attname='team_directory' AND NOT attisdropped) OR to_regprocedure('public.enforce_team_claim_directory()') IS NOT NULL OR to_regprocedure('public.notify_approved_team_managers_of_review()') IS NOT NULL OR to_regclass('public.team_manager_alert_preferences') IS NOT NULL OR to_regclass('public.team_manager_review_delivery') IS NOT NULL OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.reviews'::regclass AND tgname='tm2_review_manager_alert') THEN RAISE EXCEPTION 'Directory/alert baseline changed'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_team_profile_claimed') IS DISTINCT FROM 'f4893a86edfb8d29ca6d00a76cd85b2c' THEN RAISE EXCEPTION 'Function baseline changed'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='set_claimed_team_logo') IS DISTINCT FROM 'c65cc1f93224f9f9749f44ea4eb23240' THEN RAISE EXCEPTION 'Function baseline changed'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='transfer_team_fan_group_moderator') IS DISTINCT FROM 'c2b5bd4f666c7b4464ab2a9c0875b0eb' THEN RAISE EXCEPTION 'Function baseline changed'; END IF;
END $guard$;
DO $guard$ BEGIN IF current_user<>'postgres' OR EXISTS(SELECT FROM public.profile_claim_requests WHERE entity_type='team') OR to_regclass('public.team_hq_staff') IS NOT NULL OR to_regclass('public.team_hq_invitations') IS NOT NULL OR to_regclass('public.team_hq_audit') IS NOT NULL OR to_regprocedure('public.team_hq_claim_owner(uuid,uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_create_invitation(uuid,uuid,text)') IS NOT NULL OR to_regprocedure('public.team_hq_accept_invitation(uuid,uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_revoke_manager(uuid,uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Staff foundation baseline changed'; END IF; END $guard$;
DO $integrity$ BEGIN
IF (SELECT count(*) FROM supabase_migrations.schema_migrations)<>223 OR to_regprocedure('public.team_hq_staff_execute(jsonb)') IS NOT NULL OR (SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid='public.profile_claim_requests'::regclass AND tgname='profile_claim_team_fan_group_moderator') IS DISTINCT FROM 'CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION transfer_team_fan_group_moderator()' OR (SELECT to_jsonb(p) FROM pg_policies p WHERE schemaname='storage' AND tablename='objects' AND policyname='Approved team claimants upload their logo') IS DISTINCT FROM '{"cmd":"INSERT","qual":null,"roles":["authenticated"],"tablename":"objects","permissive":"PERMISSIVE","policyname":"Approved team claimants upload their logo","schemaname":"storage","with_check":"((bucket_id = ''team-logos''::text) AND ((storage.foldername(name))[1] = ANY (ARRAY[''teams''::text, ''womens_teams''::text])) AND (EXISTS ( SELECT 1\n   FROM profile_claim_requests c\n  WHERE ((c.entity_type = ''team''::text) AND ((c.entity_id)::text = (storage.foldername(objects.name))[2]) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = ''approved''::text)))))"}'::jsonb OR (SELECT to_jsonb(p) FROM pg_policies p WHERE schemaname='public' AND tablename='team_fanfeed_posts' AND policyname='approved team claimants delete own official updates') IS DISTINCT FROM '{"cmd":"DELETE","qual":"((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1\n   FROM profile_claim_requests c\n  WHERE ((c.entity_type = ''team''::text) AND (c.entity_id = team_fanfeed_posts.team_id) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = ''approved''::text)))))","roles":["authenticated"],"tablename":"team_fanfeed_posts","permissive":"PERMISSIVE","policyname":"approved team claimants delete own official updates","schemaname":"public","with_check":null}'::jsonb THEN RAISE EXCEPTION 'Combined Team HQ baseline drift'; END IF;
IF (SELECT p.proacl::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_team_profile_claimed') IS DISTINCT FROM '{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' THEN RAISE EXCEPTION 'Existing function ACL drift'; END IF;
IF (SELECT p.proacl::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='set_claimed_team_logo') IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}' THEN RAISE EXCEPTION 'Existing function ACL drift'; END IF;
IF (SELECT p.proacl::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='transfer_team_fan_group_moderator') IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}' THEN RAISE EXCEPTION 'Existing function ACL drift'; END IF;
END $integrity$;
ALTER TABLE public.profile_claim_requests ADD COLUMN team_directory text;
ALTER TABLE public.profile_claim_requests ADD CONSTRAINT team_claim_explicit_directory CHECK ((entity_type='team' AND team_directory IS NOT NULL AND team_directory IN ('men','women')) OR (entity_type='coach' AND team_directory IS NULL));
CREATE FUNCTION public.enforce_team_claim_directory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='INSERT' AND NEW.entity_type='team' AND NEW.team_directory IS NULL THEN NEW.team_directory:='men'; END IF;
 IF TG_OP='UPDATE' AND (NEW.entity_type,NEW.entity_id,NEW.requester_id,NEW.team_directory) IS DISTINCT FROM (OLD.entity_type,OLD.entity_id,OLD.requester_id,OLD.team_directory) THEN RAISE EXCEPTION 'Claim identity is immutable' USING ERRCODE='22023'; END IF;
 IF NEW.entity_type='team' THEN
  IF NEW.team_directory='men' AND NOT EXISTS(SELECT FROM public.teams t WHERE t.id=NEW.entity_id) THEN RAISE EXCEPTION 'Invalid directory target' USING ERRCODE='22023'; END IF;
  IF NEW.team_directory='women' AND NOT EXISTS(SELECT FROM public.womens_teams t WHERE t.id=NEW.entity_id) THEN RAISE EXCEPTION 'Invalid directory target' USING ERRCODE='22023'; END IF;
  -- Legacy service-role claim consumers must be reconciled before approval.
  IF NEW.team_directory='women' AND NEW.status='approved' THEN RAISE EXCEPTION 'Women''s Team HQ approval is held pending full directory acceptance' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.enforce_team_claim_directory() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER enforce_team_claim_directory BEFORE INSERT OR UPDATE ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION public.enforce_team_claim_directory();
DROP INDEX public.profile_claim_one_pending_per_entity_idx;
DROP INDEX public.profile_claim_one_approved_per_entity_idx;
CREATE UNIQUE INDEX profile_claim_one_pending_per_entity_idx ON public.profile_claim_requests(entity_type,entity_id,coalesce(team_directory,'')) WHERE status='pending';
CREATE UNIQUE INDEX profile_claim_one_approved_per_entity_idx ON public.profile_claim_requests(entity_type,entity_id,coalesce(team_directory,'')) WHERE status='approved';
CREATE OR REPLACE FUNCTION public.transfer_team_fan_group_moderator() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF TG_OP<>'INSERT' AND OLD.entity_type='team' AND OLD.team_directory='men' AND OLD.status='approved' THEN
  DELETE FROM public.team_fan_group_moderators m WHERE m.team_id=OLD.entity_id AND m.user_id=OLD.requester_id AND m.moderator_type='club_admin' AND NOT EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.status='approved' AND c.entity_id=OLD.entity_id AND c.requester_id=OLD.requester_id);
 END IF;
 IF TG_OP<>'DELETE' AND NEW.entity_type='team' AND NEW.team_directory='men' AND NEW.status='approved' THEN
  INSERT INTO public.team_fan_group_moderators(team_id,user_id,moderator_type) VALUES(NEW.entity_id,NEW.requester_id,'club_admin') ON CONFLICT(team_id,user_id) DO NOTHING;
 END IF;
 RETURN NULL;
END $fn$;
DROP TRIGGER profile_claim_team_fan_group_moderator ON public.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR DELETE OR UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION public.transfer_team_fan_group_moderator();
CREATE OR REPLACE FUNCTION public.is_team_profile_claimed(p_team_id uuid,p_team_table text DEFAULT 'teams') RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT CASE WHEN p_team_table='teams' THEN EXISTS(SELECT FROM public.teams t JOIN public.profile_claim_requests c ON c.entity_id=t.id WHERE t.id=p_team_id AND c.entity_type='team' AND c.team_directory='men' AND c.status='approved') WHEN p_team_table='womens_teams' THEN EXISTS(SELECT FROM public.womens_teams t JOIN public.profile_claim_requests c ON c.entity_id=t.id WHERE t.id=p_team_id AND c.entity_type='team' AND c.team_directory='women' AND c.status='approved') ELSE false END
$fn$;
CREATE OR REPLACE FUNCTION public.set_claimed_team_logo(p_team_id uuid, p_logo_url text, p_logo_bg text DEFAULT 'transparent'::text, p_team_table text DEFAULT 'teams'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true then
    raise exception 'Authentication required';
  end if;
  if p_logo_bg not in ('transparent', 'light', 'dark') then
    raise exception 'Invalid logo background';
  end if;
  if p_team_table not in ('teams', 'womens_teams') then
    raise exception 'Invalid team table';
  end if;
  if p_logo_url is null or p_logo_url !~ ('^https://ucbdceaieyenljcwlhnj[.]supabase[.]co/storage/v1/object/public/team-logos/' || p_team_table || '/' || p_team_id::text || '/[^?]+$') then
    raise exception 'Logo must be stored in this team''s HoopCheck Storage path';
  end if;
  if not exists (
    select 1 from public.profile_claim_requests c
    where c.entity_type = 'team'
      and c.entity_id = p_team_id
      and c.team_directory = CASE p_team_table WHEN 'teams' THEN 'men' WHEN 'womens_teams' THEN 'women' END
      and c.requester_id = auth.uid()
      and c.status = 'approved'
  ) then
    raise exception 'An approved claim for this team is required';
  end if;
  if p_team_table = 'teams' then
    update public.teams set logo_url = p_logo_url, logo_bg = p_logo_bg where id = p_team_id;
  else
    update public.womens_teams set logo_url = p_logo_url, logo_bg = p_logo_bg where id = p_team_id;
  end if;
  if not found then raise exception 'Team not found'; end if;
end;
$function$
;
ALTER POLICY "Approved team claimants upload their logo" ON storage.objects WITH CHECK (bucket_id='team-logos' AND (storage.foldername(name))[1] IN ('teams','womens_teams') AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE AND EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory=CASE (storage.foldername(objects.name))[1] WHEN 'teams' THEN 'men' WHEN 'womens_teams' THEN 'women' END AND c.entity_id::text=(storage.foldername(objects.name))[2] AND c.requester_id=auth.uid() AND c.status='approved'));
ALTER POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts USING(author_id=auth.uid() AND EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=team_fanfeed_posts.team_id AND c.requester_id=auth.uid() AND c.status='approved'));
CREATE TABLE public.team_manager_alert_preferences(user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,new_review boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,team_id));
CREATE TABLE public.team_manager_review_delivery(review_id uuid NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(review_id,user_id));
ALTER TABLE public.team_manager_alert_preferences ENABLE ROW LEVEL SECURITY; ALTER TABLE public.team_manager_alert_preferences FORCE ROW LEVEL SECURITY;
ALTER TABLE public.team_manager_review_delivery ENABLE ROW LEVEL SECURITY; ALTER TABLE public.team_manager_review_delivery FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_manager_alert_preferences,public.team_manager_review_delivery FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.team_manager_alert_preferences TO authenticated;
CREATE POLICY manager_alert_own_scope ON public.team_manager_alert_preferences FOR ALL TO authenticated USING(user_id=auth.uid() AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE AND EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=team_manager_alert_preferences.team_id AND c.requester_id=auth.uid() AND c.status='approved')) WITH CHECK(user_id=auth.uid() AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE AND EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=team_manager_alert_preferences.team_id AND c.requester_id=auth.uid() AND c.status='approved'));
CREATE FUNCTION public.notify_approved_team_managers_of_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NEW.team_id IS NULL OR NEW.status IS DISTINCT FROM 'approved' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='approved' THEN RETURN NEW; END IF;
 WITH recipients AS (
  SELECT DISTINCT c.requester_id AS user_id FROM public.profile_claim_requests c JOIN public.profiles p ON p.id=c.requester_id JOIN public.user_preferences u ON u.user_id=c.requester_id
  LEFT JOIN public.team_manager_alert_preferences pref ON pref.user_id=c.requester_id AND pref.team_id=c.entity_id
  WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=NEW.team_id AND c.status='approved' AND p.is_adult IS TRUE AND p.account_type IN ('coach','manager') AND p.moderation_status='normal' AND u.notifications_enabled IS TRUE AND coalesce(pref.new_review,true)
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
 ), reserved AS (
  INSERT INTO public.team_manager_review_delivery(review_id,user_id) SELECT NEW.id,user_id FROM recipients ON CONFLICT DO NOTHING RETURNING user_id
 )
 INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body)
 SELECT user_id,'team',NEW.team_id,'review','New review on your club','A published club review is awaiting your official response.' FROM reserved;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.notify_approved_team_managers_of_review() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER tm2_review_manager_alert AFTER INSERT OR UPDATE OF status ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.notify_approved_team_managers_of_review();
-- TEAMHQ-1 Part A: private, club-scoped manager grants and immutable audit events.
-- Migration is staged only; do not apply to production without review.
-- One approved team owner per club, prerequisite for atomic transfer.
-- Read-only production preflight found zero duplicate approved rows.
CREATE FUNCTION public.team_hq_claim_owner(p_actor uuid,p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT p_actor IS NOT NULL AND p_club IS NOT NULL AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_actor AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT 1 FROM public.teams t WHERE t.id=p_club AND t.active IS TRUE)
 AND EXISTS(SELECT 1 FROM public.profile_claim_requests c WHERE c.requester_id=p_actor AND c.entity_type='team' AND c.team_directory='men' AND c.entity_id=p_club AND c.status='approved')
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_claim_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_claim_owner(uuid,uuid) TO service_role;
-- The directory-scoped approved claim index already enforces uniqueness.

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
CREATE FUNCTION public.team_hq_staff_execute(p_operation jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); op text; club uuid; invitation uuid; target uuid; expected text[]; result jsonb;
BEGIN
 IF a IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=a AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') OR EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=a AND d.status IN ('pending','processing','failed','completed')) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_operation) IS DISTINCT FROM 'object' OR length(p_operation::text)>2048 THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 op:=p_operation->>'action';
 expected:=CASE op WHEN 'list_clubs' THEN ARRAY['action'] WHEN 'list_staff' THEN ARRAY['action','directory','clubId'] WHEN 'invite' THEN ARRAY['action','directory','clubId','email'] WHEN 'accept' THEN ARRAY['action','invitationId'] WHEN 'revoke' THEN ARRAY['action','directory','clubId','userId'] ELSE NULL END;
 IF expected IS NULL OR NOT (p_operation ?& expected) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) k(key) WHERE NOT(k.key=ANY(expected))) OR EXISTS(SELECT 1 FROM jsonb_each(p_operation) j WHERE jsonb_typeof(j.value)<>'string') THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 IF op='list_clubs' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (SELECT DISTINCT c.entity_id AS "clubId", 'men'::text AS directory FROM public.profile_claim_requests c WHERE c.requester_id=a AND c.entity_type='team' AND c.status='approved' AND public.team_hq_claim_owner(a,c.entity_id) ORDER BY c.entity_id LIMIT 100) q;
  RETURN result;
 END IF;
 IF op='accept' THEN
  invitation:=(p_operation->>'invitationId')::uuid;
  RETURN jsonb_build_object('clubId',public.team_hq_accept_invitation(a,invitation),'directory','men');
 END IF;
 IF p_operation->>'directory' IS DISTINCT FROM 'men' THEN RAISE EXCEPTION 'Unavailable directory' USING ERRCODE='42501'; END IF;
 club:=(p_operation->>'clubId')::uuid;
 IF NOT public.team_hq_claim_owner(a,club) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF op='invite' THEN
  IF length(p_operation->>'email')>254 OR (p_operation->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid email' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('invitationId',public.team_hq_create_invitation(a,club,p_operation->>'email'));
 ELSIF op='revoke' THEN
  target:=(p_operation->>'userId')::uuid;
  RETURN to_jsonb(public.team_hq_revoke_manager(a,club,target));
 ELSIF op='list_staff' THEN
  SELECT jsonb_build_object('staff',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT s.user_id AS "userId",s.accepted_at AS "acceptedAt" FROM public.team_hq_staff s WHERE s.club_id=club AND s.revoked_at IS NULL ORDER BY s.accepted_at DESC,s.user_id LIMIT 100) q),'[]'::jsonb),'invitations',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT i.id AS "invitationId",i.invitee_email AS email,i.expires_at AS "expiresAt" FROM public.team_hq_invitations i WHERE i.club_id=club AND i.invited_by=a AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC,i.id LIMIT 100) q),'[]'::jsonb)) INTO result;
  RETURN result;
 END IF;
 RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
END $fn$;
REVOKE ALL ON FUNCTION public.team_hq_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_staff_execute(jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.team_hq_claim_owner(uuid,uuid),public.team_hq_create_invitation(uuid,uuid,text),public.team_hq_accept_invitation(uuid,uuid),public.team_hq_revoke_manager(uuid,uuid,uuid) FROM service_role;

DO $verify$ BEGIN
IF NOT has_function_privilege('authenticated','public.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('anon','public.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('service_role','public.team_hq_staff_execute(jsonb)','EXECUTE') OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('public.team_hq_claim_owner(uuid,uuid)'::regprocedure,'public.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'public.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'public.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND EXISTS(SELECT FROM (VALUES('authenticated'),('anon'),('service_role'))r(role) WHERE has_function_privilege(r.role,p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Dispatcher ACL failure'; END IF;
END $verify$;
ROLLBACK;

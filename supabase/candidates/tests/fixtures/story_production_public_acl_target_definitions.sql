CREATE OR REPLACE FUNCTION public.can_view_player_feed_post(p_author_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select
    p_author_id = (select auth.uid())
    or public.is_current_user_admin_or_moderator()
    or exists (
      select 1
      from public.profiles viewer
      join public.membership_authorizations sub on sub.user_id = viewer.id
      join public.profiles author on author.id = p_author_id
      join public.follow_relationships fr on fr.follower_id = viewer.id
        and fr.target_id = p_author_id
        and fr.target_type = author.account_type
      where viewer.id = (select auth.uid())
        and viewer.account_type in ('player','fan','coach','agent','scout','club_admin','manager')
        and author.account_type in ('player','fan','coach','agent','scout','club_admin','manager')
        and sub.plan in ('pro','premium')
        and sub.status in ('active','trialing')
        and coalesce(sub.access_status,'active') in ('active','trialing','pro','premium')
        and (sub.current_period_end is null or sub.current_period_end > now())
        and (
          viewer.account_type <> 'player' or author.account_type <> 'player'
          or (
            viewer.current_country is not null
            and author.current_country is not null
            and lower(viewer.current_country) = lower(author.current_country)
          )
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.check_profile_text_safety()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare txt text:=lower(coalesce(new.bio,'')||' '||coalesce(new.interests,'')||' '||coalesce(new.experience_summary,'')||' '||coalesce(new.display_name,''));
begin
 if txt ~ '\m(fuck|shit|bitch|cunt|nigger|nigga|porn|xxx|sexcam|onlyfans)\M' then
  raise exception 'Profile text contains prohibited language or explicit content';
 end if;
 return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.lock_player_identity_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$begin
  if tg_op = 'UPDATE' then
    if old.username is not null and new.username is distinct from old.username then
      raise exception 'Username is locked after account creation';
    end if;
    if old.account_type = 'player' and new.years_pro is distinct from old.years_pro then
      raise exception 'Professional years are locked after account creation';
    end if;
  end if;
  return new;
end;$function$;

CREATE OR REPLACE FUNCTION public.prevent_user_moderation_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
 if (select auth.role()) = 'service_role' then return new; end if;
 if (select auth.uid()) is distinct from new.id and not public.is_current_user_admin_or_moderator() then
   raise exception 'Unauthorized profile update';
 end if;
 if (select auth.uid()) = new.id and not public.is_current_user_admin_or_moderator() then
   new.moderation_status:=old.moderation_status;
   new.moderation_note:=old.moderation_note;
   new.moderation_updated_at:=old.moderation_updated_at;
   new.moderation_updated_by:=old.moderation_updated_by;
   new.avatar_moderation_status:=old.avatar_moderation_status;
   new.avatar_moderation_note:=old.avatar_moderation_note;
 end if;
 return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.prevent_user_privileged_profile_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  -- Allow trusted server-side service-role operations, but never treat a
  -- missing end-user identity alone as proof of trust.
  if coalesce((select auth.role()), '') = 'service_role' then
    return new;
  end if;

  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  if (new.player_verified is distinct from old.player_verified
      or new.player_verified_at is distinct from old.player_verified_at
      or new.selected_team_verified is distinct from old.selected_team_verified)
     and (not public.is_approved_claim_owner()
          or public.get_current_user_admin_role() is distinct from 'admin') then
    raise exception 'Only approved owner administrators may change player verification'
      using errcode = '42501';
  end if;

  if public.is_current_user_admin_or_moderator() then
    return new;
  end if;

  if new.account_type is distinct from old.account_type then
    raise exception 'Account type can only be changed through an authorized workflow';
  end if;

  -- Unverified players may choose/update their intended team during onboarding.
  -- Once verified, team affiliations are locked against self-service changes.
  if old.player_verified is true
     and (
       new.selected_team_id is distinct from old.selected_team_id
       or new.selected_womens_team_id is distinct from old.selected_womens_team_id
     ) then
    raise exception 'Verified player team affiliation can only be changed through an authorized workflow';
  end if;

  if new.coach_profile_id is distinct from old.coach_profile_id
     or new.coach_verified is distinct from old.coach_verified
     or new.coach_verified_at is distinct from old.coach_verified_at then
    raise exception 'Coach verification can only be changed through an authorized workflow';
  end if;

  if new.profile_claimed is distinct from old.profile_claimed
     or new.claimed_at is distinct from old.claimed_at then
    raise exception 'Profile claim status can only be changed through an authorized workflow';
  end if;

  if new.identity_verification_status is distinct from old.identity_verification_status
     or new.stripe_identity_verification_session_id is distinct from old.stripe_identity_verification_session_id then
    raise exception 'Identity verification can only be changed through the verification workflow';
  end if;

  -- Moderation decisions and audit attribution are admin-controlled. Ordinary
  -- users may edit their profile content, but cannot approve/reject themselves
  -- or rewrite moderation notes and attribution.
  if new.moderation_status is distinct from old.moderation_status
     or new.moderation_note is distinct from old.moderation_note
     or new.moderation_updated_at is distinct from old.moderation_updated_at
     or new.moderation_updated_by is distinct from old.moderation_updated_by
     or new.avatar_moderation_status is distinct from old.avatar_moderation_status
     or new.avatar_moderation_note is distinct from old.avatar_moderation_note then
    raise exception 'Profile moderation fields can only be changed through an authorized moderation workflow';
  end if;

  if new.basketball_type is distinct from old.basketball_type
     and (old.player_verified is true or new.player_verified is true) then
    raise exception 'Basketball type cannot be changed after player verification';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.touch_last_seen()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  update public.profiles set last_seen_at=now(), updated_at=now() where id=(select auth.uid());
$function$;
CREATE TRIGGER profile_text_safety BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION check_profile_text_safety();
CREATE TRIGGER profiles_lock_player_identity_fields BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION lock_player_identity_fields();
CREATE TRIGGER protect_profile_moderation_fields BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION prevent_user_moderation_fields();
CREATE TRIGGER prevent_user_privileged_profile_fields BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION prevent_user_privileged_profile_fields();

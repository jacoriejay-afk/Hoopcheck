-- Review-only, never enable privacy or install production privileges here.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.public_follow_account_view(uuid)') IS NULL OR
    to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NULL OR
    to_regprocedure('hoopcheck_follow_private.caller_ok()') IS NULL OR
    to_regprocedure('hoopcheck_follow_private.known_target(uuid,uuid)') IS NULL THEN
 RAISE EXCEPTION 'Profile privacy prerequisites absent'; END IF;
END $$;

-- Exact verified production and isolated present-function preimages.
DO $catalog$ BEGIN
 IF to_regprocedure('hoopcheck_security.player_profile(uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'Unexpected alternate player profile helper; stop for explicit review'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.get_public_player_profile(uuid)') AND (
    (md5(p.prosrc)='d9cd27d5b6e426397674d48184530b24' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS FALSE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=public']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
    OR (md5(p.prosrc)='36564aeb9bc190f3682b8cb5405bb631' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS FALSE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=public']::text[] AND p.proacl::text='{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: public.get_public_player_profile(uuid)'; END IF;
END $catalog$;

-- Identity remains available only when legacy caller visibility and the new
-- account relationship gate allow it. Private content metadata is separately
-- masked. This helper is caller-bound, no arbitrary viewer parameter.
CREATE FUNCTION hoopcheck_security.player_identity_allowed(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT CASE WHEN public.hoopcheck_account_privacy_policy_active() IS FALSE THEN true
 WHEN public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM true THEN false
 WHEN auth.uid() IS NOT NULL THEN hoopcheck_follow_private.caller_ok() AND hoopcheck_follow_private.known_target(auth.uid(),p_owner)
 WHEN COALESCE(auth.jwt()->>'role','anon')='anon' THEN hoopcheck_follow_private.known_target(NULL,p_owner)
 ELSE false END $$;
REVOKE ALL ON FUNCTION hoopcheck_security.player_identity_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Existing public profile RPC ACL already authorizes service_role; maintain
-- dark behavior through these narrow caller-bound helpers only. Active null
-- service subject fails closed; no table grant or owner override.
GRANT EXECUTE ON FUNCTION hoopcheck_security.player_identity_allowed(uuid) TO anon,authenticated,service_role;
-- Caller-bound wrapper in the already-exposed restricted security schema;
-- do not grant anon new USAGE on private.
CREATE FUNCTION hoopcheck_security.player_content_allowed(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT CASE WHEN public.hoopcheck_account_privacy_policy_active() IS FALSE THEN true
 WHEN hoopcheck_security.player_identity_allowed(p_owner) THEN private.hoopcheck_content_owner_allowed(p_owner)
 ELSE false END $$;
REVOKE ALL ON FUNCTION hoopcheck_security.player_content_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_security.player_content_allowed(uuid) TO anon,authenticated,service_role;


-- Both audited projects have no hoopcheck_security.player_profile(uuid); do not create it.

-- Isolated legacy lookup remains public-only; correct its overly broad country
-- projection to the same explicit consent boundary as production. Never grant
-- new raw profile columns or create an alternate profile reader.
DO $profile_variant$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.get_public_player_profile(uuid)'::regprocedure)='d9cd27d5b6e426397674d48184530b24' THEN
  EXECUTE $ddl$create or replace function public.get_public_player_profile(p_user_id uuid)
returns table(
  id uuid,
  display_name text,
  avatar_url text,
  country text,
  bio text,
  player_position text,
  years_pro integer,
  current_country text,
  current_team text,
  player_verified boolean,
  player_verified_at timestamptz
)
language sql
stable
set search_path = public
as $$
  select
    p.id,
    p.display_name,
    case
      when coalesce(p.avatar_moderation_status, 'approved') = 'approved' then p.avatar_url
      else null
    end,
    p.country,
    p.bio,
    p.position,
    CASE WHEN hoopcheck_security.player_content_allowed(p.id) THEN p.years_pro ELSE NULL END,
    case when hoopcheck_security.player_content_allowed(p.id) AND (p.id = auth.uid() or p.current_country_public is true) then p.current_country else null end,
    p.current_team,
    p.player_verified,
    CASE WHEN hoopcheck_security.player_content_allowed(p.id) THEN p.player_verified_at ELSE NULL END
  from public.profiles p
  where p.id = p_user_id
    and p.account_type = 'player'
    and hoopcheck_security.player_identity_allowed(p.id)
    and (
      p.profile_visibility = 'public'
      or (
        p.profile_visibility = 'players_only'
        and exists (
          select 1 from public.profiles viewer
          where viewer.id = auth.uid() and viewer.account_type = 'player'
        )
      )
    )
    and (p.moderation_status is null or p.moderation_status <> 'suspended');
$$;$ddl$;
 ELSIF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.get_public_player_profile(uuid)'::regprocedure)='36564aeb9bc190f3682b8cb5405bb631' THEN
  EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.get_public_player_profile(p_user_id uuid)
 RETURNS TABLE(id uuid, display_name text, avatar_url text, country text, bio text, player_position text, years_pro integer, current_country text, current_team text, player_verified boolean, player_verified_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select
    p.id,
    p.display_name,
    case
      when coalesce(p.avatar_moderation_status, 'approved') = 'approved' then p.avatar_url
      else null
    end,
    p.country,
    p.bio,
    p.position,
    CASE WHEN hoopcheck_security.player_content_allowed(p.id) THEN p.years_pro ELSE NULL END,
    CASE WHEN hoopcheck_security.player_content_allowed(p.id) AND (p.id=auth.uid() OR p.current_country_public IS TRUE) THEN p.current_country ELSE NULL END,
    p.current_team,
    p.player_verified,
    CASE WHEN hoopcheck_security.player_content_allowed(p.id) THEN p.player_verified_at ELSE NULL END
  from public.profiles p
  where p.id = p_user_id
    and p.account_type = 'player'
    and hoopcheck_security.player_identity_allowed(p.id)
    and p.profile_visibility = 'public'
    and p.moderation_status <> 'suspended';
$function$;$ddl$;
 ELSE RAISE EXCEPTION 'Player profile preimage drifted during review'; END IF;
END $profile_variant$;

-- Narrow projection of literal verified selected directory ID only. No
-- inferred status, no raw profile fields, no caller-controlled viewer ID.
-- Wrapper uses caller's real legacy profile RLS; internal helper independently
-- repeats legacy role and signed visibility for direct invocation defense.
CREATE FUNCTION hoopcheck_security.player_card_selection(p_player_id uuid)
RETURNS TABLE(entity_id uuid, entity_type text,display_name text,free_agent boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT CASE WHEN p.free_agent IS TRUE THEN NULL
             WHEN w.id IS NOT NULL AND t.basketball_type='womens' THEN w.id
             WHEN w.id IS NULL AND p.selected_womens_team_id IS NULL AND t.basketball_type='mens' THEN t.id END,
         CASE WHEN p.free_agent IS TRUE THEN NULL
             WHEN w.id IS NOT NULL AND t.basketball_type='womens' THEN 'womens-team'
             WHEN w.id IS NULL AND p.selected_womens_team_id IS NULL AND t.basketball_type='mens' THEN 'team' END,
         CASE WHEN p.free_agent IS TRUE THEN NULL
             WHEN w.id IS NOT NULL AND t.basketball_type='womens' THEN w.name
             WHEN w.id IS NULL AND p.selected_womens_team_id IS NULL AND t.basketball_type='mens' THEN t.name END,
         CASE WHEN p.free_agent IS TRUE THEN true ELSE NULL END
 FROM public.profiles p
 LEFT JOIN public.teams t ON t.id=COALESCE(p.selected_womens_team_id,p.selected_team_id)
   AND t.active IS TRUE AND p.player_verified IS TRUE AND p.selected_team_verified IS TRUE
   AND (p.selected_team_id IS NULL OR p.selected_womens_team_id IS NULL OR p.selected_team_id=p.selected_womens_team_id)
 LEFT JOIN public.womens_teams w ON w.id=p.selected_womens_team_id AND w.active IS TRUE
 WHERE auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND hoopcheck_follow_private.caller_ok()
 AND p.id=p_player_id AND p.account_type='player'
 AND (p.profile_visibility='public' OR (p.profile_visibility='players_only' AND EXISTS(SELECT 1 FROM public.profiles v WHERE v.id=auth.uid() AND v.account_type='player')))
 AND hoopcheck_security.player_identity_allowed(p.id)
 AND (public.public_follow_account_view(p.id)->>'status')='ok'
 AND (public.public_follow_account_view(p.id)->>'enabled')='true'
$$;
REVOKE ALL ON FUNCTION hoopcheck_security.player_card_selection(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_security.player_card_selection(uuid) TO authenticated;
CREATE FUNCTION public.get_public_player_card_selection(p_player_id uuid)
RETURNS TABLE(entity_id uuid,entity_type text,display_name text,free_agent boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
 SELECT s.entity_id,s.entity_type,s.display_name,s.free_agent
 FROM hoopcheck_security.player_card_selection(p_player_id) s
 WHERE EXISTS(SELECT 1 FROM public.get_public_player_profile(p_player_id))
$$;
REVOKE ALL ON FUNCTION public.get_public_player_card_selection(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_public_player_card_selection(uuid) TO authenticated;
ROLLBACK;

-- Review only; after combined and capabilities packages. No live authorization.
BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
IF current_user<>'postgres' OR to_regprocedure('public.team_hq_can_manage_men(uuid)') IS NULL OR to_regprocedure('public.team_hq_delegated_clubs()') IS NOT NULL OR to_regprocedure('public.team_hq_publish_moderated_update(uuid,uuid,text,text)') IS NOT NULL THEN RAISE EXCEPTION 'Delegation prerequisites changed'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_team_fan_group_member') IS DISTINCT FROM '0393404e879f340bdbff268763c86072' OR (SELECT p.proacl::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_team_fan_group_member') IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}' THEN RAISE EXCEPTION 'Group helper drift'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_team_fan_group_moderator') IS DISTINCT FROM '297e07eb6f58889176b43c9246b94dc3' OR (SELECT p.proacl::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_team_fan_group_moderator') IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}' THEN RAISE EXCEPTION 'Group helper drift'; END IF;
END $guard$;
CREATE FUNCTION public.team_hq_delegated_clubs() RETURNS TABLE(club_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT DISTINCT t.id FROM public.teams t
 WHERE t.active IS TRUE AND (EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.requester_id=auth.uid() AND c.entity_type='team' AND c.team_directory='men' AND c.entity_id=t.id AND c.status='approved') OR EXISTS(SELECT FROM public.team_hq_staff s WHERE s.club_id=t.id AND s.user_id=auth.uid() AND s.revoked_at IS NULL))
 AND public.team_hq_can_manage_men(t.id) ORDER BY t.id LIMIT 100
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_delegated_clubs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_delegated_clubs() TO authenticated;
CREATE FUNCTION public.team_hq_publish_moderated_update(p_actor uuid,p_team uuid,p_body text,p_image text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.team_fanfeed_posts%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR p_team IS NULL OR NOT EXISTS(SELECT FROM public.profiles u WHERE u.id=p_actor AND u.account_type IN ('coach','manager') AND u.is_adult IS TRUE AND u.moderation_status='normal') OR EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed')) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('team-hq:'||p_team::text,0));
 IF NOT (public.team_hq_claim_owner(p_actor,p_team) OR EXISTS(SELECT FROM public.team_hq_staff s WHERE s.club_id=p_team AND s.user_id=p_actor AND s.revoked_at IS NULL AND public.team_hq_claim_owner(s.invited_by,p_team))) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 1000 OR (p_image IS NOT NULL AND p_image !~ ('^hoopfeed-private-images/team-posts/'||p_team::text||'/'||p_actor::text||'/[0-9a-f-]{36}[.](jpg|png|webp)$')) THEN RAISE EXCEPTION 'Invalid update' USING ERRCODE='22023'; END IF;
 INSERT INTO public.team_fanfeed_posts(team_id,author_id,body,image_url,status) VALUES(p_team,p_actor,btrim(p_body),p_image,'published') RETURNING * INTO p;
 RETURN jsonb_build_object('id',p.id,'team_id',p.team_id,'body',p.body,'image_url',p.image_url,'created_at',p.created_at,'status',p.status);
END $fn$;
REVOKE ALL ON FUNCTION public.team_hq_publish_moderated_update(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_publish_moderated_update(uuid,uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.is_team_fan_group_member(p_team_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
    public.team_hq_can_manage_men(p_team_id) OR 
    exists(
      select 1 from public.team_fan_group_members m
      join public.profiles p on p.id=m.user_id and p.account_type='fan'
      where m.team_id=p_team_id and m.user_id=auth.uid()
    ) or exists(select 1 from public.team_fan_group_moderators m where m.team_id=p_team_id and m.user_id=auth.uid())
    or (
      exists(select 1 from public.team_fan_group_moderators m where m.team_id=p_team_id and m.moderator_type='platform')
      and public.is_current_user_admin_or_moderator()
    )
  ) end;
$function$
;
CREATE OR REPLACE FUNCTION public.is_team_fan_group_moderator(p_team_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
    public.team_hq_can_manage_men(p_team_id) OR 
    exists(select 1 from public.team_fan_group_moderators m where m.team_id=p_team_id and m.user_id=auth.uid())
    or (exists(select 1 from public.team_fan_group_moderators m where m.team_id=p_team_id and m.moderator_type='platform')
        and public.is_current_user_admin_or_moderator())
  ) end;
$function$
;
ALTER POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts USING(author_id=auth.uid() AND public.team_hq_can_manage_men(team_id));
ROLLBACK;

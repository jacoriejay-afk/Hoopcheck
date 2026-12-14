-- Data-preserving containment, not an automatic rollback.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.team_hq_publish_moderated_update(uuid,uuid,text,text),public.team_hq_delegated_clubs() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.is_team_fan_group_member(p_team_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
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
 SET search_path TO 'public'
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
    exists(select 1 from public.team_fan_group_moderators m where m.team_id=p_team_id and m.user_id=auth.uid())
    or (exists(select 1 from public.team_fan_group_moderators m where m.team_id=p_team_id and m.moderator_type='platform')
        and public.is_current_user_admin_or_moderator())
  ) end;
$function$
;
ALTER POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts USING(author_id=auth.uid() AND EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.entity_type='team' AND c.team_directory='men' AND c.entity_id=team_fanfeed_posts.team_id AND c.requester_id=auth.uid() AND c.status='approved'));
ROLLBACK;

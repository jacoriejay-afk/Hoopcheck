-- Review only: unused-only rollback restores old vulnerable definitions; never run after real usage or as automatic production recovery.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL search_path TO public;
DO $unused$ BEGIN IF EXISTS(SELECT FROM public.profile_claim_requests) OR EXISTS(SELECT FROM public.team_hq_staff) OR EXISTS(SELECT FROM public.team_hq_invitations) OR EXISTS(SELECT FROM public.team_hq_audit) OR EXISTS(SELECT FROM public.team_manager_alert_preferences) OR EXISTS(SELECT FROM public.team_manager_review_delivery) OR EXISTS(SELECT FROM public.team_fan_group_moderators WHERE moderator_type='club_admin') THEN RAISE EXCEPTION 'Real state exists; refuse destructive rollback'; END IF; END $unused$;
DROP FUNCTION public.team_hq_staff_execute(jsonb);
DROP FUNCTION public.team_hq_revoke_manager(uuid,uuid,uuid);
DROP FUNCTION public.team_hq_accept_invitation(uuid,uuid);
DROP FUNCTION public.team_hq_create_invitation(uuid,uuid,text);
DROP FUNCTION public.team_hq_claim_owner(uuid,uuid);
DROP TABLE public.team_hq_audit;
DROP TABLE public.team_hq_invitations;
DROP TABLE public.team_hq_staff;
DROP TRIGGER tm2_review_manager_alert ON public.reviews;
DROP FUNCTION public.notify_approved_team_managers_of_review();
DROP TABLE public.team_manager_review_delivery;
DROP TABLE public.team_manager_alert_preferences;
ALTER POLICY "Approved team claimants upload their logo" ON storage.objects WITH CHECK (((bucket_id = 'team-logos'::text) AND ((storage.foldername(name))[1] = ANY (ARRAY['teams'::text, 'womens_teams'::text])) AND (EXISTS ( SELECT 1
   FROM public.profile_claim_requests c
  WHERE ((c.entity_type = 'team'::text) AND ((c.entity_id)::text = (storage.foldername(objects.name))[2]) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = 'approved'::text))))));
ALTER POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts USING (((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.profile_claim_requests c
  WHERE ((c.entity_type = 'team'::text) AND (c.entity_id = team_fanfeed_posts.team_id) AND (c.requester_id = ( SELECT auth.uid() AS uid)) AND (c.status = 'approved'::text))))));
CREATE OR REPLACE FUNCTION public.is_team_profile_claimed(p_team_id uuid, p_team_table text DEFAULT 'teams'::text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_team_table = 'teams' then exists (
      select 1 from public.profile_claim_requests c
      where c.entity_type = 'team' and c.entity_id = p_team_id and c.status = 'approved'
    ) and exists (select 1 from public.teams t where t.id = p_team_id)
    when p_team_table = 'womens_teams' then exists (
      select 1 from public.profile_claim_requests c
      where c.entity_type = 'team' and c.entity_id = p_team_id and c.status = 'approved'
    ) and exists (select 1 from public.womens_teams t where t.id = p_team_id)
    else false
  end;
$function$
;
CREATE OR REPLACE FUNCTION public.set_claimed_team_logo(p_team_id uuid, p_logo_url text, p_logo_bg text DEFAULT 'transparent'::text, p_team_table text DEFAULT 'teams'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then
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
CREATE OR REPLACE FUNCTION public.transfer_team_fan_group_moderator()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.entity_type='team' and new.status='approved' then
    if tg_op='INSERT' then
      insert into public.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from public.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    elsif old.status is distinct from new.status then
      insert into public.team_fan_group_moderators(team_id,user_id,moderator_type)
      values(new.entity_id,new.requester_id,'club_admin')
      on conflict(team_id,user_id) do update set moderator_type='club_admin';
      delete from public.team_fan_group_moderators where team_id=new.entity_id and moderator_type='platform';
    end if;
  end if;
  return new;
end; $function$
;
DROP TRIGGER profile_claim_team_fan_group_moderator ON public.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION transfer_team_fan_group_moderator();
DROP TRIGGER enforce_team_claim_directory ON public.profile_claim_requests;
DROP FUNCTION public.enforce_team_claim_directory();
DROP INDEX public.profile_claim_one_pending_per_entity_idx;
DROP INDEX public.profile_claim_one_approved_per_entity_idx;
ALTER TABLE public.profile_claim_requests DROP CONSTRAINT team_claim_explicit_directory;
ALTER TABLE public.profile_claim_requests DROP COLUMN team_directory;
CREATE UNIQUE INDEX profile_claim_one_approved_per_entity_idx ON public.profile_claim_requests USING btree (entity_type, entity_id) WHERE (status = 'approved'::text);
CREATE UNIQUE INDEX profile_claim_one_pending_per_entity_idx ON public.profile_claim_requests USING btree (entity_type, entity_id) WHERE (status = 'pending'::text);
ROLLBACK;

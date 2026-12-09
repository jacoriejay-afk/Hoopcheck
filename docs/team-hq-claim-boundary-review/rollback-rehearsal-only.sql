-- Rehearsal only: restores known defective legacy trigger, never an automatic live rollback.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'; SET LOCAL search_path TO public;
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
ROLLBACK;
-- Review only: narrow legacy men's claim trigger correction, not full Team HQ activation.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'; SET LOCAL search_path TO public;
DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.oid='public.transfer_team_fan_group_moderator()'::regprocedure) IS DISTINCT FROM 'c2b5bd4f666c7b4464ab2a9c0875b0eb' OR (SELECT proacl::text FROM pg_proc WHERE oid='public.transfer_team_fan_group_moderator()'::regprocedure) IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}' OR (SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid='public.profile_claim_requests'::regclass AND tgname='profile_claim_team_fan_group_moderator') IS DISTINCT FROM 'CREATE TRIGGER profile_claim_team_fan_group_moderator AFTER INSERT OR UPDATE OF status ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION transfer_team_fan_group_moderator()' OR EXISTS(SELECT FROM public.profile_claim_requests WHERE entity_type='team') OR EXISTS(SELECT FROM public.team_fan_group_moderators WHERE moderator_type='club_admin') THEN RAISE EXCEPTION 'Team HQ baseline changed'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.transfer_team_fan_group_moderator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
BEGIN
  -- The deployed claim UI submits men's team IDs only. Do not infer a
  -- women's claim or permit ambiguous directory identifiers.
  IF TG_OP <> 'DELETE' AND NEW.entity_type='team' AND NEW.status='approved' THEN
    IF NOT EXISTS (SELECT 1 FROM public.teams t WHERE t.id=NEW.entity_id)
       OR EXISTS (SELECT 1 FROM public.womens_teams t WHERE t.id=NEW.entity_id) THEN
      RAISE EXCEPTION 'Team claim requires an unambiguous supported directory' USING ERRCODE='22023';
    END IF;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.entity_type='team' AND OLD.status='approved' THEN
    DELETE FROM public.team_fan_group_moderators m
      WHERE m.team_id=OLD.entity_id AND m.user_id=OLD.requester_id
        AND m.moderator_type='club_admin'
        AND NOT EXISTS (
          SELECT 1 FROM public.profile_claim_requests c
            WHERE c.entity_type='team' AND c.status='approved'
              AND c.entity_id=OLD.entity_id AND c.requester_id=OLD.requester_id
        );
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.entity_type='team' AND NEW.status='approved' THEN
    INSERT INTO public.team_fan_group_moderators(team_id,user_id,moderator_type)
    VALUES(NEW.entity_id,NEW.requester_id,'club_admin')
    ON CONFLICT(team_id,user_id) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$function$;
DROP TRIGGER profile_claim_team_fan_group_moderator ON public.profile_claim_requests;
CREATE TRIGGER profile_claim_team_fan_group_moderator
AFTER INSERT OR DELETE OR UPDATE OF status,entity_type,entity_id,requester_id ON public.profile_claim_requests
FOR EACH ROW EXECUTE FUNCTION public.transfer_team_fan_group_moderator();
DO $verify$ BEGIN IF (SELECT proacl::text FROM pg_proc WHERE oid='public.transfer_team_fan_group_moderator()'::regprocedure) IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}' OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.profile_claim_requests'::regclass AND tgname='profile_claim_team_fan_group_moderator' AND tgenabled='O') THEN RAISE EXCEPTION 'Trigger permission or attachment drift'; END IF; END $verify$;
ROLLBACK;
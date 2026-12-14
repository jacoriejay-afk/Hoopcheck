-- Review-only replacement for legacy moderator correction; must precede any staff activation. Women's approval held.
BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL search_path TO public;
DO $guard$ BEGIN
IF current_user<>'postgres' OR EXISTS(SELECT FROM public.profile_claim_requests) OR EXISTS(SELECT FROM public.team_fan_group_moderators WHERE moderator_type='club_admin') OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profile_claim_requests'::regclass AND attname='team_directory' AND NOT attisdropped) OR to_regprocedure('public.enforce_team_claim_directory()') IS NOT NULL OR to_regprocedure('public.notify_approved_team_managers_of_review()') IS NOT NULL OR to_regclass('public.team_manager_alert_preferences') IS NOT NULL OR to_regclass('public.team_manager_review_delivery') IS NOT NULL OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.reviews'::regclass AND tgname='tm2_review_manager_alert') THEN RAISE EXCEPTION 'Directory/alert baseline changed'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='is_team_profile_claimed') IS DISTINCT FROM 'f4893a86edfb8d29ca6d00a76cd85b2c' THEN RAISE EXCEPTION 'Function baseline changed'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='set_claimed_team_logo') IS DISTINCT FROM 'c65cc1f93224f9f9749f44ea4eb23240' THEN RAISE EXCEPTION 'Function baseline changed'; END IF;
IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='transfer_team_fan_group_moderator') IS DISTINCT FROM 'c2b5bd4f666c7b4464ab2a9c0875b0eb' THEN RAISE EXCEPTION 'Function baseline changed'; END IF;
END $guard$;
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
ROLLBACK;
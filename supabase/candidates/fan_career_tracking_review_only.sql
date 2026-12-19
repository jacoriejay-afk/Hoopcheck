-- REVIEW ONLY. Never replay historical #207 or enable without isolated actual-schema acceptance.
-- Separate fan career tracking; no access to player directory, profiles, or HoopFeed is granted.
BEGIN;
DO $guard$ BEGIN
 IF to_regnamespace('hoopcheck_fan_career_private') IS NOT NULL
 OR to_regprocedure('public.fan_career_execute(text,text,uuid)') IS NOT NULL
 OR to_regclass('public.fan_player_career_follows') IS NOT NULL
 OR to_regclass('public.player_career_stops') IS NULL
 OR to_regclass('public.player_team_affiliations') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR (SELECT md5(pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='notifications_notification_type_check') IS DISTINCT FROM '199f0d01fbc2e205e0f245d200f44df6'
 OR (SELECT md5(pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='notifications_target_type_check') IS DISTINCT FROM 'b85ffb27ea56f82c8d3f5427ea49ebba'
 THEN RAISE EXCEPTION 'Fan career baseline drift'; END IF;
END $guard$;
CREATE SCHEMA hoopcheck_fan_career_private;
REVOKE ALL ON SCHEMA hoopcheck_fan_career_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_fan_career_private TO authenticated;
CREATE TABLE hoopcheck_fan_career_private.config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_fan_career_private.config DEFAULT VALUES;
CREATE TABLE hoopcheck_fan_career_private.follows(
 fan_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 player_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 last_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(fan_id,player_id),CHECK(fan_id<>player_id)
);
CREATE INDEX fan_career_player_idx ON hoopcheck_fan_career_private.follows(player_id,fan_id);
ALTER TABLE hoopcheck_fan_career_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_fan_career_private.config FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_fan_career_private.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_fan_career_private.follows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_fan_career_private FROM PUBLIC,anon,authenticated,service_role;
-- Preserve every currently accepted notification type and add one generic private pair.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','player_team_change'));
ALTER TABLE public.notifications DROP CONSTRAINT notifications_target_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_type_check CHECK(target_type IN ('team','coach','league','game','conversation','group_invite','group_discussion','private_group_event','fan_career'));
ALTER TABLE public.notifications ADD CONSTRAINT fan_career_notice_pair CHECK((target_type='fan_career')=(notification_type='player_team_change'));
ALTER TABLE public.notifications ADD CONSTRAINT fan_career_notice_generic CHECK(target_type<>'fan_career' OR (target_id=id AND title='New career update' AND body='Open your career following list to view currently public information.'));
CREATE FUNCTION hoopcheck_fan_career_private.eligible_player(p_player uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.profiles p WHERE p.id=p_player AND p.account_type='player' AND p.profile_visibility='public' AND p.player_verified IS TRUE AND p.is_adult IS TRUE AND p.moderation_status='normal')
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_player)
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p_player AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT FROM public.player_career_stops s JOIN public.player_team_affiliations a ON a.user_id=s.player_id AND a.team_id=s.team_id WHERE s.player_id=p_player AND s.is_public IS TRUE AND a.verified IS TRUE)
$f$;
CREATE FUNCTION hoopcheck_fan_career_private.public_team(p_player uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT CASE WHEN count(*)=1 THEN (array_agg(t.team_id))[1] ELSE NULL END FROM (
 SELECT DISTINCT a.team_id FROM public.player_team_affiliations a JOIN public.teams t ON t.id=a.team_id
 WHERE a.user_id=p_player AND a.verified IS TRUE AND a.relationship='current'
 AND (a.start_date IS NULL OR a.start_date<=CURRENT_DATE) AND (a.end_date IS NULL OR a.end_date>=CURRENT_DATE)
 AND EXISTS(SELECT FROM public.player_career_stops s WHERE s.player_id=p_player AND s.team_id=a.team_id AND s.is_public IS TRUE)
 ) t
$f$;
CREATE FUNCTION hoopcheck_fan_career_private.allowed_pair(p_fan uuid,p_player uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_fan_career_private.eligible_player(p_player)
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=p_fan AND b.blocked_id=p_player) OR (b.blocker_id=p_player AND b.blocked_id=p_fan))
$f$;
CREATE FUNCTION hoopcheck_fan_career_private.execute(p_action text,p_username text,p_player uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); target uuid; result jsonb; current_team uuid;
BEGIN
 IF actor IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=actor AND p.account_type='fan' AND p.is_adult IS TRUE AND p.moderation_status='normal')
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=actor)
 OR EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=actor AND d.status IN ('pending','processing','failed','completed'))
 OR NOT EXISTS(SELECT FROM hoopcheck_fan_career_private.config WHERE singleton AND enabled)
 THEN RAISE EXCEPTION 'Career following unavailable' USING ERRCODE='42501'; END IF;
 IF p_action NOT IN ('list','follow','unfollow') OR p_action IS NULL
 OR (p_action='follow') IS DISTINCT FROM (p_username IS NOT NULL)
 OR (p_action='unfollow') IS DISTINCT FROM (p_player IS NOT NULL)
 THEN RAISE EXCEPTION 'Invalid career operation' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,20701));
 IF p_action='follow' THEN
  IF lower(btrim(p_username)) !~ '^[a-z0-9_.-]{1,50}$' THEN RAISE EXCEPTION 'Invalid username' USING ERRCODE='22023'; END IF;
  SELECT CASE WHEN count(*)=1 THEN (array_agg(p.id))[1] END INTO target FROM public.profiles p WHERE lower(p.username)=lower(btrim(p_username)) AND hoopcheck_fan_career_private.allowed_pair(actor,p.id);
  IF target IS NULL THEN RAISE EXCEPTION 'Player unavailable' USING ERRCODE='42501'; END IF;
  IF (SELECT count(*) FROM hoopcheck_fan_career_private.follows WHERE fan_id=actor)>=100 AND NOT EXISTS(SELECT FROM hoopcheck_fan_career_private.follows WHERE fan_id=actor AND player_id=target) THEN RAISE EXCEPTION 'Career following limit reached' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target::text,20702));
  IF NOT hoopcheck_fan_career_private.allowed_pair(actor,target) THEN RAISE EXCEPTION 'Player unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO hoopcheck_fan_career_private.follows(fan_id,player_id,last_team_id) VALUES(actor,target,hoopcheck_fan_career_private.public_team(target)) ON CONFLICT DO NOTHING;
 ELSIF p_action='unfollow' THEN
  DELETE FROM hoopcheck_fan_career_private.follows WHERE fan_id=actor AND player_id=p_player;
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
 SELECT f.player_id, CASE WHEN v.allowed THEN p.display_name ELSE NULL END AS display_name,
 CASE WHEN v.allowed THEN t.name ELSE NULL END AS team_name, v.allowed AS available
 FROM hoopcheck_fan_career_private.follows f JOIN public.profiles p ON p.id=f.player_id
 CROSS JOIN LATERAL (SELECT hoopcheck_fan_career_private.allowed_pair(actor,p.id) AS allowed) v
 LEFT JOIN public.teams t ON v.allowed AND t.id=hoopcheck_fan_career_private.public_team(p.id)
 WHERE f.fan_id=actor ORDER BY f.created_at DESC,f.player_id LIMIT 100) q;
 RETURN result;
END $f$;
CREATE FUNCTION public.fan_career_execute(p_action text,p_username text DEFAULT NULL,p_player uuid DEFAULT NULL) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_fan_career_private.execute(p_action,p_username,p_player) $f$;
CREATE FUNCTION hoopcheck_fan_career_private.refresh_player(p_player uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE current_team uuid; f record; notice_id uuid; can_notify boolean;
BEGIN
 IF p_player IS NULL OR NOT EXISTS(SELECT FROM hoopcheck_fan_career_private.config WHERE singleton AND enabled) THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_player::text,20702));
 current_team:=hoopcheck_fan_career_private.public_team(p_player);
 FOR f IN SELECT * FROM hoopcheck_fan_career_private.follows WHERE player_id=p_player FOR UPDATE LOOP
  IF NOT hoopcheck_fan_career_private.allowed_pair(f.fan_id,p_player) THEN
   UPDATE hoopcheck_fan_career_private.follows SET last_team_id=NULL WHERE fan_id=f.fan_id AND player_id=p_player; CONTINUE;
  END IF;
  IF current_team IS NOT DISTINCT FROM f.last_team_id THEN CONTINUE; END IF;
  -- Do not infer a departure from private/withdrawn or ambiguous data.
  can_notify:=current_team IS NOT NULL OR EXISTS(SELECT FROM public.player_team_affiliations a JOIN public.player_career_stops s ON s.player_id=a.user_id AND s.team_id=a.team_id AND s.is_public IS TRUE WHERE a.user_id=p_player AND a.team_id=f.last_team_id AND a.verified IS TRUE AND a.relationship='former');
  UPDATE hoopcheck_fan_career_private.follows SET last_team_id=current_team WHERE fan_id=f.fan_id AND player_id=p_player;
  IF can_notify AND EXISTS(SELECT FROM public.profiles p JOIN public.user_preferences u ON u.user_id=p.id WHERE p.id=f.fan_id AND p.account_type='fan' AND p.is_adult IS TRUE AND p.moderation_status='normal' AND u.notifications_enabled IS TRUE)
  AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts x WHERE x.owner_id=f.fan_id)
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=f.fan_id AND x.status IN ('pending','processing','failed','completed')) THEN
   notice_id:=gen_random_uuid();
   INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body) VALUES(notice_id,f.fan_id,'fan_career',notice_id,'player_team_change','New career update','Open your career following list to view currently public information.');
  END IF;
 END LOOP;
END $f$;
CREATE FUNCTION hoopcheck_fan_career_private.affiliation_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN PERFORM hoopcheck_fan_career_private.refresh_player(OLD.user_id); END IF;
 IF TG_OP<>'DELETE' AND (TG_OP='INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN PERFORM hoopcheck_fan_career_private.refresh_player(NEW.user_id); END IF;
 RETURN NULL;
END $f$;
CREATE FUNCTION hoopcheck_fan_career_private.stop_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN PERFORM hoopcheck_fan_career_private.refresh_player(OLD.player_id); END IF;
 IF TG_OP<>'DELETE' AND (TG_OP='INSERT' OR NEW.player_id IS DISTINCT FROM OLD.player_id) THEN PERFORM hoopcheck_fan_career_private.refresh_player(NEW.player_id); END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_fan_career_private FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_fan_career_private.execute(text,text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.fan_career_execute(text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fan_career_execute(text,text,uuid) TO authenticated;
CREATE TRIGGER fan_career_affiliation_change AFTER INSERT OR UPDATE OR DELETE ON public.player_team_affiliations FOR EACH ROW EXECUTE FUNCTION hoopcheck_fan_career_private.affiliation_change();
CREATE TRIGGER fan_career_stop_change AFTER INSERT OR UPDATE OR DELETE ON public.player_career_stops FOR EACH ROW EXECUTE FUNCTION hoopcheck_fan_career_private.stop_change();
-- Intentionally rollback: exact-schema replay, notification routing, lifecycle and concurrency proof required.
ROLLBACK;

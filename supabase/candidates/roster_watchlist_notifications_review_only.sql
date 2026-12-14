-- REVIEW ONLY. Stage after team_roster_spots_forward_review_only.sql in a
-- disposable current-schema restore. Never run against hosted environments.
-- This extends the notification vocabulary, not client grants. The producer
-- is installed DISABLED: explicit acceptance and activation are separate.
DO $guard$ BEGIN
 IF to_regclass('public.team_roster_spots') IS NULL
 OR to_regclass('public.user_watchlists') IS NULL
 OR to_regclass('public.user_preferences') IS NULL
 OR to_regclass('public.user_blocks') IS NULL
 OR to_regclass('public.account_deletion_requests') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regnamespace('hoopcheck_roster_alert_private') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_constraint c
  WHERE c.conrelid=to_regclass('public.notifications') AND c.conname='notifications_notification_type_check'
  AND c.convalidated AND pg_get_constraintdef(c.oid)=$definition$CHECK (((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text])) OR (notification_type = 'chat_message'::text) OR (notification_type = 'trust_score'::text) OR (notification_type = ANY (ARRAY['group_invitation'::text, 'group_channel_message'::text]))))$definition$)
 OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.team_roster_spots')
  AND NOT tgisinternal AND tgname IN ('team_roster_spot_notifications','roster_spot_watchlist_notice'))
 THEN RAISE EXCEPTION 'Roster alert baseline drift; reconcile before staging'; END IF;
END $guard$;

-- Preserve the exact accepted notification types and all other constraints.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check
 CHECK (notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report',
  'chat_message','trust_score','group_invitation','group_channel_message','roster_spot'));
ALTER TABLE public.notifications ADD CONSTRAINT roster_spot_notification_target_check
 CHECK (notification_type<>'roster_spot' OR target_type='team');

CREATE SCHEMA hoopcheck_roster_alert_private;
REVOKE ALL ON SCHEMA hoopcheck_roster_alert_private FROM PUBLIC,anon,authenticated,service_role;

-- A trigger, not a caller-invokable RPC. Definer access is restricted to this
-- transactional fan-out: normal callers cannot read recipient preferences,
-- blocks, deletion state or other accounts' notifications. All identifiers
-- originate in the authorized inserted row, never request arguments.
CREATE FUNCTION hoopcheck_roster_alert_private.notify_opening()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE notices integer;
BEGIN
 IF TG_OP<>'INSERT' OR TG_TABLE_SCHEMA<>'public' OR TG_TABLE_NAME<>'team_roster_spots'
 OR NEW.status<>'open' OR (NEW.expires_at IS NOT NULL AND NEW.expires_at<=now())
 OR auth.uid() IS DISTINCT FROM NEW.created_by OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM TRUE
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM TRUE
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.created_by AND p.is_adult IS TRUE
  AND p.moderation_status='normal' AND p.account_type IN ('coach','manager','club_admin'))
 OR NOT EXISTS(SELECT 1 FROM public.profile_claim_requests c WHERE c.requester_id=NEW.created_by
  AND c.entity_type='team' AND c.entity_id=NEW.team_id AND c.status='approved')
 OR NOT EXISTS(SELECT 1 FROM public.teams t WHERE t.id=NEW.team_id AND t.active IS TRUE)
 THEN RAISE EXCEPTION 'Roster notification source not authorized' USING ERRCODE='42501'; END IF;

 INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body)
 SELECT DISTINCT w.user_id,'team',NEW.team_id,'roster_spot','New club-listed opening',
 'A team you follow posted an opportunity. Check the roster board for details; listings are not independently verified job offers.'
 FROM public.user_watchlists w
 JOIN public.user_preferences pref ON pref.user_id=w.user_id
 JOIN public.profiles recipient ON recipient.id=w.user_id
 WHERE w.target_type='team' AND w.target_id=NEW.team_id AND w.user_id<>NEW.created_by
 AND w.follow IS TRUE AND w.alert_roster_spots IS TRUE AND w.muted IS FALSE
 AND pref.notifications_enabled IS TRUE AND recipient.is_adult IS TRUE
 AND recipient.moderation_status='normal'
 AND recipient.account_type IN ('player','coach','agent','scout','manager','club_admin')
 AND NOT EXISTS(SELECT 1 FROM public.user_blocks b WHERE
  (b.blocker_id=w.user_id AND b.blocked_id=NEW.created_by) OR
  (b.blocker_id=NEW.created_by AND b.blocked_id=w.user_id))
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=w.user_id
  AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=w.user_id)
 LIMIT 5001;
 GET DIAGNOSTICS notices=ROW_COUNT;
 -- Roll back the insertion and all its notices rather than silently truncate.
 IF notices>5000 THEN RAISE EXCEPTION 'Roster alert recipient bound exceeded' USING ERRCODE='54000'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_roster_alert_private.notify_opening() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER roster_spot_watchlist_notice AFTER INSERT ON public.team_roster_spots
 FOR EACH ROW WHEN (NEW.status='open') EXECUTE FUNCTION hoopcheck_roster_alert_private.notify_opening();
ALTER TABLE public.team_roster_spots DISABLE TRIGGER roster_spot_watchlist_notice;
-- No backfill, no notice for close/update, no raw author/listing text or contact
-- data copied into notification payloads. No push sending or payment warning.
-- Before explicit enablement: actual-schema signed-role acceptance, independent
-- review of definer ACL/owner and deletion lifecycle, publish abuse controls,
-- verified target navigation, and approval of the chosen 5,000-recipient bound.

-- REVIEW ONLY: stage AFTER roster_watchlist_notifications_review_only.sql.
-- Operator-run aggregate notices, disabled by default; no hosted apply/cron.
-- Thresholds are conservative proposals requiring independent privacy review.
DO $guard$ BEGIN
 IF to_regnamespace('hoopcheck_pay_alert_private') IS NOT NULL
 OR to_regclass('public.team_pay_checkins') IS NULL
 OR to_regclass('public.player_team_affiliations') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.notifications')
  AND conname='notifications_notification_type_check' AND convalidated
  AND pg_get_constraintdef(oid)=$definition$CHECK ((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text, 'chat_message'::text, 'trust_score'::text, 'group_invitation'::text, 'group_channel_message'::text, 'roster_spot'::text])))$definition$)
 THEN RAISE EXCEPTION 'Pay alert prerequisite drift';END IF;
END $guard$;
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK(notification_type IN
 ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','roster_spot','pay_warning'));
ALTER TABLE public.notifications ADD CONSTRAINT pay_warning_target_check CHECK(notification_type<>'pay_warning' OR target_type='team');
CREATE SCHEMA hoopcheck_pay_alert_private;
REVOKE ALL ON SCHEMA hoopcheck_pay_alert_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_pay_alert_private.config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_pay_alert_private.config DEFAULT VALUES;
CREATE TABLE hoopcheck_pay_alert_private.emitted(
 team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 pay_month date NOT NULL CHECK(extract(day from pay_month)=1),
 emitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(team_id,pay_month)
);
ALTER TABLE hoopcheck_pay_alert_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_pay_alert_private.config FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_pay_alert_private.emitted ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_pay_alert_private.emitted FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_pay_alert_private FROM PUBLIC,anon,authenticated,service_role;
-- No public wrapper or grants. Approved direct operator only. Real evidence
-- comes from the existing private check-in source and verified affiliations.
CREATE FUNCTION hoopcheck_pay_alert_private.emit(p_team uuid,p_month date)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE total integer; adverse integer; notices integer; sources uuid[];
DECLARE month_now date:=date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_team IS NULL OR p_month IS NULL OR NOT isfinite(p_month) OR extract(day from p_month)<>1
 OR p_month<> (month_now-interval '1 month')::date THEN RETURN 0;END IF;
 PERFORM 1 FROM hoopcheck_pay_alert_private.config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.teams WHERE id=p_team AND active IS TRUE) THEN RETURN 0;END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_team::text||':'||p_month::text,17002));
 IF EXISTS(SELECT 1 FROM hoopcheck_pay_alert_private.emitted WHERE team_id=p_team AND pay_month=p_month) THEN RETURN 0;END IF;
 SELECT count(DISTINCT c.player_id),count(DISTINCT c.player_id) FILTER(WHERE c.pay_status IN ('late','missing')),array_agg(DISTINCT c.player_id)
 INTO total,adverse,sources
 FROM public.team_pay_checkins c JOIN public.profiles p ON p.id=c.player_id
 WHERE c.team_id=p_team AND c.pay_month=p_month AND p.account_type='player' AND p.player_verified IS TRUE
 AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND EXISTS(SELECT 1 FROM public.player_team_affiliations a WHERE a.user_id=c.player_id AND a.team_id=p_team AND a.verified IS TRUE AND a.relationship IN ('current','former'))
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=c.player_id AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=c.player_id);
 IF total<5 OR adverse<3 THEN RETURN 0;END IF;
 INSERT INTO hoopcheck_pay_alert_private.emitted(team_id,pay_month) VALUES(p_team,p_month);
 INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body)
 SELECT DISTINCT w.user_id,'team',p_team,'pay_warning','New payment-history signal',
 'Multiple player-reported late or missing payments are recorded for a team you follow. Reports are not independent verification of nonpayment. Review the aggregate pay history.'
 FROM public.user_watchlists w JOIN public.user_preferences pref ON pref.user_id=w.user_id JOIN public.profiles p ON p.id=w.user_id
 WHERE w.target_type='team' AND w.target_id=p_team AND w.follow IS TRUE AND w.alert_pay_warning IS TRUE AND w.muted IS FALSE
 AND pref.notifications_enabled IS TRUE AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND p.account_type IN ('player','coach','agent','scout','manager','club_admin','admin')
 AND NOT w.user_id=ANY(sources)
 AND NOT EXISTS(SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id=w.user_id AND b.blocked_id=ANY(sources)) OR (b.blocked_id=w.user_id AND b.blocker_id=ANY(sources)))
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=w.user_id AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=w.user_id)
 LIMIT 5001;
 GET DIAGNOSTICS notices=ROW_COUNT;
 IF notices>5000 THEN RAISE EXCEPTION 'Pay alert recipient bound exceeded' USING ERRCODE='54000';END IF;
 RETURN notices;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_pay_alert_private.emit(uuid,date) FROM PUBLIC,anon,authenticated,service_role;
-- No contributor identity, counts, raw statuses or dates in the notice.
-- The closed-month snapshot is an opt-in signal, not a trust-score finding.
-- Actual schema, source integrity, block/deletion races, privacy thresholds,
-- retention, notice readback and operator role acceptance remain required.

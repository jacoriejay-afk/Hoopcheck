\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_pay_alert_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Only disposable pay alert test allowed';END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;
END $$;
CREATE TABLE public.teams(id uuid PRIMARY KEY,active boolean);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,player_verified boolean,is_adult boolean,moderation_status text);
CREATE TABLE public.player_team_affiliations(user_id uuid,team_id uuid,verified boolean,relationship text);
CREATE TABLE public.team_pay_checkins(team_id uuid,player_id uuid,pay_month date,pay_status text,UNIQUE(team_id,player_id,pay_month));
CREATE TABLE public.user_watchlists(user_id uuid,target_type text,target_id uuid,follow boolean,alert_pay_warning boolean,muted boolean);
CREATE TABLE public.user_preferences(user_id uuid,notifications_enabled boolean);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE public.notifications(user_id uuid,target_type text,target_id uuid,notification_type text,title text,body text,
 CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','roster_spot')));
\ir ../candidates/pay_watchlist_notifications_review_only.sql
DO $test$
DECLARE team uuid:=gen_random_uuid(); month date:=(date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC')-interval '1 month')::date;
DECLARE ids uuid[]:=ARRAY(SELECT gen_random_uuid() FROM generate_series(1,12)); n integer;
BEGIN
 INSERT INTO public.teams VALUES(team,true);
 FOR n IN 1..12 LOOP
  INSERT INTO public.profiles VALUES(ids[n],CASE WHEN n=12 THEN 'fan' ELSE 'player' END,true,true,'normal');
  INSERT INTO public.user_watchlists VALUES(ids[n],'team',team,true,true,n=7);
  INSERT INTO public.user_preferences VALUES(ids[n],n<>8);
 END LOOP;
 FOR n IN 1..5 LOOP
  INSERT INTO public.player_team_affiliations VALUES(ids[n],team,true,'current');
  IF n<5 THEN INSERT INTO public.team_pay_checkins VALUES(team,ids[n],month,CASE WHEN n<=3 THEN 'late' ELSE 'on_time' END);END IF;
 END LOOP;
 IF hoopcheck_pay_alert_private.emit(team,month)<>0 THEN RAISE EXCEPTION 'Default hold failed';END IF;
 UPDATE hoopcheck_pay_alert_private.config SET enabled=true;
 IF hoopcheck_pay_alert_private.emit(team,month)<>0 OR EXISTS(SELECT FROM public.notifications) THEN RAISE EXCEPTION 'Small sample emitted';END IF;
 INSERT INTO public.team_pay_checkins VALUES(team,ids[5],month,'on_time');
 INSERT INTO public.user_blocks VALUES(ids[9],ids[1]),(ids[2],ids[10]);
 INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(ids[11]);
 IF hoopcheck_pay_alert_private.emit(team,(month+interval '1 month')::date)<>0 THEN RAISE EXCEPTION 'Open month accepted';END IF;
 IF hoopcheck_pay_alert_private.emit(team,month)<>1 THEN RAISE EXCEPTION 'Unexpected recipient count';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=ids[6] AND target_id=team AND notification_type='pay_warning')
 OR (SELECT count(*) FROM public.notifications)<>1 OR hoopcheck_pay_alert_private.emit(team,month)<>0
 THEN RAISE EXCEPTION 'Delivery or replay mismatch';END IF;
 IF has_schema_privilege('authenticated','hoopcheck_pay_alert_private','USAGE') OR has_function_privilege('service_role','hoopcheck_pay_alert_private.emit(uuid,date)','EXECUTE') THEN RAISE EXCEPTION 'Private producer exposed';END IF;
END $test$;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_pay_alert_private') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed';END IF;END $$;

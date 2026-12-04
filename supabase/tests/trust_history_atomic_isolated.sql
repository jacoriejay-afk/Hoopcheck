\set ON_ERROR_STOP on
DO $$BEGIN
 IF current_database()<>'hoopcheck_trust_atomic_test'
 OR to_regclass('public.notifications') IS NOT NULL
 THEN RAISE EXCEPTION 'Only the disposable atomic trust fixture is permitted'; END IF;
END$$;
BEGIN;
DO $$BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END$$;
CREATE TABLE public.user_watchlists(user_id uuid NOT NULL,target_type text NOT NULL,target_id uuid NOT NULL,follow boolean NOT NULL,notify boolean NOT NULL DEFAULT false,alert_reviews boolean NOT NULL DEFAULT false,alert_ratings boolean NOT NULL DEFAULT false,alert_updates boolean NOT NULL DEFAULT false,UNIQUE(user_id,target_type,target_id));
ALTER TABLE public.user_watchlists ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.user_preferences(user_id uuid PRIMARY KEY,notifications_enabled boolean NOT NULL);
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.notifications(user_id uuid NOT NULL,target_type text NOT NULL,target_id uuid NOT NULL,notification_type text NOT NULL,title text NOT NULL,body text NOT NULL,CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','chat_message')));
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
\ir ../candidates/trust_score_watchlist_reconciliation_review_only.sql
\ir ../candidates/trust_score_monthly_review_only.sql
GRANT SELECT ON public.user_watchlists,public.user_preferences TO service_role;
GRANT INSERT ON public.notifications TO service_role;
CREATE POLICY fixture_watchers ON public.user_watchlists FOR SELECT TO service_role USING(true);
CREATE POLICY fixture_preferences ON public.user_preferences FOR SELECT TO service_role USING(true);
CREATE POLICY fixture_notifications ON public.notifications FOR INSERT TO service_role WITH CHECK(true);
\ir ../candidates/trust_history_atomic_review_only.sql
DO $$BEGIN
 IF has_function_privilege('anon','public.record_trust_history_atomic(text,text,uuid,integer,date)','EXECUTE')
 OR has_function_privilege('authenticated','public.record_trust_history_atomic(text,text,uuid,integer,date)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.record_trust_history_atomic(text,text,uuid,integer,date)','EXECUTE')
 THEN RAISE EXCEPTION 'Atomic function privilege boundary failed'; END IF;
END$$;
INSERT INTO public.user_watchlists(user_id,target_type,target_id,follow,alert_trust_score,muted)
SELECT ('11111111-1111-4111-8111-'||lpad(n::text,12,'0'))::uuid,'team','22222222-2222-4222-8222-222222222222',n<>4,n<>5,n=2 FROM generate_series(1,6) n;
INSERT INTO public.user_preferences SELECT ('11111111-1111-4111-8111-'||lpad(n::text,12,'0'))::uuid,n<>3 FROM generate_series(1,5) n;
INSERT INTO public.trust_score_snapshots(target_type,target_id,score,snapshot_day)
VALUES ('team','22222222-2222-4222-8222-222222222222',80,(statement_timestamp() AT TIME ZONE 'UTC')::date-1);
ALTER TABLE public.notifications ADD CONSTRAINT fixture_reject_notice CHECK(title<>'Trust Score changed');
SET LOCAL ROLE service_role;
DO $$DECLARE today date:=(statement_timestamp() AT TIME ZONE 'UTC')::date; BEGIN
 BEGIN
  PERFORM public.record_trust_history_atomic('v1','team','22222222-2222-4222-8222-222222222222',72,today);
  RAISE EXCEPTION 'Expected forced notice failure';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.trust_score_snapshots WHERE snapshot_day=today) THEN RAISE EXCEPTION 'Snapshot survived failed notification'; END IF;
END$$;
RESET ROLE;
ALTER TABLE public.notifications DROP CONSTRAINT fixture_reject_notice;
SET LOCAL ROLE service_role;
DO $$DECLARE today date:=(statement_timestamp() AT TIME ZONE 'UTC')::date; BEGIN
 IF NOT public.record_trust_history_atomic('v1','team','22222222-2222-4222-8222-222222222222',72,today)
 OR NOT public.record_trust_history_atomic('v1','team','22222222-2222-4222-8222-222222222222',90,today)
 OR NOT public.record_trust_history_atomic('v1','coach','33333333-3333-4333-8333-333333333333',55,today)
 OR NOT public.record_trust_history_atomic('v2-utc-month','womens-team','44444444-4444-4444-8444-444444444444',70,today)
 THEN RAISE EXCEPTION 'Atomic history failed'; END IF;
 BEGIN
  PERFORM public.record_trust_history_atomic('v1','team','22222222-2222-4222-8222-222222222222',72,today-1);
  RAISE EXCEPTION 'Wrong day accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END$$;
RESET ROLE;
DO $$BEGIN
 IF (SELECT count(*) FROM public.notifications)<>1
 OR NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id='11111111-1111-4111-8111-000000000001' AND notification_type='trust_score')
 OR (SELECT count(*) FROM public.trust_score_snapshots WHERE target_type='team' AND score=72)<>1
 OR EXISTS(SELECT 1 FROM public.trust_score_snapshots WHERE score=90)
 OR (SELECT count(*) FROM public.trust_score_monthly_snapshots WHERE target_type='womens-team')<>1
 THEN RAISE EXCEPTION 'Atomic retry, opt-in or snapshot isolation failed'; END IF;
END$$;
ROLLBACK;
DO $$BEGIN
 IF to_regprocedure('public.record_trust_history_atomic(text,text,uuid,integer,date)') IS NOT NULL
 OR to_regclass('public.notifications') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed'; END IF;
END$$;
\echo PASS: atomic history and notification rollback, opt-in, deduplication and service-only boundary

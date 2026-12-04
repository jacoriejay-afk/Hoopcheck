\set ON_ERROR_STOP on
-- Disposable fixture only, no actual-schema acceptance claim.
DO $$BEGIN
  IF current_database() <> 'hoopcheck_review_retention_fixture' THEN
    RAISE EXCEPTION 'Only the disposable review retention fixture is permitted';
  END IF;
END$$;
BEGIN;
-- Roles already exist from the existing retention fixture.
CREATE TABLE public.user_watchlists(
  user_id uuid NOT NULL, target_type text NOT NULL CHECK(target_type IN ('team','coach','league')),
  target_id uuid NOT NULL, follow boolean NOT NULL DEFAULT false, notify boolean NOT NULL DEFAULT true,
  alert_reviews boolean NOT NULL DEFAULT false, alert_ratings boolean NOT NULL DEFAULT false,
  alert_updates boolean NOT NULL DEFAULT false,
  UNIQUE(user_id,target_type,target_id)
);
ALTER TABLE public.user_watchlists ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.notifications(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, target_type text NOT NULL,
  target_id uuid NOT NULL, notification_type text NOT NULL,
  CONSTRAINT notifications_target_type_check CHECK(target_type IN ('team','coach','league','game','conversation','group_invite')),
  CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','group_invitation')),
  CONSTRAINT existing_chat_pair_check CHECK((target_type='conversation')=(notification_type='chat_message'))
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
INSERT INTO public.user_watchlists(user_id,target_type,target_id,follow,notify,alert_reviews) VALUES
 ('11111111-1111-4111-8111-111111111111','team','22222222-2222-4222-8222-222222222222',true,true,true);
INSERT INTO public.notifications(user_id,target_type,target_id,notification_type) VALUES
 ('11111111-1111-4111-8111-111111111111','team','22222222-2222-4222-8222-222222222222','group_request'),
 ('11111111-1111-4111-8111-111111111111','conversation','22222222-2222-4222-8222-222222222222','chat_message'),
 ('11111111-1111-4111-8111-111111111111','group_invite','22222222-2222-4222-8222-222222222222','group_invitation');
\ir ../candidates/trust_score_watchlist_reconciliation_review_only.sql
DO $$BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.user_watchlists WHERE follow AND notify AND alert_reviews AND NOT muted
  AND NOT alert_trust_score AND NOT alert_roster_spots AND NOT alert_pay_warning)
 OR (SELECT count(*) FROM public.notifications)<>3
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.trust_score_snapshots'::regclass AND relrowsecurity AND relforcerowsecurity)
 OR has_table_privilege('anon','public.trust_score_snapshots','SELECT')
 OR has_table_privilege('authenticated','public.trust_score_snapshots','SELECT')
 OR has_table_privilege('authenticated','public.trust_score_snapshots','INSERT')
 OR has_table_privilege('service_role','public.trust_score_snapshots','UPDATE')
 OR has_table_privilege('service_role','public.trust_score_snapshots','DELETE')
 THEN RAISE EXCEPTION 'Baseline preservation or snapshot ACL failed'; END IF;
 -- No silent introduction of a women's target, arbitrary notice type or chat mismatch.
 BEGIN
  INSERT INTO public.notifications(user_id,target_type,target_id,notification_type)
   VALUES ('11111111-1111-4111-8111-111111111111','league','22222222-2222-4222-8222-222222222222','trust_score');
  RAISE EXCEPTION 'Invalid trust notification accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.notifications(user_id,target_type,target_id,notification_type)
   VALUES ('11111111-1111-4111-8111-111111111111','team','22222222-2222-4222-8222-222222222222','unknown');
  RAISE EXCEPTION 'Unknown notice accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.notifications(user_id,target_type,target_id,notification_type)
   VALUES ('11111111-1111-4111-8111-111111111111','conversation','22222222-2222-4222-8222-222222222222','trust_score');
  RAISE EXCEPTION 'Chat pair bypass';
 EXCEPTION WHEN check_violation THEN NULL; END;
END$$;
INSERT INTO public.notifications(user_id,target_type,target_id,notification_type) VALUES
 ('11111111-1111-4111-8111-111111111111','team','22222222-2222-4222-8222-222222222222','trust_score'),
 ('11111111-1111-4111-8111-111111111111','coach','22222222-2222-4222-8222-222222222222','trust_score'),
 ('11111111-1111-4111-8111-111111111111','team','22222222-2222-4222-8222-222222222222','group_report');
SET LOCAL ROLE service_role;
INSERT INTO public.trust_score_snapshots(target_type,target_id,score,snapshot_day)
 VALUES ('team','22222222-2222-4222-8222-222222222222',72,'2026-11-30');
INSERT INTO public.trust_score_snapshots(target_type,target_id,score,snapshot_day)
 VALUES ('team','22222222-2222-4222-8222-222222222222',90,'2026-11-30')
 ON CONFLICT(target_type,target_id,snapshot_day) DO NOTHING;
DO $$BEGIN
 IF (SELECT count(*) FROM public.trust_score_snapshots WHERE score=72)<>1 THEN
  RAISE EXCEPTION 'Snapshot baseline was overwritten'; END IF;
END$$;
RESET ROLE;
ROLLBACK;
DO $$BEGIN
 IF to_regclass('public.trust_score_snapshots') IS NOT NULL OR to_regclass('public.user_watchlists') IS NOT NULL
 OR to_regclass('public.notifications') IS NOT NULL
 THEN RAISE EXCEPTION 'Reconciliation fixture rollback failed'; END IF;
END$$;
\echo PASS: forward Trust Score watchlist subset, existing notification values, opt-in defaults, service-only snapshots and rollback

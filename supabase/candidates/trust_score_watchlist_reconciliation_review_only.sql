-- REVIEW ONLY: forward reconciliation of the Trust Score/watchlist subset of
-- absent historical version 20261019140000. Do not replay that mixed migration.
-- Stage in an independently reviewed disposable PG17 transaction, never hosted.
-- Preserve original notification allowlists, RLS and all existing data.
DO $guard$ BEGIN
  IF to_regclass('public.trust_score_snapshots') IS NOT NULL
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE oid=to_regclass('public.user_watchlists') AND relrowsecurity)
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE oid=to_regclass('public.notifications') AND relrowsecurity)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass('public.user_watchlists')
      AND attname IN ('muted','alert_trust_score','alert_roster_spots','alert_pay_warning') AND attnum>0 AND NOT attisdropped)
  THEN RAISE EXCEPTION 'Trust notification baseline drift; review before staging'; END IF;
END $guard$;
-- Existing follows do not implicitly opt in to previously unavailable alerts.
ALTER TABLE public.user_watchlists
  ADD COLUMN muted boolean NOT NULL DEFAULT false,
  ADD COLUMN alert_trust_score boolean NOT NULL DEFAULT false,
  ADD COLUMN alert_roster_spots boolean NOT NULL DEFAULT false,
  ADD COLUMN alert_pay_warning boolean NOT NULL DEFAULT false;

-- Add only trust_score to the existing validated single-column check. In
-- particular do not erase group/chat/game notification types by replaying old DDL.
DO $constraint$ DECLARE old_expression text; BEGIN
  SELECT pg_catalog.pg_get_expr(c.conbin,c.conrelid) INTO STRICT old_expression
  FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_attribute a
    ON a.attrelid=c.conrelid AND a.attname='notification_type' AND a.attnum>0 AND NOT a.attisdropped
  WHERE c.conrelid='public.notifications'::regclass
    AND c.conname='notifications_notification_type_check' AND c.contype='c'
    AND c.convalidated AND c.conkey=ARRAY[a.attnum];
  EXECUTE 'ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check';
  EXECUTE format('ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK ((%s) OR notification_type = %L)', old_expression,'trust_score');
END $constraint$;
-- Current Follow and alert-routing UI supports team/coach, not women's targets.
-- No new subscription or delivery category is introduced by this stage.
ALTER TABLE public.notifications ADD CONSTRAINT trust_score_notification_target_check
  CHECK (notification_type <> 'trust_score' OR target_type IN ('team','coach'));

-- Restore the historical v1 aggregate snapshot shape, but use explicit
-- service-only privileges. The separately reviewed v2 history stays separate.
CREATE TABLE public.trust_score_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('team','coach')),
  target_id uuid NOT NULL,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  snapshot_day date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(target_type,target_id,snapshot_day)
);
ALTER TABLE public.trust_score_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trust_score_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trust_score_snapshots FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON TABLE public.trust_score_snapshots TO service_role;
CREATE POLICY trust_score_snapshot_service_read ON public.trust_score_snapshots
  FOR SELECT TO service_role USING (true);
CREATE POLICY trust_score_snapshot_service_insert ON public.trust_score_snapshots
  FOR INSERT TO service_role WITH CHECK (true);
-- No historic backfill, trigger, worker, provider or notification delivery.

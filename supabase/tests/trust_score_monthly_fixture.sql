\set ON_ERROR_STOP on
-- Separate disposable synthetic stage, not actual-schema acceptance.
DO $$BEGIN
  IF current_database() <> 'hoopcheck_review_retention_fixture' THEN
    RAISE EXCEPTION 'Only the disposable review retention fixture is permitted';
  END IF;
END$$;
BEGIN;
\ir ../candidates/trust_score_monthly_review_only.sql
DO $$BEGIN
  IF has_table_privilege('anon','public.trust_score_monthly_snapshots','SELECT')
    OR has_table_privilege('authenticated','public.trust_score_monthly_snapshots','SELECT')
    OR has_table_privilege('authenticated','public.trust_score_monthly_snapshots','INSERT')
    OR has_table_privilege('service_role','public.trust_score_monthly_snapshots','UPDATE')
    OR has_table_privilege('service_role','public.trust_score_monthly_snapshots','DELETE')
    OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.trust_score_monthly_snapshots'::regclass AND relrowsecurity AND relforcerowsecurity)
  THEN RAISE EXCEPTION 'Monthly history privilege boundary failed'; END IF;
END$$;
SET LOCAL ROLE service_role;
INSERT INTO public.trust_score_monthly_snapshots(target_type,target_id,snapshot_day,score)
VALUES ('team','11111111-1111-4111-8111-111111111111','2026-10-31',72),
       ('coach','11111111-1111-4111-8111-111111111111','2026-10-31',72),
       ('womens-team','11111111-1111-4111-8111-111111111111','2026-10-31',72);
INSERT INTO public.trust_score_monthly_snapshots(target_type,target_id,snapshot_day,score)
VALUES ('team','11111111-1111-4111-8111-111111111111','2026-10-31',90)
ON CONFLICT(target_type,target_id,snapshot_day) DO NOTHING;
DO $$BEGIN
  IF (SELECT count(*) FROM public.trust_score_monthly_snapshots WHERE model_version='v2-utc-month' AND score=72)<>3
  THEN RAISE EXCEPTION 'Monthly baseline or deduplication failed'; END IF;
  BEGIN
    INSERT INTO public.trust_score_monthly_snapshots VALUES ('team','22222222-2222-4222-8222-222222222222','2026-10-31',72,'v1');
    RAISE EXCEPTION 'Legacy model accepted';
  EXCEPTION WHEN check_violation OR insufficient_privilege THEN NULL; END;
END$$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$BEGIN
  BEGIN PERFORM count(*) FROM public.trust_score_monthly_snapshots;
    RAISE EXCEPTION 'Authenticated read allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END$$;
RESET ROLE;
ROLLBACK;
DO $$BEGIN
  IF to_regclass('public.trust_score_monthly_snapshots') IS NOT NULL THEN
    RAISE EXCEPTION 'Monthly history rollback failed';
  END IF;
END$$;
\echo PASS: isolated monthly snapshot scope, model boundary, RLS, deduplication and rollback

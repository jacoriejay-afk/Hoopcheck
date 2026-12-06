-- Restore the held Player Market authorization boundary after the failed adapter rollback.
-- No table data, function bodies, original migration versions or unrelated grants are changed.
DO $recovery$
BEGIN
  IF to_regnamespace('hoopcheck_player_market') IS NOT NULL THEN
    IF to_regprocedure('public.player_market_execute(jsonb)') IS NOT NULL
       AND has_function_privilege('authenticated','public.player_market_execute(jsonb)','EXECUTE') THEN
      RAISE EXCEPTION 'Market wrapper is no longer held; stop and review';
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'
        AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity
        OR EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid))
    ) THEN RAISE EXCEPTION 'Market authorization state changed; stop and review'; END IF;
    EXECUTE 'REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market FROM authenticated';
    EXECUTE 'REVOKE USAGE ON SCHEMA hoopcheck_player_market FROM authenticated';
  END IF;
  IF to_regclass('public.account_deletion_requests') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='account_deletion_requests'
      AND policyname='account_deletion_requests_pm_eligibility_read')
    THEN
      IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='account_deletion_requests'
          AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request','hoopcheck_deletion_freeze')) <> 3
      THEN RAISE EXCEPTION 'Expected deletion protections absent'; END IF;
      EXECUTE 'DROP POLICY account_deletion_requests_pm_eligibility_read ON public.account_deletion_requests';
    END IF;
  END IF;
  IF to_regclass('public.user_blocks') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks'
      AND policyname='user_blocks_pm_bilateral_read')
    THEN
      IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks'
          AND policyname IN ('user blocks own select','hoopcheck_deletion_freeze','hoopcheck_opted_in_mfa')) <> 3
      THEN RAISE EXCEPTION 'Expected block protections absent'; END IF;
      EXECUTE 'DROP POLICY user_blocks_pm_bilateral_read ON public.user_blocks';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
    AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read')
      OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read')))
    THEN RAISE EXCEPTION 'Residual policy still present'; END IF;
  IF to_regnamespace('hoopcheck_player_market') IS NOT NULL THEN
    IF has_schema_privilege('authenticated','hoopcheck_player_market','USAGE')
      OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='hoopcheck_player_market' AND has_function_privilege('authenticated',p.oid,'EXECUTE'))
      THEN RAISE EXCEPTION 'Residual market privileges still present'; END IF;
  END IF;
END
$recovery$;

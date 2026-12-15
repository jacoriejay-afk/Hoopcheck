-- Run only within the transaction opened by the local acceptance runner.
DO $guard$ BEGIN
 IF current_database() !~ '^hoopcheck_acceptance(_[a-z0-9_]+)?$' OR
    (SELECT count(*) FROM supabase_migrations.schema_migrations) <> 223 OR
    to_regprocedure('public.confirm_active_account_session()') IS NULL OR
    to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL OR
    to_regprocedure('public.is_approved_claim_owner()') IS NULL OR
    to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL OR
    to_regclass('public.hc_runtime_controls') IS NOT NULL OR
    to_regclass('public.hc_public_announcement') IS NOT NULL OR
    to_regclass('public.hc_admin_alert_preferences') IS NOT NULL OR
    to_regnamespace('hc_admin_push_private') IS NOT NULL
 THEN RAISE EXCEPTION 'Expected the original 223-migration disposable baseline; re-derive against a newer catalog before use'; END IF;
END $guard$;

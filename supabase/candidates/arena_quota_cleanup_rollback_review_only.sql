-- REVIEW ONLY. Structural rollback for the quota-only maintenance extension.
-- Stop scheduler and disable application entry point before execution; no data
-- recovery is implied. Expired quota timestamps removed earlier stay removed.
BEGIN;
LOCK TABLE hoopcheck_arena_maintenance.policy IN ACCESS EXCLUSIVE MODE;
DO $guard$ DECLARE proc record;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM hoopcheck_arena_maintenance.policy WHERE singleton AND NOT enabled)
 THEN RAISE EXCEPTION 'Disable quota maintenance before rollback'; END IF;
 SELECT p.proowner,p.proacl INTO STRICT proc FROM pg_catalog.pg_proc p
 WHERE p.oid=pg_catalog.to_regprocedure('public.purge_native2_arena_self_quota()');
 IF current_user::regrole::oid<>proc.proowner OR proc.proacl IS NULL
 OR EXISTS(SELECT 1 FROM pg_catalog.aclexplode(proc.proacl) a
 WHERE NOT (a.grantee=proc.proowner AND a.grantor=proc.proowner AND a.privilege_type='EXECUTE'))
 THEN RAISE EXCEPTION 'Legacy cleanup ACL drift after upgrade'; END IF;
END $guard$;
DROP FUNCTION public.run_arena_quota_cleanup(integer);
DROP FUNCTION hoopcheck_arena_maintenance.cleanup_quota(integer);
DROP TABLE hoopcheck_arena_maintenance.policy;
DROP SCHEMA hoopcheck_arena_maintenance;
GRANT EXECUTE ON FUNCTION public.purge_native2_arena_self_quota() TO service_role;
COMMIT;

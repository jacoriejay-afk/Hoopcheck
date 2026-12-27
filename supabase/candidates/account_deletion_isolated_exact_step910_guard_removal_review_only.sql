-- REVIEW ONLY / exact isolated cleanup after both genuine Steps9-10 finish.
-- No Auth effects, no receipt/permit change. Never run in production.
BEGIN;SET LOCAL search_path='';SET LOCAL lock_timeout='4s';
DO $guard$
DECLARE f_oid oid; t_oid oid;
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp()) OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.isolated_exact_step910_grant a JOIN hoopcheck_deletion_private.isolated_residual_profile_grant b ON b.grant_id=a.prior_residual_grant JOIN hoopcheck_deletion_private.isolated_exact_step8_grant old ON old.grant_id=b.prior_grant JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=old.request_id WHERE a.singleton AND a.step9_at IS NOT NULL AND a.step10_at IS NOT NULL AND w.next_step=11 AND w.fence=a.fence AND NOT EXISTS(SELECT FROM auth.users u WHERE u.id=old.owner_id)) THEN RAISE EXCEPTION 'Exact Auth guard removal held';END IF;
 SELECT oid INTO f_oid FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete()') AND md5(prosrc)='2c41cffb9d79c961d727e3b5357fddd4' AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND proacl::text='{postgres=X/postgres}';
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact Auth guard removal held';END IF;
 SELECT oid INTO t_oid FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='hoopcheck_isolated_exact_step910_auth_guard' AND tgfoid=f_oid AND tgenabled='O' AND NOT tgisinternal AND pg_get_triggerdef(oid)='CREATE TRIGGER hoopcheck_isolated_exact_step910_auth_guard BEFORE DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete()';
 IF NOT FOUND OR (SELECT count(*) FROM pg_depend d WHERE d.refclassid='pg_proc'::regclass AND d.refobjid=f_oid)<>1 OR NOT EXISTS(SELECT FROM pg_depend d WHERE d.refclassid='pg_proc'::regclass AND d.refobjid=f_oid AND d.classid='pg_trigger'::regclass AND d.objid=t_oid AND d.deptype='n') THEN RAISE EXCEPTION 'Exact Auth guard dependent scope held';END IF;
 -- Managed auth.users owner may prevent DROP TRIGGER by postgres. The exact
 -- owner-owned function has exactly ONE proven dependent trigger; documented
 -- function CASCADE removal touches only this fingerprinted trigger.
 DROP FUNCTION hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete() CASCADE;
 IF EXISTS(SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='hoopcheck_isolated_exact_step910_auth_guard') THEN RAISE EXCEPTION 'Exact Auth guard removal held';END IF;
END $guard$;
ROLLBACK;

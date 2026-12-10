-- REVIEW ONLY. Default-disabled, bounded cleanup of expired rolling quota rows.
-- No history, venue evidence, replay reservations, or export copies are modified.
-- Do not install a live schedule until the policy and actual schema are accepted.
BEGIN;
-- The predecessor candidate has exactly owner EXECUTE and service_role EXECUTE.
-- Refuse drift rather than guessing what privilege rollback must restore.
DO $acl$ DECLARE proc record;
BEGIN
 SELECT p.proowner,p.proacl INTO STRICT proc FROM pg_catalog.pg_proc p
 WHERE p.oid=pg_catalog.to_regprocedure('public.purge_native2_arena_self_quota()');
 IF proc.proacl IS NULL OR NOT EXISTS(
 SELECT 1 FROM pg_catalog.aclexplode(proc.proacl) a
 WHERE a.grantee='service_role'::regrole AND a.grantor=proc.proowner
 AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)
 OR EXISTS(SELECT 1 FROM pg_catalog.aclexplode(proc.proacl) a
 WHERE NOT ((a.grantee=proc.proowner AND a.grantor=proc.proowner AND a.privilege_type='EXECUTE')
 OR (a.grantee='service_role'::regrole AND a.grantor=proc.proowner AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)))
 THEN RAISE EXCEPTION 'Legacy cleanup ACL drift'; END IF;
 IF current_user::regrole::oid<>proc.proowner THEN RAISE EXCEPTION 'Legacy cleanup owner required'; END IF;
END $acl$;
CREATE SCHEMA hoopcheck_arena_maintenance;
REVOKE ALL ON SCHEMA hoopcheck_arena_maintenance FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_arena_maintenance TO service_role;
CREATE TABLE hoopcheck_arena_maintenance.policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 scope_version text,
 CHECK(NOT enabled OR (scope_version IS NOT NULL AND scope_version='quota-only-v1'))
);
INSERT INTO hoopcheck_arena_maintenance.policy(singleton) VALUES(true);
ALTER TABLE hoopcheck_arena_maintenance.policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_arena_maintenance.policy FROM PUBLIC,anon,authenticated,service_role;
-- Remove the legacy unbounded service entry point when installing this reviewed
-- candidate. Existing operator-only personal cleanup is not exposed.
REVOKE EXECUTE ON FUNCTION public.purge_native2_arena_self_quota() FROM service_role;
CREATE FUNCTION hoopcheck_arena_maintenance.cleanup_quota(p_limit integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $cleanup$
DECLARE cutoff timestamptz:=pg_catalog.clock_timestamp()-interval '24 hours';
 pol hoopcheck_arena_maintenance.policy%ROWTYPE;
 candidate uuid; n bigint; self_removed bigint:=0; personal_removed bigint:=0; skipped bigint:=0;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid cleanup batch' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_arena_maintenance.policy WHERE singleton FOR SHARE;
 IF NOT pol.enabled OR pol.scope_version IS DISTINCT FROM 'quota-only-v1' THEN
  RETURN jsonb_build_object('status','disabled','self_removed',0,'personal_removed',0,'skipped',0);
 END IF;
 -- Acquire the common per-owner lock BEFORE touching quota rows. A busy
 -- writer/deletion worker is skipped, not blocked or raced. Recheck expiry
 -- after acquiring the lock; do not reset active rolling limits.
 FOR candidate IN SELECT q.user_id FROM public.native2_arena_self_quota q
 WHERE NOT EXISTS(SELECT 1 FROM pg_catalog.unnest(q.submissions) AS s(stamp) WHERE stamp IS NULL OR stamp>=cutoff)
 ORDER BY q.user_id LIMIT p_limit LOOP
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(candidate::text,17001)) THEN skipped:=skipped+1; CONTINUE; END IF;
  DELETE FROM public.native2_arena_self_quota q WHERE q.user_id=candidate
   AND NOT EXISTS(SELECT 1 FROM pg_catalog.unnest(q.submissions) AS s(stamp) WHERE stamp IS NULL OR stamp>=cutoff);
  GET DIAGNOSTICS n=ROW_COUNT; self_removed:=self_removed+n;
 END LOOP;
 FOR candidate IN SELECT q.owner_id FROM hoopcheck_arena_personal.quota_receipts q
 WHERE NOT EXISTS(SELECT 1 FROM pg_catalog.unnest(q.recent) AS s(stamp) WHERE stamp IS NULL OR stamp>=cutoff)
 ORDER BY q.owner_id LIMIT p_limit LOOP
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(candidate::text,17001)) THEN skipped:=skipped+1; CONTINUE; END IF;
  DELETE FROM hoopcheck_arena_personal.quota_receipts q WHERE q.owner_id=candidate
   AND NOT EXISTS(SELECT 1 FROM pg_catalog.unnest(q.recent) AS s(stamp) WHERE stamp IS NULL OR stamp>=cutoff);
  GET DIAGNOSTICS n=ROW_COUNT; personal_removed:=personal_removed+n;
 END LOOP;
 RETURN jsonb_build_object('status','complete','self_removed',self_removed,'personal_removed',personal_removed,'skipped',skipped);
END $cleanup$;
REVOKE ALL ON FUNCTION hoopcheck_arena_maintenance.cleanup_quota(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_arena_maintenance.cleanup_quota(integer) TO service_role;
CREATE FUNCTION public.run_arena_quota_cleanup(p_limit integer DEFAULT 100)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_arena_maintenance.cleanup_quota(p_limit)
$wrapper$;
REVOKE ALL ON FUNCTION public.run_arena_quota_cleanup(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.run_arena_quota_cleanup(integer) TO service_role;
COMMIT;
-- No policy enablement, scheduler registration or retention decision.

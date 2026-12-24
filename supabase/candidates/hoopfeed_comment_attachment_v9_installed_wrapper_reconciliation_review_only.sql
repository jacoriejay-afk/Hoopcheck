-- REVIEW ONLY, always rollback. Reconcile the exact already-installed pre-#1734
-- wrapper with the reviewed #1734 source. Not part of the fresh-install chain.
-- No grants, V9 flag changes, scheduler changes, jobs or export data changes.
-- Never execute against hosted data before approved isolated signed acceptance.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_proc p
  WHERE p.oid=pg_catalog.to_regprocedure('public.account_export_job_v9(text,uuid,bigint,text)')
   AND pg_catalog.md5(p.prosrc)='efc7ce501b118a0595b48eb3abc2048f'
   AND p.prosecdef AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
   AND p.proconfig=ARRAY['search_path=""']
   AND p.proacl=ARRAY['postgres=X/postgres'::aclitem]
 ) THEN RAISE EXCEPTION 'Exact held pre-1734 V9 wrapper required'; END IF;
 IF NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 THEN RAISE EXCEPTION 'Existing V5 active, V9 dark required'; END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.account_export_job_v9(p_action text,p_job uuid,p_after bigint,p_supported_scope text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $rpc$
DECLARE uid uuid; old_job uuid; v9_on boolean;
BEGIN
 IF p_supported_scope IS DISTINCT FROM 'owned-records-v9-comment-media'
 THEN RAISE EXCEPTION 'Compatible export client required' USING ERRCODE='42501'; END IF;
 uid:=hoopcheck_export_private.verified_owner();
 -- Match the legacy lock order: shared policy, then per-owner request lock.
 PERFORM FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 SELECT enabled INTO v9_on FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton FOR SHARE;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,771));
 IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
 THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
 IF p_job IS NULL OR p_after IS NULL OR p_after<0 OR p_action IS NULL OR p_action NOT IN ('request','status','cancel','download') OR (p_action<>'download' AND p_after<>0)
 THEN RAISE EXCEPTION 'Invalid export action'; END IF;
 SELECT j.id INTO old_job FROM hoopcheck_export_private.jobs j
 WHERE j.owner_id=uid AND j.scope_version='owned-records-v5-comment-checks' AND
  ((p_action='request' AND (j.state='queued' OR (j.state='ready' AND j.expires_at>clock_timestamp())))
    OR (p_action<>'request' AND j.id=p_job))
 LIMIT 1;
 IF FOUND THEN
  -- Return the actual existing job ID, never the unadmitted request UUID.
  RETURN hoopcheck_export_private.owner_action(p_action,old_job,p_after);
 END IF;
 -- A paused V9 lane must not block the existing owner-scoped V5 artifact.
 IF v9_on IS NOT TRUE THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 RETURN hoopcheck_export_private.comment_v9_owner_action(p_action,p_job,p_after);
END $rpc$;

DO $readback$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_proc p
  WHERE p.oid=pg_catalog.to_regprocedure('public.account_export_job_v9(text,uuid,bigint,text)')
   AND pg_catalog.md5(p.prosrc)='3ddc1c410dc6f2bdbdc915b1d8f54beb'
   AND p.prosecdef AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
   AND p.proconfig=ARRAY['search_path=""']
   AND p.proacl=ARRAY['postgres=X/postgres'::aclitem]
 ) THEN RAISE EXCEPTION 'V9 wrapper readback mismatch'; END IF;
END $readback$;
ROLLBACK;

-- REVIEW / DISPOSABLE SCHEMA ROUND-TRIP ONLY. NEVER APPLY TO PRODUCTION.
-- Source: read-only production catalog inspected 2026-12-10.
-- Requires the independently accepted current schema-only restore, with no customer data.
-- The historical v3.3 files are NOT prerequisites. This does not resolve SB-1.
BEGIN;
SET LOCAL search_path TO public, extensions;
SET LOCAL lock_timeout TO '5s';
SET LOCAL statement_timeout TO '30s';
DO $review$
DECLARE
  target_oid oid := to_regprocedure('hoopcheck_player_market.job_visible(uuid,uuid)');
  relation_oid oid := to_regclass('hoopcheck_player_market.opportunities');
  executor_oid oid := (SELECT oid FROM pg_roles WHERE rolname='hoopcheck_market_executor');
  function_before text;
  function_forward text;
  policy_before text;
  policy_forward text;
  function_old_term constant text := 'hoopcheck_player_market.recruiter_eligible(j.recruiter_id)';
  function_new_term constant text := 'hoopcheck_player_market.recruiter_eligible(j.recruiter_id) AND hoopcheck_player_market.recruiter_publishable(j.recruiter_id)';
  policy_old_term constant text := 'hoopcheck_player_market.recruiter_eligible(recruiter_id) AND hoopcheck_player_market.unblocked';
  policy_new_term constant text := 'hoopcheck_player_market.recruiter_eligible(recruiter_id) AND hoopcheck_player_market.recruiter_publishable(recruiter_id) AND hoopcheck_player_market.unblocked';
  expected_acl constant text := '{postgres=X/postgres,hoopcheck_market_executor=X/postgres}';
BEGIN
  IF current_database() <> 'hoopcheck_phase19_acceptance' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Only the isolated local Phase 19 acceptance database is permitted';
  END IF;
  IF target_oid IS NULL OR relation_oid IS NULL OR executor_oid IS NULL THEN
    RAISE EXCEPTION 'Missing production-equivalent market objects';
  END IF;
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace='hoopcheck_player_market'::regnamespace) <> 34
     OR (SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid WHERE c.relnamespace='hoopcheck_player_market'::regnamespace) <> 37 THEN
    RAISE EXCEPTION 'Market catalog census differs from reviewed baseline';
  END IF;
  SELECT pg_get_functiondef(p.oid) INTO STRICT function_before FROM pg_proc p
  WHERE p.oid=target_oid AND NOT p.prosecdef AND p.provolatile='s'
    AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text=expected_acl
    AND p.proconfig=ARRAY['search_path=""'];
  SELECT pg_get_expr(p.polqual,p.polrelid) INTO STRICT policy_before FROM pg_policy p
  WHERE p.polrelid=relation_oid AND p.polname='pm_opportunities_select'
    AND p.polcmd='r' AND p.polpermissive AND p.polroles=ARRAY[executor_oid] AND p.polwithcheck IS NULL;
  IF md5(function_before)<>'9edf21b1566c81a2f6cefb5c8b0cf0bd'
     OR md5(policy_before)<>'24273659dea619374ba11943bce445ce' THEN
    RAISE EXCEPTION 'Exact live baseline mismatch; do not weaken or edit the guards';
  END IF;
  IF md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.jobs(text,integer,integer)'))) IS DISTINCT FROM 'e1366d78da08498c0351602c50c0a81d'
     OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.recruiter_eligible(uuid)'))) IS DISTINCT FROM '3115ce15baad99197c66839e7370b68c'
     OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.recruiter_publishable(uuid)'))) IS DISTINCT FROM '9b24e02f785c2efad97d8ce89af8db85' THEN
    RAISE EXCEPTION 'Reviewed dependent function definitions differ';
  END IF;
  IF length(function_before)-length(replace(function_before,function_old_term,''))<>length(function_old_term)
     OR length(policy_before)-length(replace(policy_before,policy_old_term,''))<>length(policy_old_term) THEN
    RAISE EXCEPTION 'Expected exactly one replacement site in each definition';
  END IF;
  function_forward := replace(function_before,function_old_term,function_new_term);
  policy_forward := replace(policy_before,policy_old_term,policy_new_term);
  IF md5(function_forward)<>'10487c485499a15d5bf8dd568fcb2f6d'
     OR md5(policy_forward)<>'a289ee27879d57680997f99fb45fe33e' THEN
    RAISE EXCEPTION 'Derived forward definition mismatch';
  END IF;

  -- Forward: keep owner, ACL, role, command and all other predicates.
  EXECUTE function_forward;
  EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)','pm_opportunities_select','hoopcheck_player_market','opportunities',policy_forward);
  IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=target_oid AND p.proacl::text=expected_acl
    AND pg_get_userbyid(p.proowner)='postgres' AND NOT p.prosecdef AND p.provolatile='s'
    AND p.proconfig=ARRAY['search_path=""'] AND md5(pg_get_functiondef(p.oid))='10487c485499a15d5bf8dd568fcb2f6d')
    OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=relation_oid AND p.polname='pm_opportunities_select'
    AND p.polcmd='r' AND p.polpermissive AND p.polroles=ARRAY[executor_oid] AND p.polwithcheck IS NULL
    AND md5(pg_get_expr(p.polqual,p.polrelid))='a289ee27879d57680997f99fb45fe33e') THEN
    RAISE EXCEPTION 'Forward catalog verification failed';
  END IF;
  RAISE NOTICE 'Forward catalog matched. Behavioral acceptance remains a separate mandatory gate.';

  -- Exact rollback: use the original inspected definitions, not the obsolete v3.3 files.
  EXECUTE function_before;
  EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)','pm_opportunities_select','hoopcheck_player_market','opportunities',policy_before);
  IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=target_oid AND p.proacl::text=expected_acl
    AND pg_get_userbyid(p.proowner)='postgres' AND NOT p.prosecdef AND p.provolatile='s'
    AND p.proconfig=ARRAY['search_path=""'] AND pg_get_functiondef(p.oid)=function_before)
    OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=relation_oid AND p.polname='pm_opportunities_select'
    AND p.polcmd='r' AND p.polpermissive AND p.polroles=ARRAY[executor_oid] AND p.polwithcheck IS NULL
    AND pg_get_expr(p.polqual,p.polrelid)=policy_before) THEN
    RAISE EXCEPTION 'Exact target-definition rollback failed';
  END IF;
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace='hoopcheck_player_market'::regnamespace) <> 34
     OR (SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid WHERE c.relnamespace='hoopcheck_player_market'::regnamespace) <> 37 THEN
    RAISE EXCEPTION 'Rollback catalog census changed';
  END IF;
  RAISE NOTICE 'Target-definition rollback matched; transaction will roll back. No activation authorized.';
END;
$review$;
ROLLBACK;

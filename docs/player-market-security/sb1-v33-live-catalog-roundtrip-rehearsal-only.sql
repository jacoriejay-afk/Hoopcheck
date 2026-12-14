-- REVIEW ONLY. Never execute against a hosted database.
-- Combined v3.3 then SB-1 catalog round trip against the reviewed 223-version restore.
-- No data fixtures or behavioral acceptance in this script. Do not remove ROLLBACK.
BEGIN;
SET LOCAL search_path TO public,extensions;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $review$
DECLARE
  job_oid oid:=to_regprocedure('hoopcheck_player_market.job_visible(uuid,uuid)');
  auth_oid oid:=to_regclass('hoopcheck_player_market.recruiter_authorizations');
  opp_oid oid:=to_regclass('hoopcheck_player_market.opportunities');
  ex_oid oid:=(SELECT oid FROM pg_roles WHERE rolname='hoopcheck_market_executor');
  f0 text; f33 text; f1 text; p0 text; p33 text; p1 text; a0 text;
  f_eligible constant text:='hoopcheck_player_market.recruiter_eligible(j.recruiter_id)';
  p_eligible constant text:='hoopcheck_player_market.recruiter_eligible(recruiter_id) AND hoopcheck_player_market.unblocked';
  f_join constant text:=E'\n JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)';
  f_expiry constant text:='a.expires_at>now()';
  p_exists constant text:=E'(EXISTS ( SELECT 1\n   FROM hoopcheck_player_market.recruiter_authorizations a\n  WHERE ((a.recruiter_id = opportunities.recruiter_id) AND (a.team_id = opportunities.team_id) AND (a.expires_at > now()))))';
  a1 constant text:='(recruiter_id = hoopcheck_player_market.caller_uid())';
  expected_acl constant text:='{postgres=X/postgres,hoopcheck_market_executor=X/postgres}';
  helper_oid oid;
BEGIN
 IF current_database()<>'hoopcheck_phase19_acceptance' OR inet_server_addr() IS NOT NULL OR current_user<>'postgres' THEN
   RAISE EXCEPTION 'Only the authorized local Phase 19 acceptance database is permitted';
 END IF;
 IF job_oid IS NULL OR auth_oid IS NULL OR opp_oid IS NULL OR ex_oid IS NULL
 OR to_regprocedure('hoopcheck_player_market.recruiter_authorized(uuid,uuid)') IS NOT NULL
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>223
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='hoopcheck_player_market'::regnamespace)<>34
 OR (SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid WHERE c.relnamespace='hoopcheck_player_market'::regnamespace)<>37
 OR EXISTS(SELECT FROM auth.users)
 OR EXISTS(SELECT FROM public.profiles)
 OR EXISTS(SELECT FROM hoopcheck_player_market.recruiter_authorizations)
 OR EXISTS(SELECT FROM hoopcheck_player_market.opportunities) THEN
   RAISE EXCEPTION 'Unexpected baseline or nonempty private restore';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=auth_oid AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)='postgres' AND relacl::text='{postgres=arwdDxtm/postgres,hoopcheck_market_executor=r/postgres}')
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE oid=ex_oid AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper)
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='postgres' AND (rolbypassrls OR rolsuper)) THEN
   RAISE EXCEPTION 'Unexpected role or RLS boundary';
 END IF;
 SELECT pg_get_functiondef(oid) INTO STRICT f0 FROM pg_proc WHERE oid=job_oid AND NOT prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='postgres' AND proacl::text=expected_acl AND proconfig=ARRAY['search_path=""'];
 SELECT pg_get_expr(polqual,polrelid) INTO STRICT p0 FROM pg_policy WHERE polrelid=opp_oid AND polname='pm_opportunities_select' AND polcmd='r' AND polpermissive AND polroles=ARRAY[ex_oid] AND polwithcheck IS NULL;
 SELECT pg_get_expr(polqual,polrelid) INTO STRICT a0 FROM pg_policy WHERE polrelid=auth_oid AND polname='pm_recruiter_authorizations_select' AND polcmd='r' AND polpermissive AND polroles=ARRAY[ex_oid] AND polwithcheck IS NULL;
 IF md5(f0)<>'9edf21b1566c81a2f6cefb5c8b0cf0bd' OR md5(p0)<>'24273659dea619374ba11943bce445ce' OR md5(a0)<>'a3fe76e5b23e5d5dee661cec02618516'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.recruiter_eligible(uuid)'))) IS DISTINCT FROM '3115ce15baad99197c66839e7370b68c'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.recruiter_publishable(uuid)'))) IS DISTINCT FROM '9b24e02f785c2efad97d8ce89af8db85'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.recruiter_for(uuid)'))) IS DISTINCT FROM 'f5411b2b1afc2d0974f90bc947a7b402'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.recruiter_teams()'))) IS DISTINCT FROM 'ae125a6d9c3ace960bf266f97d54a269'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.jobs(text,integer,integer)'))) IS DISTINCT FROM 'e1366d78da08498c0351602c50c0a81d'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.caller_uid()'))) IS DISTINCT FROM '14f7b011c335f1ea736bd396f363d3f9' THEN
   RAISE EXCEPTION 'Live catalog definitions differ from reviewed baseline';
 END IF;
 -- Ensure no additional direct function reader was missed. The three invoker
 -- readers are job_visible, recruiter_for, recruiter_teams; eligible is a definer.
 IF (SELECT array_agg(proname::text ORDER BY proname::text) FROM pg_proc WHERE pronamespace='hoopcheck_player_market'::regnamespace AND prosrc ILIKE '%recruiter_authorizations%')
 IS DISTINCT FROM ARRAY['job_visible','recruiter_eligible','recruiter_for','recruiter_teams'] THEN
   RAISE EXCEPTION 'Direct authorization reader inventory changed';
 END IF;
 IF length(f0)-length(replace(f0,f_eligible,''))<>length(f_eligible)
 OR length(p0)-length(replace(p0,p_eligible,''))<>length(p_eligible)
 OR length(f0)-length(replace(f0,f_join,''))<>length(f_join)
 OR length(f0)-length(replace(f0,f_expiry,''))<>length(f_expiry)
 OR length(p0)-length(replace(p0,p_exists,''))<>length(p_exists) THEN
   RAISE EXCEPTION 'Expected exactly one occurrence of every replacement';
 END IF;
 f33:=replace(f0,f_eligible,f_eligible||' AND hoopcheck_player_market.recruiter_publishable(j.recruiter_id)');
 p33:=replace(p0,p_eligible,'hoopcheck_player_market.recruiter_eligible(recruiter_id) AND hoopcheck_player_market.recruiter_publishable(recruiter_id) AND hoopcheck_player_market.unblocked');
 IF md5(f33)<>'10487c485499a15d5bf8dd568fcb2f6d' OR md5(p33)<>'a289ee27879d57680997f99fb45fe33e' THEN RAISE EXCEPTION 'v3.3 derived target mismatch'; END IF;
 EXECUTE f33;
 EXECUTE format('ALTER POLICY %I ON hoopcheck_player_market.opportunities USING (%s)','pm_opportunities_select',p33);
 IF pg_get_functiondef(job_oid) IS DISTINCT FROM f33 OR (SELECT pg_get_expr(polqual,polrelid) FROM pg_policy WHERE polrelid=opp_oid AND polname='pm_opportunities_select') IS DISTINCT FROM p33 THEN RAISE EXCEPTION 'v3.3 forward verification failed'; END IF;
 -- SB-1 requires both the row policy AND job_visible's independent join
 -- to use a bounded internal predicate. Owner-only recruiter APIs keep
 -- their direct joins. The definer eligibility predicate remains unchanged.
 EXECUTE $helper$CREATE FUNCTION hoopcheck_player_market.recruiter_authorized(p_recruiter_id uuid,p_team_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
 AS $body$
 SELECT hoopcheck_player_market.actor() IS NOT NULL
 AND p_recruiter_id IS NOT NULL AND p_team_id IS NOT NULL
 AND EXISTS(SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a WHERE a.recruiter_id=p_recruiter_id AND a.team_id=p_team_id AND a.expires_at>now())
 $body$$helper$;
 REVOKE ALL ON FUNCTION hoopcheck_player_market.recruiter_authorized(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_authorized(uuid,uuid) TO hoopcheck_market_executor;
 helper_oid:=to_regprocedure('hoopcheck_player_market.recruiter_authorized(uuid,uuid)');
 f1:=replace(replace(f33,f_join,''),f_expiry,'hoopcheck_player_market.recruiter_authorized(j.recruiter_id,j.team_id)');
 p1:=replace(p33,p_exists,'hoopcheck_player_market.recruiter_authorized(recruiter_id, team_id)');
 EXECUTE f1;
 EXECUTE format('ALTER POLICY %I ON hoopcheck_player_market.opportunities USING (%s)','pm_opportunities_select',p1);
 EXECUTE format('ALTER POLICY %I ON hoopcheck_player_market.recruiter_authorizations USING (%s)','pm_recruiter_authorizations_select',a1);
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=helper_oid AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='postgres' AND proacl::text=expected_acl AND proconfig=ARRAY['search_path=""'])
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name) WHERE has_function_privilege(r.name,helper_oid,'EXECUTE'))
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=job_oid AND NOT prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='postgres' AND proacl::text=expected_acl AND proconfig=ARRAY['search_path=""'] AND pg_get_functiondef(oid)=f1)
 OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=opp_oid AND polname='pm_opportunities_select' AND polcmd='r' AND polpermissive AND polroles=ARRAY[ex_oid] AND polwithcheck IS NULL AND pg_get_expr(polqual,polrelid)=p1)
 OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=auth_oid AND polname='pm_recruiter_authorizations_select' AND polcmd='r' AND polpermissive AND polroles=ARRAY[ex_oid] AND polwithcheck IS NULL AND pg_get_expr(polqual,polrelid)=a1) THEN
   RAISE EXCEPTION 'SB-1 forward definition or ACL mismatch';
 END IF;
 RAISE NOTICE 'Combined forward catalog verified; behavioral acceptance NOT performed.';
 -- Reverse dependencies first. Capture exact before definitions, not a
 -- reconstructed historical policy that could omit vacancy/moderation checks.
 EXECUTE f33;
 EXECUTE format('ALTER POLICY %I ON hoopcheck_player_market.opportunities USING (%s)','pm_opportunities_select',p33);
 EXECUTE format('ALTER POLICY %I ON hoopcheck_player_market.recruiter_authorizations USING (%s)','pm_recruiter_authorizations_select',a0);
 DROP FUNCTION hoopcheck_player_market.recruiter_authorized(uuid,uuid);
 EXECUTE f0;
 EXECUTE format('ALTER POLICY %I ON hoopcheck_player_market.opportunities USING (%s)','pm_opportunities_select',p0);
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=job_oid AND NOT prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='postgres' AND proacl::text=expected_acl AND proconfig=ARRAY['search_path=""'] AND pg_get_functiondef(oid)=f0)
 OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=opp_oid AND polname='pm_opportunities_select' AND polcmd='r' AND polpermissive AND polroles=ARRAY[ex_oid] AND polwithcheck IS NULL AND pg_get_expr(polqual,polrelid)=p0)
 OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=auth_oid AND polname='pm_recruiter_authorizations_select' AND polcmd='r' AND polpermissive AND polroles=ARRAY[ex_oid] AND polwithcheck IS NULL AND pg_get_expr(polqual,polrelid)=a0)
 OR to_regprocedure('hoopcheck_player_market.recruiter_authorized(uuid,uuid)') IS NOT NULL
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='hoopcheck_player_market'::regnamespace)<>34
 OR (SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid WHERE c.relnamespace='hoopcheck_player_market'::regnamespace)<>37 THEN
   RAISE EXCEPTION 'Exact target rollback failed';
 END IF;
 RAISE NOTICE 'Combined exact target rollback verified; outer transaction will roll back.';
END;
$review$;
ROLLBACK;

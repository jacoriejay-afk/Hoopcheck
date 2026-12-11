\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'hoopcheck_player_market_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Expected empty disposable Player Market database'; END IF; END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('session_id',current_setting('test.session',true)) $$;
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL,not_after timestamptz);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text CHECK(account_type IN ('player','coach','manager','scout','agent','fan')),is_adult boolean,moderation_status text,profile_visibility text,username text,display_name text,position text,years_pro integer);
CREATE TABLE public.teams(id uuid PRIMARY KEY,active boolean,name text,country text);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
\ir ../candidates/player_market_private_foundation.sql
\ir ../candidates/player_market_operations_review_only.sql
\ir ../candidates/player_market_recruiter_reads_review_only.sql
\ir ../candidates/player_market_alerts_review_only.sql
\ir ../candidates/player_market_dispatch_review_only.sql
INSERT INTO public.profiles VALUES
 ('00000000-0000-4000-8000-000000000001','player',true,'normal','public','player','Player','PG',4),
 ('00000000-0000-4000-8000-000000000002','manager',true,'normal','public','manager','Manager',NULL,NULL),
 ('00000000-0000-4000-8000-000000000005','fan',true,'normal','public','fan','Fan',NULL,NULL);
INSERT INTO auth.sessions VALUES
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001',NULL),
 ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000002',NULL),
 ('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000005',NULL);
INSERT INTO public.teams VALUES ('00000000-0000-4000-8000-000000000003',true,'Fixture team','Fixture country');
INSERT INTO hoopcheck_player_market.recruiter_authorizations(recruiter_id,team_id,expires_at) VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',now()+interval '30 days');
INSERT INTO hoopcheck_player_market.opportunities(id,recruiter_id,team_id,title,position,description,deadline,status,vacancy_verified_at,moderation_approved_at) VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','Fixture opening','PG','Fixture only',now()+interval '10 days','active',now(),now());
DO $$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002'; job uuid:='00000000-0000-4000-8000-000000000004'; application uuid; draft uuid; r text; f record;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
 IF has_function_privilege(r,'public.player_market_execute(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Public dispatcher privilege leaked'; END IF;
 FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' LOOP
 IF has_function_privilege(r,f.oid,'EXECUTE') THEN RAISE EXCEPTION 'Function privilege leaked'; END IF;
 END LOOP; END LOOP;
 PERFORM set_config('test.actor',a::text,true); PERFORM set_config('test.session','00000000-0000-4000-8000-000000000012',true);
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Mismatched session accepted'; END IF;
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 IF hoopcheck_player_market.actor() IS DISTINCT FROM a THEN RAISE EXCEPTION 'Valid actor rejected'; END IF;
 IF jsonb_array_length(public.player_market_execute('{"action":"jobs","position":"PG","offset":0}'::jsonb))<>1 THEN RAISE EXCEPTION 'Dispatcher jobs missing'; END IF;
 BEGIN PERFORM public.player_market_execute('{"action":"unknown"}'::jsonb); RAISE EXCEPTION 'Unknown operation accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM hoopcheck_player_market.set_availability(30,ARRAY['Europe'],current_date);
 IF (SELECT count(*) FROM hoopcheck_player_market.discover('PG','Europe',24,0))<>1 THEN RAISE EXCEPTION 'Consent discovery missing'; END IF;
 IF (SELECT count(*) FROM hoopcheck_player_market.jobs('PG',24,0))<>1 THEN RAISE EXCEPTION 'Verified job missing'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_player_market.my_matching_alerts(24,0)) THEN RAISE EXCEPTION 'Alerts enabled by default'; END IF;
 IF (SELECT enabled FROM hoopcheck_player_market.my_alert_preferences()) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Default preference missing'; END IF;
 PERFORM hoopcheck_player_market.set_alert_preferences(true,'SG','Fixture country');
 IF EXISTS(SELECT FROM hoopcheck_player_market.my_matching_alerts(24,0)) THEN RAISE EXCEPTION 'Wrong-position alert'; END IF;
 PERFORM hoopcheck_player_market.set_alert_preferences(true,'PG','Other country');
 IF EXISTS(SELECT FROM hoopcheck_player_market.my_matching_alerts(24,0)) THEN RAISE EXCEPTION 'Wrong-country alert'; END IF;
 PERFORM hoopcheck_player_market.set_alert_preferences(true,'PG','Fixture country');
 IF (SELECT count(*) FROM hoopcheck_player_market.my_matching_alerts(24,0) WHERE match_reason='Position and country')<>1 THEN RAISE EXCEPTION 'Matching alert missing'; END IF;
 IF NOT hoopcheck_player_market.dismiss_alert(job) OR NOT hoopcheck_player_market.dismiss_alert(job) THEN RAISE EXCEPTION 'Dismissal failed'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_player_market.my_matching_alerts(24,0)) OR (SELECT count(*) FROM hoopcheck_player_market.dismissed_alerts)<>1 THEN RAISE EXCEPTION 'Dismissal not idempotent'; END IF;
 DELETE FROM hoopcheck_player_market.dismissed_alerts;
 PERFORM hoopcheck_player_market.set_alert_preferences(false,'PG','Fixture country');
 IF EXISTS(SELECT FROM hoopcheck_player_market.my_matching_alerts(24,0)) THEN RAISE EXCEPTION 'Opt-out failed'; END IF;
 PERFORM hoopcheck_player_market.set_alert_preferences(true,'PG','Fixture country');
 BEGIN PERFORM hoopcheck_player_market.apply(job,false); RAISE EXCEPTION 'Consent bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 application:=hoopcheck_player_market.apply(job,true);
 IF EXISTS(SELECT FROM hoopcheck_player_market.my_matching_alerts(24,0)) THEN RAISE EXCEPTION 'Applied opportunity alert remained'; END IF;
 BEGIN PERFORM hoopcheck_player_market.apply(job,true); RAISE EXCEPTION 'Duplicate application accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 PERFORM hoopcheck_player_market.save_job(job,true); PERFORM hoopcheck_player_market.save_job(job,true);
 IF (SELECT count(*) FROM hoopcheck_player_market.saved_opportunities)<>1 THEN RAISE EXCEPTION 'Saved job not idempotent'; END IF;
 PERFORM set_config('test.actor',b::text,true); PERFORM set_config('test.session','00000000-0000-4000-8000-000000000012',true);
 IF hoopcheck_player_market.withdraw(application) THEN RAISE EXCEPTION 'Cross-account withdrawal'; END IF;
 IF (SELECT count(*) FROM hoopcheck_player_market.recruiter_teams())<>1 THEN RAISE EXCEPTION 'Recruiter team projection missing'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_player_market.my_alert_preferences()) OR EXISTS(SELECT FROM hoopcheck_player_market.my_matching_alerts(24,0)) THEN RAISE EXCEPTION 'Cross-role alerts leaked'; END IF;
 BEGIN PERFORM hoopcheck_player_market.set_alert_preferences(true,'PG',''); RAISE EXCEPTION 'Recruiter can set player alerts'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM hoopcheck_player_market.recruiter_jobs(24,0))<>1 THEN RAISE EXCEPTION 'Recruiter job projection missing'; END IF;
 IF (SELECT count(*) FROM hoopcheck_player_market.recruiter_applicants(job,24,0))<>1 THEN RAISE EXCEPTION 'Consenting applicant missing'; END IF;
 draft:=hoopcheck_player_market.draft_job('00000000-0000-4000-8000-000000000003','New fixture','PG','Fixture draft',now()+interval '20 days');
 IF EXISTS(SELECT FROM hoopcheck_player_market.jobs(NULL,24,0) WHERE id=draft) THEN RAISE EXCEPTION 'Draft visible'; END IF;
 IF NOT hoopcheck_player_market.close_job(draft,false) THEN RAISE EXCEPTION 'Draft closure failed'; END IF;
 IF NOT hoopcheck_player_market.recruiter_transition(application,'shortlisted') THEN RAISE EXCEPTION 'Shortlist failed'; END IF;
 IF hoopcheck_player_market.recruiter_transition(application,'viewed') THEN RAISE EXCEPTION 'Backward transition accepted'; END IF;
 PERFORM hoopcheck_player_market.save_player(a,true); PERFORM hoopcheck_player_market.save_player(a,true);
 IF (SELECT count(*) FROM hoopcheck_player_market.saved_players)<>1 THEN RAISE EXCEPTION 'Player watchlist duplicate'; END IF;
 PERFORM hoopcheck_player_market.save_player(a,false);
 INSERT INTO public.user_blocks VALUES(a,b);
 IF EXISTS(SELECT FROM hoopcheck_player_market.discover(NULL,NULL,24,0)) THEN RAISE EXCEPTION 'Blocked discovery leaked'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_player_market.recruiter_applicants(job,24,0)) THEN RAISE EXCEPTION 'Blocked applicant leaked'; END IF;
 PERFORM set_config('test.actor',a::text,true); PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 IF EXISTS(SELECT FROM hoopcheck_player_market.jobs(NULL,24,0)) THEN RAISE EXCEPTION 'Blocked job leaked'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_player_market.recruiter_teams()) OR EXISTS(SELECT FROM hoopcheck_player_market.recruiter_jobs(24,0)) OR EXISTS(SELECT FROM hoopcheck_player_market.recruiter_applicants(job,24,0)) THEN RAISE EXCEPTION 'Cross-role recruiter data leaked'; END IF;
 IF (SELECT count(*) FROM hoopcheck_player_market.my_applications() WHERE id=application AND status='shortlisted')<>1 THEN RAISE EXCEPTION 'Owner shortlist missing'; END IF;
 IF NOT hoopcheck_player_market.withdraw(application) THEN RAISE EXCEPTION 'Owner withdrawal failed'; END IF;
 PERFORM hoopcheck_player_market.set_availability(0,NULL,NULL);
 IF EXISTS(SELECT FROM hoopcheck_player_market.availability) THEN RAISE EXCEPTION 'Opt-out failed'; END IF;
 INSERT INTO public.account_deletion_requests VALUES(a,'pending');
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Deletion-pending actor allowed'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000005',true); PERFORM set_config('test.session','00000000-0000-4000-8000-000000000015',true);
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Fan allowed'; END IF;
 BEGIN PERFORM public.player_market_execute('{"action":"jobs","position":"","offset":0}'::jsonb); RAISE EXCEPTION 'Fan dispatcher accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
\ir player_market_session_mfa_isolated.sql
\ir ../candidates/player_market_dispatch_boundary_forward_review_only.sql
DO $test$
DECLARE
 a uuid:='00000000-0000-4000-8000-000000000001';
 b uuid:='00000000-0000-4000-8000-000000000002';
 input jsonb;
 r text;
BEGIN
 PERFORM set_config('test.claims','{"role":"authenticated","is_anonymous":false}',true);
 PERFORM set_config('test.active','true',true);
 PERFORM set_config('test.mfa','true',true);
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 IF jsonb_typeof(public.player_market_execute('{"action":"jobs","position":"","offset":0}'::jsonb)) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Valid player request denied'; END IF;
 FOREACH input IN ARRAY ARRAY[
 '{"action":"jobs","position":"","offset":0,"actor":"other"}',
 '{"action":"jobs","position":""}',
 '{"action":"jobs","position":"","offset":"0"}',
 '{"action":"jobs","position":"","offset":10001}',
 '{"action":"jobs","position":"","offset":0.5}',
 '{"action":"apply","jobId":"00000000-0000-4000-8000-000000000004","shareConsent":"true"}',
 '{"action":"set_availability","days":0,"regions":["Europe"],"from":null}',
 '{"action":"set_availability","days":30,"regions":[],"from":null}'
 ]::jsonb[] LOOP
  BEGIN PERFORM public.player_market_execute(input); RAISE EXCEPTION 'Malformed operation accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 BEGIN PERFORM public.player_market_execute('{"action":"recruiter_teams"}'); RAISE EXCEPTION 'Player recruiter access accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000012',true);
 IF jsonb_array_length(public.player_market_execute('{"action":"recruiter_teams"}'))<>1 THEN RAISE EXCEPTION 'Valid recruiter request denied'; END IF;
 BEGIN PERFORM public.player_market_execute('{"action":"my_applications"}'); RAISE EXCEPTION 'Recruiter player access accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(r,'public.player_market_execute(jsonb)','EXECUTE') OR has_function_privilege(r,'hoopcheck_player_market.execute_operation(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Execution privilege leaked'; END IF;
 END LOOP;
 RAISE NOTICE 'PASS: review-only forward dispatcher role and input boundaries';
END $test$;
\ir ../candidates/player_market_transactional_quota_review_only.sql
DO $quota_test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002'; d date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; r text;
BEGIN
 PERFORM set_config('test.claims','{"role":"authenticated","is_anonymous":false}',true);
 PERFORM set_config('test.active','true',true);
 PERFORM set_config('test.mfa','true',true);
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 IF hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'Unconfigured quota accepted'; END IF;
 -- Synthetic-only limits; never supplied as production defaults.
 INSERT INTO hoopcheck_player_market.operation_quota_limits VALUES('jobs',2);
 IF hoopcheck_player_market.consume_operation_quota('discover') THEN RAISE EXCEPTION 'Unconfigured action accepted'; END IF;
 IF NOT hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'First quota denied'; END IF;
 IF NOT hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'Second quota denied'; END IF;
 IF hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'Quota overflow'; END IF;
 IF (SELECT used FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=a AND action='jobs') IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Counter mismatch'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000012',true);
 BEGIN
  IF NOT hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'Independent actor quota denied'; END IF;
  RAISE EXCEPTION 'Fixture rollback' USING ERRCODE='P1234';
 EXCEPTION WHEN SQLSTATE 'P1234' THEN NULL; END;
 IF EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=b) THEN RAISE EXCEPTION 'Quota counter escaped rollback'; END IF;
 IF NOT hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'Independent actor denied after rollback'; END IF;
 PERFORM set_config('test.active','false',true);
 IF hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'Inactive session accepted'; END IF;
 PERFORM set_config('test.active','true',true);
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 UPDATE hoopcheck_player_market.operation_quota_counters SET utc_day=d-1 WHERE actor_id=a AND action='jobs';
 IF NOT hoopcheck_player_market.consume_operation_quota('jobs') THEN RAISE EXCEPTION 'UTC rollover denied'; END IF;
 IF (SELECT used FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=a AND action='jobs') IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'UTC rollover counter mismatch'; END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(r,'hoopcheck_player_market.consume_operation_quota(text)','EXECUTE') OR has_table_privilege(r,'hoopcheck_player_market.operation_quota_counters','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege(r,'hoopcheck_player_market.operation_quota_limits','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'Quota privilege leaked'; END IF;
 END LOOP;
 RAISE NOTICE 'PASS: review-only quota defaults, owner separation, UTC rollover, rollback and privilege denial';
END $quota_test$;
\ir ../candidates/player_market_dispatch_quota_forward_review_only.sql
DO $dispatch_quota_test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; r text;
BEGIN
 PERFORM set_config('test.claims','{"role":"authenticated","is_anonymous":false}',true);
 PERFORM set_config('test.active','true',true);
 PERFORM set_config('test.mfa','true',true);
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 -- Previous helper test already consumed one of the two fixture job requests.
 IF jsonb_typeof(public.player_market_execute('{"action":"jobs","position":"","offset":0}')) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Configured dispatcher quota denied'; END IF;
 BEGIN PERFORM public.player_market_execute('{"action":"jobs","position":"","offset":0}'); RAISE EXCEPTION 'Exhausted quota dispatched'; EXCEPTION WHEN SQLSTATE '54000' THEN NULL; END;
 BEGIN PERFORM public.player_market_execute('{"action":"jobs","position":"","offset":-1}'); RAISE EXCEPTION 'Malformed request bypassed validation'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.player_market_execute('{"action":"recruiter_teams"}'); RAISE EXCEPTION 'Wrong role bypassed validation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.player_market_execute('{"action":"discover","position":"","region":"","offset":0}'); RAISE EXCEPTION 'Unconfigured quota dispatched'; EXCEPTION WHEN SQLSTATE '54000' THEN NULL; END;
 -- A mutation that fails must roll back its counter reservation.
 INSERT INTO hoopcheck_player_market.operation_quota_limits VALUES('apply',1);
 BEGIN PERFORM public.player_market_execute('{"action":"apply","jobId":"00000000-0000-4000-8000-000000000099","shareConsent":true}'); RAISE EXCEPTION 'Unknown vacancy accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=a AND action='apply') THEN RAISE EXCEPTION 'Failed operation consumed quota'; END IF;
 -- Consent removal must work without configured limits.
 PERFORM public.player_market_execute('{"action":"set_availability","days":0,"regions":[],"from":null}');
 PERFORM public.player_market_execute('{"action":"set_alert_preferences","enabled":false,"position":"","country":""}');
 IF EXISTS(SELECT FROM hoopcheck_player_market.availability WHERE player_id=a) OR NOT EXISTS(SELECT FROM hoopcheck_player_market.alert_preferences WHERE user_id=a AND enabled IS FALSE) THEN RAISE EXCEPTION 'Privacy opt-out failed'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=a AND action IN ('set_availability','set_alert_preferences')) THEN RAISE EXCEPTION 'Opt-out consumed quota'; END IF;
 PERFORM set_config('test.active','false',true);
 BEGIN PERFORM public.player_market_execute('{"action":"set_availability","days":0,"regions":[],"from":null}'); RAISE EXCEPTION 'Inactive account opt-out bypassed identity'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(r,'public.player_market_execute(jsonb)','EXECUTE') OR has_function_privilege(r,'hoopcheck_player_market.execute_operation(jsonb)','EXECUTE') OR has_function_privilege(r,'hoopcheck_player_market.consume_operation_quota(text)','EXECUTE') THEN RAISE EXCEPTION 'Execution privilege leaked'; END IF;
 END LOOP;
 RAISE NOTICE 'PASS: review-only dispatcher quota, failed mutation rollback, role denial and privacy opt-out';
END $dispatch_quota_test$;

-- Held session recovery regression. Synthetic Auth records, real canonical
-- session lookup and a non-owner SQL role. NOT signed HTTP or hosted acceptance.
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY,role text NOT NULL,banned_until timestamptz);
INSERT INTO auth.users SELECT id,'authenticated',NULL FROM public.profiles;
-- Freeze and MFA remain fixture inputs; actual production helpers must be
-- validated independently before a combined activation package.
CREATE FUNCTION hoopcheck_deletion_private.caller_not_frozen()
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('test.active',true),'')::boolean
$$;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.active_caller_session()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(
  auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
  AND NOT (auth.jwt() ? 'client_id')
  AND hoopcheck_deletion_private.caller_not_frozen()
  AND EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
    WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid()
      AND (s.not_after IS NULL OR s.not_after>now())
      AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now())),
  false)
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.active_caller_session() FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.active_caller_session() TO authenticated;
CREATE OR REPLACE FUNCTION public.confirm_active_account_session()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT hoopcheck_deletion_private.active_caller_session()
$$;
REVOKE ALL ON FUNCTION public.confirm_active_account_session() FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.confirm_active_account_session() TO authenticated;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private,hoopcheck_security TO authenticated;
\ir ../candidates/player_market_held_session_recovery_review_only.sql
DO $$ BEGIN
 IF has_function_privilege('authenticated','hoopcheck_player_market.actor()','EXECUTE')
 OR has_function_privilege('authenticated','public.player_market_execute(jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','auth.sessions','SELECT')
 THEN RAISE EXCEPTION 'Held recovery changed permissions'; END IF;
END $$;

-- Explicit fixture-only permissions inside a savepoint, not an activation
-- design. The role may call actor(), but cannot inspect Auth's private tables.
SAVEPOINT caller_fixture;
GRANT USAGE ON SCHEMA auth,hoopcheck_player_market TO authenticated;
GRANT SELECT ON public.profiles,public.account_deletion_requests TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.actor() TO authenticated;
SET LOCAL ROLE authenticated;
DO $caller$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001';
 b uuid:='00000000-0000-4000-8000-000000000002'; r text;
BEGIN
 IF current_user <> 'authenticated' OR has_table_privilege(current_user,'auth.sessions','SELECT')
 OR has_table_privilege(current_user,'auth.users','SELECT') THEN RAISE EXCEPTION 'Caller role not restricted'; END IF;
 BEGIN PERFORM 1 FROM auth.sessions; RAISE EXCEPTION 'Direct session read unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.claims','{"role":"authenticated","is_anonymous":false}',true);
 PERFORM set_config('test.active','true',true);
 PERFORM set_config('test.mfa','true',true);
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 IF hoopcheck_player_market.actor() IS DISTINCT FROM a THEN RAISE EXCEPTION 'Restricted player rejected'; END IF;
 FOREACH r IN ARRAY ARRAY['00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000099',''] LOOP
  PERFORM set_config('test.session',r,true);
  IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Foreign or absent session accepted'; END IF;
 END LOOP;
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 PERFORM set_config('test.mfa','false',true);
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'MFA bypass'; END IF;
 PERFORM set_config('test.mfa','true',true);
 PERFORM set_config('test.active','false',true);
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Frozen caller accepted'; END IF;
 PERFORM set_config('test.active','true',true);
 FOREACH r IN ARRAY ARRAY['{}','{"role":"anon"}','{"role":"service_role"}','{"role":"authenticated","is_anonymous":true}','{"role":"authenticated","client_id":"fixture"}'] LOOP
  PERFORM set_config('test.claims',r,true);
  IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Invalid claims accepted'; END IF;
 END LOOP;
 PERFORM set_config('test.claims','{"role":"authenticated","is_anonymous":false}',true);
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000012',true);
 IF hoopcheck_player_market.actor() IS DISTINCT FROM b THEN RAISE EXCEPTION 'Restricted recruiter rejected'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000005',true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000015',true);
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Fan accepted'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
END $caller$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id='00000000-0000-4000-8000-000000000011';
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Expired session accepted'; END IF; END $$;
RESET ROLE;
UPDATE auth.sessions SET not_after=NULL WHERE id='00000000-0000-4000-8000-000000000011';
UPDATE auth.users SET banned_until=now()+interval '1 hour' WHERE id='00000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Banned caller accepted'; END IF; END $$;
RESET ROLE;
UPDATE auth.users SET banned_until=NULL WHERE id='00000000-0000-4000-8000-000000000001';
INSERT INTO public.account_deletion_requests VALUES('00000000-0000-4000-8000-000000000001','pending');
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Deletion pending accepted'; END IF; END $$;
RESET ROLE;
DELETE FROM public.account_deletion_requests WHERE user_id='00000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF hoopcheck_player_market.actor() IS DISTINCT FROM '00000000-0000-4000-8000-000000000001'::uuid THEN RAISE EXCEPTION 'Caller recovery failed'; END IF; END $$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='00000000-0000-4000-8000-000000000011';
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Revoked session accepted'; END IF; END $$;
RESET ROLE;
ROLLBACK TO SAVEPOINT caller_fixture;
RELEASE SAVEPOINT caller_fixture;
DO $$ BEGIN
 IF has_function_privilege('authenticated','hoopcheck_player_market.actor()','EXECUTE')
 OR has_function_privilege('authenticated','public.player_market_execute(jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','auth.sessions','SELECT')
 THEN RAISE EXCEPTION 'Fixture caller permission escaped'; END IF;
 RAISE NOTICE 'PASS: held session repair under restricted SQL caller (synthetic claims, not signed HTTP)';
END $$;

ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_player_market') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Operation rollback failed'; END IF; END $$;
\echo PASS: review-only Player Market operation fixture


-- v3.3 synthetic visibility regression. Separate from the real-schema
-- round-trip: no production definitions, claims, or data are copied here.
DO $$ BEGIN
 IF current_database()<>'hoopcheck_player_market_test'
 OR (inet_server_addr() IS NOT NULL AND NOT (inet_server_addr() <<= '127.0.0.0/8'::cidr OR inet_server_addr() = '::1'::inet))
 OR to_regnamespace('market_visibility_fixture') IS NOT NULL
 OR to_regnamespace('hoopcheck_player_market') IS NOT NULL
 OR EXISTS(SELECT FROM pg_roles WHERE rolname='market_visibility_fixture_executor')
 THEN RAISE EXCEPTION 'Expected empty disposable loopback visibility fixture'; END IF;
END $$;
BEGIN;
CREATE ROLE market_visibility_fixture_executor NOLOGIN NOBYPASSRLS;
CREATE SCHEMA market_visibility_fixture;
SET LOCAL search_path=market_visibility_fixture,pg_catalog;
CREATE TABLE teams(id integer PRIMARY KEY,active boolean NOT NULL);
CREATE TABLE recruiters(id integer PRIMARY KEY,eligible boolean NOT NULL,opted_in boolean NOT NULL);
CREATE TABLE authorizations(recruiter_id integer,team_id integer,expires_at timestamptz,PRIMARY KEY(recruiter_id,team_id));
CREATE TABLE blocks(viewer_id integer,recruiter_id integer,PRIMARY KEY(viewer_id,recruiter_id));
CREATE TABLE opportunities(id integer PRIMARY KEY,recruiter_id integer NOT NULL,team_id integer NOT NULL,
 status text NOT NULL,deadline timestamptz NOT NULL,vacancy_verified boolean NOT NULL,moderation_approved boolean NOT NULL,upfront_fee_required boolean NOT NULL);
CREATE FUNCTION caller_uid() RETURNS integer LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT nullif(current_setting('market_fixture.actor',true),'')::integer
$f$;
CREATE FUNCTION recruiter_eligible(p integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT 1 FROM market_visibility_fixture.recruiters WHERE id=p AND eligible)
$f$;
CREATE FUNCTION recruiter_publishable(p integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT market_visibility_fixture.recruiter_eligible(p) AND EXISTS(SELECT 1 FROM market_visibility_fixture.recruiters WHERE id=p AND opted_in)
$f$;
CREATE FUNCTION unblocked(v integer,r integer) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT NOT EXISTS(SELECT 1 FROM market_visibility_fixture.blocks WHERE viewer_id=v AND recruiter_id=r)
$f$;
-- Model the two independently enforced visibility paths and the owner branch.
CREATE FUNCTION job_visible(jid integer,v integer) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT v IS NOT NULL AND v=market_visibility_fixture.caller_uid() AND EXISTS(
 SELECT 1 FROM market_visibility_fixture.opportunities j
 JOIN market_visibility_fixture.authorizations a USING(recruiter_id,team_id)
 JOIN market_visibility_fixture.teams t ON t.id=j.team_id
 WHERE j.id=jid AND j.status='active' AND j.deadline>now()
 AND j.vacancy_verified AND j.moderation_approved AND NOT j.upfront_fee_required
 AND a.expires_at>now() AND t.active AND market_visibility_fixture.recruiter_eligible(j.recruiter_id)
 AND market_visibility_fixture.unblocked(v,j.recruiter_id))
$f$;
ALTER TABLE authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE authorizations FORCE ROW LEVEL SECURITY;
CREATE POLICY authorization_read ON authorizations FOR SELECT TO market_visibility_fixture_executor USING
 (recruiter_id=market_visibility_fixture.caller_uid() OR expires_at>now());
ALTER TABLE opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunities FORCE ROW LEVEL SECURITY;
CREATE POLICY opportunity_read ON opportunities FOR SELECT TO market_visibility_fixture_executor USING
 (recruiter_id=market_visibility_fixture.caller_uid() OR
 (status='active' AND deadline>now() AND vacancy_verified AND moderation_approved AND NOT upfront_fee_required
 AND EXISTS(SELECT 1 FROM market_visibility_fixture.authorizations a WHERE a.recruiter_id=opportunities.recruiter_id AND a.team_id=opportunities.team_id AND a.expires_at>now())
 AND EXISTS(SELECT 1 FROM market_visibility_fixture.teams t WHERE t.id=opportunities.team_id AND t.active)
 AND market_visibility_fixture.recruiter_eligible(recruiter_id)
 AND market_visibility_fixture.unblocked(market_visibility_fixture.caller_uid(),recruiter_id)));
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA market_visibility_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA market_visibility_fixture TO market_visibility_fixture_executor;
GRANT SELECT ON teams,authorizations,blocks,opportunities TO market_visibility_fixture_executor;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA market_visibility_fixture TO market_visibility_fixture_executor;
INSERT INTO teams VALUES(1,true),(2,false),(3,true);
INSERT INTO recruiters VALUES(10,true,false),(11,true,true),(12,false,true),(13,true,true),(14,true,true);
INSERT INTO authorizations SELECT r,t,now()+interval '1 day' FROM (VALUES(10,1),(11,1),(11,2),(12,1),(13,1)) x(r,t);
INSERT INTO authorizations VALUES(14,1,now()-interval '1 day');
INSERT INTO blocks VALUES(99,13);
INSERT INTO opportunities VALUES
 (1,10,1,'active',now()+interval '1 day',true,true,false),
 (2,11,1,'active',now()+interval '1 day',true,true,false),
 (3,12,1,'active',now()+interval '1 day',true,true,false),
 (4,11,1,'draft',now()+interval '1 day',true,true,false),
 (5,11,1,'active',now()-interval '1 day',true,true,false),
 (6,11,1,'active',now()+interval '1 day',false,true,false),
 (7,11,1,'active',now()+interval '1 day',true,false,false),
 (8,11,1,'active',now()+interval '1 day',true,true,true),
 (9,11,2,'active',now()+interval '1 day',true,true,false),
 (10,11,3,'active',now()+interval '1 day',true,true,false),
 (11,13,1,'active',now()+interval '1 day',true,true,false),
 (12,14,1,'active',now()+interval '1 day',true,true,false);
SELECT set_config('market_fixture.actor','99',true);
-- Keep deparsed policy function names schema-qualified for literal-site checks.
SET LOCAL search_path=pg_catalog;
CREATE TEMP TABLE visibility_baseline AS SELECT
 pg_get_functiondef('market_visibility_fixture.job_visible(integer,integer)'::regprocedure) AS f,
 (SELECT pg_get_expr(polqual,polrelid) FROM pg_policy WHERE polrelid='market_visibility_fixture.opportunities'::regclass AND polname='opportunity_read') AS p,
 (SELECT proacl::text FROM pg_proc WHERE oid='market_visibility_fixture.job_visible(integer,integer)'::regprocedure) AS acl;
SET LOCAL ROLE market_visibility_fixture_executor;
DO $$ BEGIN
 IF (SELECT array_agg(id ORDER BY id) FROM market_visibility_fixture.opportunities) IS DISTINCT FROM ARRAY[1,2]
 OR market_visibility_fixture.job_visible(1,99) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Fixture did not reproduce original opt-in defect'; END IF;
END $$;
RESET ROLE;
SAVEPOINT visibility_forward;
DO $fix$
DECLARE f text; p text;
BEGIN
 SELECT b.f,b.p INTO STRICT f,p FROM visibility_baseline b;
 IF length(f)-length(replace(f,'market_visibility_fixture.recruiter_eligible(j.recruiter_id)',''))<>length('market_visibility_fixture.recruiter_eligible(j.recruiter_id)')
 OR length(p)-length(replace(p,'market_visibility_fixture.recruiter_eligible(recruiter_id)',''))<>length('market_visibility_fixture.recruiter_eligible(recruiter_id)')
 THEN RAISE EXCEPTION 'Unexpected fixture replacement sites'; END IF;
 EXECUTE replace(f,'market_visibility_fixture.recruiter_eligible(j.recruiter_id)','market_visibility_fixture.recruiter_eligible(j.recruiter_id) AND market_visibility_fixture.recruiter_publishable(j.recruiter_id)');
 EXECUTE format('ALTER POLICY opportunity_read ON market_visibility_fixture.opportunities USING (%s)',
 replace(p,'market_visibility_fixture.recruiter_eligible(recruiter_id)','market_visibility_fixture.recruiter_eligible(recruiter_id) AND market_visibility_fixture.recruiter_publishable(recruiter_id)'));
END $fix$;
SET LOCAL ROLE market_visibility_fixture_executor;
DO $$ BEGIN
 IF (SELECT array_agg(id ORDER BY id) FROM market_visibility_fixture.opportunities) IS DISTINCT FROM ARRAY[2]
 OR market_visibility_fixture.job_visible(1,99) IS DISTINCT FROM false
 OR market_visibility_fixture.job_visible(2,99) IS DISTINCT FROM true
 OR market_visibility_fixture.job_visible(2,10) IS DISTINCT FROM false
 OR EXISTS(SELECT FROM generate_series(3,12) j WHERE market_visibility_fixture.job_visible(j,99))
 THEN RAISE EXCEPTION 'Forward visibility or negative cases failed'; END IF;
 PERFORM set_config('market_fixture.actor','10',true);
 IF NOT EXISTS(SELECT FROM market_visibility_fixture.opportunities WHERE id=1)
 OR market_visibility_fixture.job_visible(1,10) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Owner read or public job separation failed'; END IF;
 PERFORM set_config('market_fixture.actor','11',true);
 IF NOT EXISTS(SELECT FROM market_visibility_fixture.opportunities WHERE id=4)
 OR market_visibility_fixture.job_visible(4,11) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Owner draft separation failed'; END IF;
 PERFORM set_config('market_fixture.actor','99',true);
END $$;
RESET ROLE;
UPDATE market_visibility_fixture.recruiters SET opted_in=false WHERE id=11;
SET LOCAL ROLE market_visibility_fixture_executor;
DO $$ BEGIN
 IF EXISTS(SELECT FROM market_visibility_fixture.opportunities)
 OR market_visibility_fixture.job_visible(2,99) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Withdrawn consent still visible'; END IF;
END $$;
RESET ROLE;
ROLLBACK TO SAVEPOINT visibility_forward;
RELEASE SAVEPOINT visibility_forward;
DO $$ BEGIN
 IF EXISTS(SELECT FROM visibility_baseline b WHERE
 b.f IS DISTINCT FROM pg_get_functiondef('market_visibility_fixture.job_visible(integer,integer)'::regprocedure)
 OR b.p IS DISTINCT FROM (SELECT pg_get_expr(polqual,polrelid) FROM pg_policy WHERE polrelid='market_visibility_fixture.opportunities'::regclass AND polname='opportunity_read')
 OR b.acl IS DISTINCT FROM (SELECT proacl::text FROM pg_proc WHERE oid='market_visibility_fixture.job_visible(integer,integer)'::regprocedure))
 THEN RAISE EXCEPTION 'Fixture rollback changed definitions or ACL'; END IF;
END $$;
SET LOCAL ROLE market_visibility_fixture_executor;
DO $$ BEGIN
 IF (SELECT array_agg(id ORDER BY id) FROM market_visibility_fixture.opportunities) IS DISTINCT FROM ARRAY[1,2]
 THEN RAISE EXCEPTION 'Fixture rollback behavior differs'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('market_visibility_fixture') IS NOT NULL OR EXISTS(SELECT FROM pg_roles WHERE rolname='market_visibility_fixture_executor') THEN RAISE EXCEPTION 'Visibility fixture escaped transaction'; END IF; END $$;
\echo PASS: synthetic v3.3 opt-in visibility and rollback regression; NOT production-schema acceptance

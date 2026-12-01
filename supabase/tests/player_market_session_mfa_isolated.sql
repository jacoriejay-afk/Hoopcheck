-- Supplemental synthetic fixture; invoked by the existing rollback-only
-- operation test after all five original candidate files and assertions.
-- The two canonical session helpers below are stubs, NOT hosted verification.
CREATE SCHEMA hoopcheck_security;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('test.active',true),'')::boolean
$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('test.mfa',true),'')::boolean
$$;
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('test.claims',true),'')::jsonb,'{}'::jsonb)
 || jsonb_build_object('session_id',current_setting('test.session',true))
$$;
\ir ../candidates/player_market_session_mfa_review_only.sql
DO $test$
DECLARE
 a uuid:='00000000-0000-4000-8000-000000000001';
 b uuid:='00000000-0000-4000-8000-000000000002';
 r text;
 positive_claims text:='{"role":"authenticated","is_anonymous":false}';
BEGIN
 -- The previous fixture deliberately left the player deletion-pending.
 DELETE FROM public.account_deletion_requests WHERE user_id=a;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 PERFORM set_config('test.claims',positive_claims,true);
 PERFORM set_config('test.active','true',true);
 PERFORM set_config('test.mfa','true',true);
 IF hoopcheck_player_market.actor() IS DISTINCT FROM a THEN RAISE EXCEPTION 'Valid player denied'; END IF;
 FOREACH r IN ARRAY ARRAY['false',''] LOOP
  PERFORM set_config('test.active',r,true);
  IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'False/null active session accepted'; END IF;
 END LOOP;
 PERFORM set_config('test.active','true',true);
 FOREACH r IN ARRAY ARRAY['false',''] LOOP
  PERFORM set_config('test.mfa',r,true);
  IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'False/null MFA accepted'; END IF;
 END LOOP;
 PERFORM set_config('test.mfa','true',true);
 FOREACH r IN ARRAY ARRAY['{}','{"role":"anon"}','{"role":"service_role"}','{"role":"authenticated","is_anonymous":true}','{"role":"authenticated","client_id":"fixture-oauth"}'] LOOP
  PERFORM set_config('test.claims',r,true);
  IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Invalid caller accepted'; END IF;
  BEGIN PERFORM public.player_market_execute('{"action":"jobs","offset":0}'::jsonb); RAISE EXCEPTION 'Invalid caller dispatcher accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 PERFORM set_config('test.claims',positive_claims,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000012',true);
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Foreign session accepted'; END IF;
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000011',true);
 UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE user_id=a;
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Expired session accepted'; END IF;
 UPDATE auth.sessions SET not_after=NULL WHERE user_id=a;
 INSERT INTO public.account_deletion_requests VALUES(a,'pending');
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Deletion-pending actor accepted'; END IF;
 DELETE FROM public.account_deletion_requests WHERE user_id=a;
 IF hoopcheck_player_market.actor() IS DISTINCT FROM a THEN RAISE EXCEPTION 'Player recovery failed'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000012',true);
 IF hoopcheck_player_market.actor() IS DISTINCT FROM b OR (SELECT count(*) FROM hoopcheck_player_market.recruiter_teams())<>1 THEN RAISE EXCEPTION 'Canonical manager denied'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000005',true);
 PERFORM set_config('test.session','00000000-0000-4000-8000-000000000015',true);
 IF hoopcheck_player_market.actor() IS NOT NULL THEN RAISE EXCEPTION 'Fan accepted'; END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(r,'hoopcheck_player_market.actor()','EXECUTE') OR has_function_privilege(r,'public.player_market_execute(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Execution grant leaked'; END IF;
 END LOOP;
 RAISE NOTICE 'PASS: Player Market session/MFA, JWT, role, deletion and execution-denial controls (synthetic)';
END $test$;

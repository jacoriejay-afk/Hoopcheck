BEGIN;
-- Review-only additive, backward-compatible identity projection.
-- No change to the existing jobs response, table grants, RLS or gateway.
DO $guard$
BEGIN
 IF to_regprocedure('public.player_market_job_team_ids(uuid[])') IS NOT NULL
 OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_market_executor' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
 OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=to_regclass('hoopcheck_player_market.opportunities') AND relrowsecurity AND relforcerowsecurity)
 OR has_schema_privilege('hoopcheck_market_executor','public','CREATE')
 OR NOT has_column_privilege('hoopcheck_market_executor','hoopcheck_player_market.opportunities','team_id','SELECT')
 OR NOT has_column_privilege('authenticated','public.teams','logo_url','SELECT')
 OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_player_market.actor()') AND md5(prosrc)='05d18063db84c9ea99c11f26986945f0')
 OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_player_market.job_visible(uuid,uuid)') AND md5(prosrc)='b68064d445b69d89fdb78e7f6dfe4108')
 OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_player_market.caller_has_active_premium()') AND md5(prosrc)='df94024e203e5e5290d66d185f2bb040')
 OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_player_market.consume_background_refresh(text)') AND md5(prosrc)='0b298ae37ad99c2777f9597e61a0f379')
 THEN RAISE EXCEPTION 'Market identity baseline changed'; END IF;
END $guard$;
CREATE FUNCTION public.player_market_job_team_ids(p_jobs uuid[])
RETURNS TABLE(job_id uuid,team_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT hoopcheck_player_market.caller_has_active_premium()
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 a:=hoopcheck_player_market.actor();
 IF a IS NULL OR p_jobs IS NULL OR cardinality(p_jobs) NOT BETWEEN 1 AND 24
 OR array_position(p_jobs,NULL::uuid) IS NOT NULL
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT hoopcheck_player_market.consume_background_refresh('jobs')
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='54000'; END IF;
 RETURN QUERY SELECT j.id,j.team_id
 FROM hoopcheck_player_market.opportunities j
 WHERE j.id=ANY(p_jobs) AND hoopcheck_player_market.job_visible(j.id,a);
END $fn$;
REVOKE ALL ON FUNCTION public.player_market_job_team_ids(uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.player_market_job_team_ids(uuid[]) TO authenticated;
-- Ownership transfer requires CREATE for the new owner. Only grant it inside
-- the same transaction, revoke immediately, and assert the original ACL.
GRANT CREATE ON SCHEMA public TO hoopcheck_market_executor;
ALTER FUNCTION public.player_market_job_team_ids(uuid[]) OWNER TO hoopcheck_market_executor;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_market_executor;
DO $acl$ BEGIN IF has_schema_privilege('hoopcheck_market_executor','public','CREATE') THEN RAISE EXCEPTION 'Unexpected schema creation privilege'; END IF; END $acl$;
COMMIT;

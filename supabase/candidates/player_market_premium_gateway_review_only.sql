-- Review only. Apply in one transaction, against the verified existing executor.
-- This changes neither membership nor club authorization and does not activate clients.
DO $guard$
DECLARE gateway oid := pg_catalog.to_regprocedure('public.player_market_execute(jsonb)');
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_proc p
  WHERE p.oid=gateway AND p.prosecdef
   AND pg_catalog.pg_get_userbyid(p.proowner)='hoopcheck_market_executor'
   AND pg_catalog.regexp_replace(p.prosrc,'^[[:space:]]+|[[:space:]]+$','','g')='SELECT hoopcheck_player_market.execute_operation(p_operation)'
 ) OR current_user <> 'postgres'
    OR NOT pg_catalog.pg_has_role(current_user,'hoopcheck_market_executor','SET')
    OR NOT pg_catalog.has_schema_privilege(current_user,'public','CREATE WITH GRANT OPTION')
    OR pg_catalog.has_schema_privilege('hoopcheck_market_executor','public','CREATE')
    OR pg_catalog.to_regclass('public.membership_entitlements') IS NULL
    OR pg_catalog.to_regprocedure('hoopcheck_player_market.caller_has_active_premium()') IS NOT NULL
    OR pg_catalog.has_function_privilege('authenticated','hoopcheck_player_market.execute_operation(jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Player Market gateway baseline changed; review before applying'; END IF;
END $guard$;

-- Boolean only, no arbitrary user argument, scoped to the verified JWT subject.
-- SECURITY DEFINER avoids giving the dedicated market executor billing-table access.
CREATE FUNCTION hoopcheck_player_market.caller_has_active_premium()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $premium$
 SELECT EXISTS (
  SELECT 1 FROM public.membership_entitlements e
  WHERE e.user_id=(SELECT auth.uid())
    AND e.plan='premium'
    AND e.status IN ('active','trialing')
    AND (e.current_period_end IS NULL OR e.current_period_end>now())
 )
$premium$;
ALTER FUNCTION hoopcheck_player_market.caller_has_active_premium() OWNER TO postgres;
REVOKE ALL ON FUNCTION hoopcheck_player_market.caller_has_active_premium()
 FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.caller_has_active_premium()
 TO hoopcheck_market_executor;

-- Retain the existing owner, callers, and restricted dispatch. The existing
-- executor still checks the live session, MFA, role, vacancy and club permission.
-- Hosted postgres is a SET-only member of the executor role. Give its
-- NOLOGIN role CREATE just inside this transaction; no lasting privilege.
GRANT CREATE ON SCHEMA public TO hoopcheck_market_executor;
SET LOCAL ROLE hoopcheck_market_executor;
CREATE OR REPLACE FUNCTION public.player_market_execute(p_operation jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $market$
BEGIN
 IF NOT hoopcheck_player_market.caller_has_active_premium() THEN
  RAISE EXCEPTION 'Player Market requires an active Premium membership' USING ERRCODE='42501';
 END IF;
 RETURN hoopcheck_player_market.execute_operation(p_operation);
END
$market$;

RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_market_executor;
DO $postflight$
BEGIN
 IF pg_catalog.has_schema_privilege('hoopcheck_market_executor','public','CREATE')
    OR pg_catalog.has_function_privilege('authenticated','hoopcheck_player_market.caller_has_active_premium()','EXECUTE')
    OR pg_catalog.has_function_privilege('anon','public.player_market_execute(jsonb)','EXECUTE')
    OR NOT pg_catalog.has_function_privilege('authenticated','public.player_market_execute(jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected Player Market privileges'; END IF;
END $postflight$;

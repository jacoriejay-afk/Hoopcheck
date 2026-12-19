-- Source-only, forward review candidate. No production application or activation.
-- Extends the accepted Premium gateway without granting client access to tables.
-- All settings are disabled until signed actor/session/erasure acceptance.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='25s';
DO $guard$
BEGIN
 IF current_user<>'postgres'
 OR NOT pg_catalog.pg_has_role(current_user,'hoopcheck_market_executor','SET')
 OR pg_catalog.has_schema_privilege('hoopcheck_market_executor','public','CREATE')
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_proc p
   WHERE p.oid=pg_catalog.to_regprocedure('public.player_market_execute(jsonb)')
    AND p.prosecdef AND pg_catalog.pg_get_userbyid(p.proowner)='hoopcheck_market_executor'
    AND pg_catalog.md5(p.prosrc)='248ea268eaf0d0e084696044727971d0')
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_proc p
   WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_player_market.execute_operation(jsonb)')
    AND pg_catalog.md5(p.prosrc)='60864abae92189963b5303c70ea59fea')
 OR NOT EXISTS (SELECT FROM pg_catalog.pg_class c
   WHERE c.oid=pg_catalog.to_regclass('hoopcheck_player_market.saved_players')
     AND c.relrowsecurity AND c.relforcerowsecurity
     AND NOT pg_catalog.has_table_privilege('authenticated',c.oid,'SELECT'))
 THEN RAISE EXCEPTION 'Player Market scout board baseline drift'; END IF;
END $guard$;

CREATE TABLE hoopcheck_player_market.scout_board_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_player_market.scout_board_config DEFAULT VALUES;
ALTER TABLE hoopcheck_player_market.scout_board_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.scout_board_config FORCE ROW LEVEL SECURITY;
CREATE POLICY pm_scout_board_config_executor ON hoopcheck_player_market.scout_board_config
 FOR SELECT TO hoopcheck_market_executor USING(singleton);
REVOKE ALL ON hoopcheck_player_market.scout_board_config FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON hoopcheck_player_market.scout_board_config TO hoopcheck_market_executor;

CREATE FUNCTION hoopcheck_player_market.scout_board_read(p_operation jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE caller uuid:=hoopcheck_player_market.actor();
 op text:=p_operation->>'action'; off integer; pos text; region text; available_by date;
 payload jsonb;
BEGIN
 IF caller IS NULL OR hoopcheck_player_market.caller_has_active_premium() IS DISTINCT FROM true
  OR hoopcheck_player_market.eligible(caller,ARRAY['coach','agent','scout','manager']) IS DISTINCT FROM true
  OR NOT EXISTS(SELECT FROM hoopcheck_player_market.scout_board_config c WHERE c.singleton AND c.enabled)
 THEN RAISE EXCEPTION 'Scout tools unavailable' USING ERRCODE='42501'; END IF;
 IF pg_catalog.jsonb_typeof(p_operation) IS DISTINCT FROM 'object' OR
  pg_catalog.jsonb_typeof(p_operation->'action') IS DISTINCT FROM 'string'
  OR (op='scout_players' AND (p_operation-ARRAY['action','offset','position','region','availableBy'])<>'{}'::jsonb)
  OR (op='my_board' AND (p_operation-ARRAY['action','offset'])<>'{}'::jsonb)
  OR op IS NULL OR op NOT IN('scout_players','my_board')
  OR pg_catalog.jsonb_typeof(p_operation->'offset') IS DISTINCT FROM 'number'
  OR (p_operation->>'offset') !~ '^[0-9]{1,5}$'
 THEN RAISE EXCEPTION 'Invalid scout request' USING ERRCODE='22023'; END IF;
 off:=(p_operation->>'offset')::integer;
 IF off>10000 THEN RAISE EXCEPTION 'Invalid scout request' USING ERRCODE='22023'; END IF;
 IF op='scout_players' THEN
  IF pg_catalog.jsonb_typeof(p_operation->'position') IS DISTINCT FROM 'string'
   OR pg_catalog.jsonb_typeof(p_operation->'region') IS DISTINCT FROM 'string'
   OR char_length(p_operation->>'position')>40 OR char_length(p_operation->>'region')>80
   OR NOT (p_operation ? 'availableBy') OR
    (p_operation->'availableBy'<>'null'::jsonb AND (pg_catalog.jsonb_typeof(p_operation->'availableBy') IS DISTINCT FROM 'string'
       OR (p_operation->>'availableBy') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
  THEN RAISE EXCEPTION 'Invalid scout filters' USING ERRCODE='22023'; END IF;
  IF p_operation->'availableBy'<>'null'::jsonb THEN
   BEGIN available_by:=(p_operation->>'availableBy')::date;
   EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
    RAISE EXCEPTION 'Invalid availability date' USING ERRCODE='22023';
   END;
   IF available_by<current_date OR available_by>current_date+90
    THEN RAISE EXCEPTION 'Invalid availability date' USING ERRCODE='22023'; END IF;
  END IF;
  pos:=nullif(btrim(p_operation->>'position'),'');
  region:=nullif(btrim(p_operation->>'region'),'');
 END IF;
 -- Share the existing discover read quota rather than adding a quota bypass
 -- or separate allowance. This returns only the existing Market projection.
 IF hoopcheck_player_market.consume_operation_quota('discover') IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Scout read quota exhausted' USING ERRCODE='54000'; END IF;
 IF op='my_board' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.saved_at DESC,r.player_id),'[]'::jsonb)
  INTO payload FROM (
   SELECT p.id AS player_id,p.username,p.display_name,p.position,p.years_pro,a.available_from,a.expires_at,s.saved_at
   FROM hoopcheck_player_market.saved_players s
   JOIN hoopcheck_player_market.availability a ON a.player_id=s.player_id
   JOIN public.profiles p ON p.id=s.player_id
   WHERE s.user_id=caller AND p.profile_visibility='public' AND a.expires_at>now()
    AND hoopcheck_player_market.eligible(p.id,ARRAY['player'])
    AND hoopcheck_player_market.unblocked(caller,p.id)
   ORDER BY s.saved_at DESC,p.id LIMIT 24 OFFSET off
  )r;
 ELSE
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.available_from,r.player_id),'[]'::jsonb)
  INTO payload FROM (
   SELECT p.id AS player_id,p.username,p.display_name,p.position,p.years_pro,a.available_from,a.expires_at
   FROM hoopcheck_player_market.availability a JOIN public.profiles p ON p.id=a.player_id
   WHERE p.id<>caller AND p.profile_visibility='public' AND a.expires_at>now()
    AND hoopcheck_player_market.eligible(p.id,ARRAY['player']) AND hoopcheck_player_market.unblocked(caller,p.id)
    AND (pos IS NULL OR lower(btrim(p.position))=lower(pos))
    AND (region IS NULL OR EXISTS(SELECT FROM unnest(a.preferred_regions) x WHERE lower(btrim(x))=lower(region)))
    AND (available_by IS NULL OR a.available_from<=available_by)
   ORDER BY a.available_from,p.id LIMIT 24 OFFSET off
  )r;
 END IF;
 RETURN payload;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.scout_board_read(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.scout_board_read(jsonb) TO hoopcheck_market_executor;

-- Keep the same restricted owner, caller ACL, Premium check, and legacy
-- dispatcher. A brief CREATE grant is revoked inside the transaction.
GRANT CREATE ON SCHEMA public TO hoopcheck_market_executor;
SET LOCAL ROLE hoopcheck_market_executor;
CREATE OR REPLACE FUNCTION public.player_market_execute(p_operation jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT hoopcheck_player_market.caller_has_active_premium() THEN
  RAISE EXCEPTION 'Player Market requires an active Premium membership' USING ERRCODE='42501';
 END IF;
 IF p_operation->>'action' IN('scout_players','my_board') THEN
  RETURN hoopcheck_player_market.scout_board_read(p_operation);
 END IF;
 RETURN hoopcheck_player_market.execute_operation(p_operation);
END $f$;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_market_executor;
DO $verify$
BEGIN
 IF pg_catalog.has_schema_privilege('hoopcheck_market_executor','public','CREATE')
 OR pg_catalog.has_function_privilege('anon','public.player_market_execute(jsonb)','EXECUTE')
 OR NOT pg_catalog.has_function_privilege('authenticated','public.player_market_execute(jsonb)','EXECUTE')
 OR pg_catalog.has_function_privilege('authenticated','hoopcheck_player_market.scout_board_read(jsonb)','EXECUTE')
 OR pg_catalog.has_table_privilege('authenticated','hoopcheck_player_market.scout_board_config','SELECT')
 THEN RAISE EXCEPTION 'Scout board permission drift'; END IF;
END $verify$;
COMMIT;

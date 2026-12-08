-- Player Market function ACL regression.
-- Run against the authorized adapter state in an isolated Supabase/Postgres database.
-- Every PM function must be callable by authenticated only; PUBLIC, anon and
-- service_role must not inherit or receive EXECUTE.
DO $$
DECLARE
  v record;
BEGIN
  IF NOT has_schema_privilege('authenticated', 'hoopcheck_player_market', 'USAGE') THEN
    RAISE EXCEPTION 'authenticated is missing Player Market schema USAGE';
  END IF;
  IF has_schema_privilege('anon', 'hoopcheck_player_market', 'USAGE') THEN
    RAISE EXCEPTION 'anon unexpectedly has Player Market schema USAGE';
  END IF;

  FOR v IN
    SELECT p.oid, p.oid::regprocedure::text AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'hoopcheck_player_market'
  LOOP
    IF has_function_privilege('public', v.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'PUBLIC has EXECUTE on %', v.signature;
    END IF;
    IF has_function_privilege('anon', v.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon has EXECUTE on %', v.signature;
    END IF;
    IF has_function_privilege('service_role', v.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role has EXECUTE on %', v.signature;
    END IF;
    IF NOT has_function_privilege('authenticated', v.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated is missing EXECUTE on %', v.signature;
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS: Player Market functions are authenticated-only; PUBLIC, anon and service_role denied';
END
$$;

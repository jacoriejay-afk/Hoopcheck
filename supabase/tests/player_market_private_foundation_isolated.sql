\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_player_market_test' OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet THEN
 RAISE EXCEPTION 'Only the disposable loopback Player Market test database is permitted'; END IF;
 IF to_regclass('public.profiles') IS NOT NULL OR to_regclass('public.teams') IS NOT NULL THEN RAISE EXCEPTION 'Expected empty synthetic database'; END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
CREATE TABLE public.teams(id uuid PRIMARY KEY);
\ir ../candidates/player_market_private_foundation.sql
DO $$
DECLARE n text; r text; p text; count_tables integer;
BEGIN
 SELECT count(*) INTO count_tables FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='hoopcheck_player_market' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity;
 IF count_tables<>6 THEN RAISE EXCEPTION 'Missing forced RLS'; END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_schema_privilege(r,'hoopcheck_player_market','USAGE') OR has_schema_privilege(r,'hoopcheck_player_market','CREATE') THEN RAISE EXCEPTION 'Schema access leaked: %',r; END IF;
  FOREACH n IN ARRAY ARRAY['availability','recruiter_authorizations','opportunities','applications','saved_opportunities','saved_players'] LOOP
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege(r,'hoopcheck_player_market.'||n,p) THEN RAISE EXCEPTION 'Table access leaked: % % %',r,n,p; END IF;
   END LOOP;
  END LOOP;
 END LOOP;
END $$;
INSERT INTO public.profiles VALUES ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
INSERT INTO public.teams VALUES ('00000000-0000-4000-8000-000000000003');
INSERT INTO hoopcheck_player_market.availability(player_id,expires_at) VALUES ('00000000-0000-4000-8000-000000000001',now()+interval '30 days');
INSERT INTO hoopcheck_player_market.recruiter_authorizations(recruiter_id,team_id,expires_at) VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',now()+interval '30 days');
INSERT INTO hoopcheck_player_market.opportunities(id,recruiter_id,team_id,title,position,description,deadline) VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','Synthetic opening','PG','Fixture only',now()+interval '10 days');
DO $$ BEGIN
 BEGIN UPDATE hoopcheck_player_market.opportunities SET status='active'; RAISE EXCEPTION 'Unverified publication accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE hoopcheck_player_market.opportunities SET upfront_fee_required=true; RAISE EXCEPTION 'Fee accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE hoopcheck_player_market.availability SET expires_at=now()+interval '91 days'; RAISE EXCEPTION 'Overlong consent accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
UPDATE hoopcheck_player_market.opportunities SET vacancy_verified_at=now(), moderation_approved_at=now(),status='active';
INSERT INTO hoopcheck_player_market.applications(opportunity_id,player_id,share_consented_at) VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001',now());
DO $$ BEGIN
 BEGIN INSERT INTO hoopcheck_player_market.applications(opportunity_id,player_id,share_consented_at) VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001',now()); RAISE EXCEPTION 'Duplicate accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
DELETE FROM public.profiles WHERE id='00000000-0000-4000-8000-000000000001';
DO $$ BEGIN IF EXISTS(SELECT FROM hoopcheck_player_market.applications) OR EXISTS(SELECT FROM hoopcheck_player_market.availability) THEN RAISE EXCEPTION 'Player deletion cascade failed'; END IF; END $$;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_player_market') IS NOT NULL OR to_regclass('public.profiles') IS NOT NULL OR to_regclass('public.teams') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed'; END IF; END $$;
\echo PASS: Player Market private foundation synthetic permissions, constraints and rollback

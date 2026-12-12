\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'hoopcheck_directory_correction_test' OR to_regclass('public.support_tickets') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Disposable fixture only';END IF;END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.owner',true),'')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT jsonb_build_object('role',current_setting('test.role',true))$$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.active',true)='true'$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.mfa',true)='true'$$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,is_adult boolean,moderation_status text);
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE public.support_tickets(id uuid PRIMARY KEY,requester_id uuid,subject text,category text,description text,status text,resolved_at timestamptz,updated_at timestamptz);
CREATE TABLE public.directory_sources(id uuid PRIMARY KEY,base_url text,active boolean,license_status text,commercial_use_allowed boolean,redistribution_allowed boolean,attribution_required boolean);
CREATE TABLE public.teams(id uuid PRIMARY KEY,name text,city text,country text,active boolean,basketball_type text,source text);
CREATE TABLE public.team_league_memberships(team_id uuid,league_id uuid,season text,active boolean);
CREATE TABLE public.womens_teams(id uuid PRIMARY KEY,name text,city text,country text,active boolean);
CREATE TABLE public.leagues(id uuid PRIMARY KEY,name text,country text,active boolean,basketball_type text);
CREATE TABLE public.womens_leagues(id uuid PRIMARY KEY,name text,country text,active boolean);
ALTER TABLE public.teams ADD COLUMN league_id uuid, ADD COLUMN league_name text;
ALTER TABLE public.womens_teams ADD COLUMN league_id uuid, ADD COLUMN league_name text;
ALTER TABLE public.teams ADD COLUMN logo_url text;
ALTER TABLE public.womens_teams ADD COLUMN logo_url text;
ALTER TABLE public.leagues ADD COLUMN logo_url text, ADD COLUMN season text;
CREATE FUNCTION public.fixture_id(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
CREATE FUNCTION public.fixture_ticket(kind text,field text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT 'Directory record: https://hoopcheck.online/'||kind||'/'||public.fixture_id(10)||E'\nField: '||field||E'\nProposed correction: Official updated value.\nPublic evidence: https://league.invalid/club'
$$;
INSERT INTO public.profiles VALUES(public.fixture_id(1),true,'normal'),(public.fixture_id(2),true,'normal'),(public.fixture_id(3),true,'normal');
INSERT INTO public.admin_roles VALUES(public.fixture_id(2),'admin'),(public.fixture_id(3),'moderator');
INSERT INTO public.directory_sources VALUES(public.fixture_id(4),'https://league.invalid',true,'approved',true,true,false),(public.fixture_id(5),'https://league.invalid',true,'pending',true,true,false);
INSERT INTO public.teams(id,name,city,country,active,basketball_type,source) VALUES(public.fixture_id(10),'Men Club','Old city','Country',true,'mens',NULL),(public.fixture_id(11),'Duplicate','Other','Country',true,'mens',NULL);
INSERT INTO public.womens_teams(id,name,city,country,active) VALUES(public.fixture_id(10),'Women Club','Old city','Country',true);
INSERT INTO public.leagues VALUES(public.fixture_id(10),'Men League','Country',true,'mens'),(public.fixture_id(11),'Other League','Country',true,'mens');
INSERT INTO public.womens_leagues VALUES(public.fixture_id(10),'Women League','Country',true);
UPDATE public.teams SET league_id=public.fixture_id(10),league_name='Men League' WHERE id=public.fixture_id(10);
UPDATE public.womens_teams SET league_id=public.fixture_id(10),league_name='Women League';
INSERT INTO public.support_tickets SELECT public.fixture_id(n),public.fixture_id(1),'Basketball data correction','team_request',public.fixture_ticket(kind,field),'open',NULL,now() FROM (VALUES (20,'womens','city'),(21,'teams','name'),(22,'teams','country'),(23,'womens/leagues','name'),(24,'leagues','name'),(25,'womens/leagues','country'),(26,'leagues','city'),(27,'teams','city'),(28,'teams','league'),(29,'womens','league')) q(n,kind,field);
\ir ../candidates/directory_team_correction_review_only.sql
DO $$ BEGIN IF has_function_privilege('anon','public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean)','EXECUTE') OR has_table_privilege('authenticated','hoopcheck_directory_correction_private.receipts','SELECT') THEN RAISE EXCEPTION 'ACL leaked';END IF;END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.role','authenticated',true),set_config('test.owner',public.fixture_id(2)::text,true),set_config('test.active','true',true),set_config('test.mfa','true',true);
DO $$ BEGIN
 BEGIN PERFORM public.review_directory_team_correction('preview',public.fixture_id(20),public.fixture_ticket('womens','city'));RAISE EXCEPTION 'Default hold bypassed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE hoopcheck_directory_correction_private.config SET enabled=true;
SET LOCAL ROLE authenticated;
SELECT set_config('test.owner',public.fixture_id(3)::text,true);
DO $$ BEGIN
 BEGIN PERFORM public.review_directory_team_correction('preview',public.fixture_id(20),public.fixture_ticket('womens','city'));RAISE EXCEPTION 'Moderator approval allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('test.owner',public.fixture_id(2)::text,true),set_config('test.mfa','false',true);
DO $$ BEGIN
 BEGIN PERFORM public.review_directory_team_correction('preview',public.fixture_id(20),public.fixture_ticket('womens','city'));RAISE EXCEPTION 'MFA bypassed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('test.mfa','true',true);
DO $$ DECLARE d text:=public.fixture_ticket('womens','city');t uuid:=public.fixture_id(20);r jsonb;BEGIN
 r:=public.review_directory_team_correction('preview',t,d);
 IF r->>'directory' IS DISTINCT FROM 'womens' OR r->>'value' IS DISTINCT FROM 'Old city' THEN RAISE EXCEPTION 'Preview scope incorrect';END IF;
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(5),'Old city','New city',true);RAISE EXCEPTION 'Unapproved source allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Stale value','New city',true);RAISE EXCEPTION 'Stale overwrite allowed';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Old city','New city',false);RAISE EXCEPTION 'Unconfirmed change allowed';EXCEPTION WHEN serialization_failure THEN NULL;END;
 r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Old city','New city',true);
 IF r->>'status' IS DISTINCT FROM 'applied' OR public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Exact readback failed';END IF;
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'New city','Other city',true);RAISE EXCEPTION 'Duplicate application allowed';EXCEPTION WHEN serialization_failure THEN NULL;END;
END $$;
DO $$ DECLARE d text:=public.fixture_ticket('teams','name');t uuid:=public.fixture_id(21);BEGIN
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Men Club','Duplicate',true);RAISE EXCEPTION 'Duplicate identity allowed';EXCEPTION WHEN serialization_failure THEN NULL;END;
 IF public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Men Club','New Men Club',true)->>'status' IS DISTINCT FROM 'applied' THEN RAISE EXCEPTION 'Men correction failed';END IF;
END $$;
DO $$ DECLARE d text; t uuid; r jsonb;BEGIN
 d:=public.fixture_ticket('teams','country');t:=public.fixture_id(22);
 
 r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Country','Corrected country',true);
 IF r->>'value' IS DISTINCT FROM 'Corrected country' OR public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Exact metadata readback failed';END IF;
 d:=public.fixture_ticket('womens/leagues','name');t:=public.fixture_id(23);
 
 r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Women League','New Women League',true);
 IF r->>'value' IS DISTINCT FROM 'New Women League' OR public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Exact metadata readback failed';END IF;
 d:=public.fixture_ticket('leagues','name');t:=public.fixture_id(24);
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Men League','Other League',true);RAISE EXCEPTION 'Duplicate league allowed';EXCEPTION WHEN serialization_failure THEN NULL;END;
 r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Men League','New Men League',true);
 IF r->>'value' IS DISTINCT FROM 'New Men League' OR public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Exact metadata readback failed';END IF;
 d:=public.fixture_ticket('womens/leagues','country');t:=public.fixture_id(25);
 
 r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Country','League country',true);
 IF r->>'value' IS DISTINCT FROM 'League country' OR public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Exact metadata readback failed';END IF;
 BEGIN PERFORM public.review_directory_team_correction('preview',public.fixture_id(26),public.fixture_ticket('leagues','city'));RAISE EXCEPTION 'Unsupported league city accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
END $$;
DO $$ DECLARE t uuid:=public.fixture_id(27); d text:=public.fixture_ticket('teams','city'); h jsonb;
BEGIN
 BEGIN PERFORM public.review_directory_team_correction('reject',t,d,NULL,'Stale city','Evidence insufficient',true);
  RAISE EXCEPTION 'Stale review accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 PERFORM public.review_directory_team_correction('reject',t,d,NULL,'Old city','Evidence insufficient',true);
 h:=public.review_directory_team_correction('history',t,d);
 IF h->>'reason' IS DISTINCT FROM 'Evidence insufficient' OR h->>'status' IS DISTINCT FROM 'rejected'
 OR h->>'prior' IS DISTINCT FROM 'Old city' OR h->>'reviewed_at' IS NULL THEN RAISE EXCEPTION 'Rejection history lost'; END IF;
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),'Old city','Other',true);
  RAISE EXCEPTION 'Rejected ticket applied'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 h:=public.review_directory_team_correction('history',public.fixture_id(20),public.fixture_ticket('womens','city'));
 IF h->>'prior' IS DISTINCT FROM 'Old city' OR h->>'value' IS DISTINCT FROM 'New city'
 OR h->>'source_id' IS DISTINCT FROM public.fixture_id(4)::text THEN RAISE EXCEPTION 'Approval history lost'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT city FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Old city'
 OR (SELECT city FROM public.womens_teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'New city'
 OR (SELECT name FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'New Men Club'
 OR (SELECT name FROM public.womens_teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Women Club'
 OR (SELECT country FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Corrected country'
 OR (SELECT country FROM public.womens_teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Country'
 OR (SELECT league_name FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'New Men League'
 OR (SELECT league_name FROM public.womens_teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'New Women League'
 OR (SELECT league_id FROM public.womens_teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM public.fixture_id(10)
 OR (SELECT league_id FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM public.fixture_id(10)
 OR (SELECT country FROM public.womens_leagues WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'League country'
 OR (SELECT country FROM public.leagues WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Country'
 OR (SELECT count(*) FROM hoopcheck_directory_correction_private.receipts)<>7
 OR (SELECT status FROM public.support_tickets WHERE id=public.fixture_id(27)) IS DISTINCT FROM 'closed'
 OR (SELECT count(*) FROM public.support_tickets WHERE status='resolved' AND resolved_at IS NOT NULL)<>6
 THEN RAISE EXCEPTION 'Persistence or cross-directory isolation failure';END IF;
END $$;
INSERT INTO public.womens_leagues VALUES(public.fixture_id(11),'Destination Women','Country',true);
INSERT INTO public.team_league_memberships VALUES(public.fixture_id(10),public.fixture_id(10),'2024',false);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.review_directory_team_correction('apply',public.fixture_id(28),public.fixture_ticket('teams','league'),public.fixture_id(4),public.fixture_id(10)::text,public.fixture_id(11)::text,true);
 RAISE EXCEPTION 'Missing active membership accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
RESET ROLE;
INSERT INTO public.team_league_memberships VALUES(public.fixture_id(10),public.fixture_id(11),'2026',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE kind text; t uuid; d text; r jsonb; BEGIN
 FOREACH kind IN ARRAY ARRAY['teams','womens'] LOOP
  t:=public.fixture_id(CASE kind WHEN 'teams' THEN 28 ELSE 29 END); d:=public.fixture_ticket(kind,'league');
  r:=public.review_directory_team_correction('preview',t,d);
  IF r->>'value' IS DISTINCT FROM public.fixture_id(10)::text THEN RAISE EXCEPTION 'Wrong prior league'; END IF;
  r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),r->>'value',public.fixture_id(11)::text,true);
  IF public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r OR r->>'value' IS DISTINCT FROM public.fixture_id(11)::text THEN RAISE EXCEPTION 'League readback mismatch'; END IF;
 END LOOP;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT league_name FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Other League'
 OR (SELECT league_name FROM public.womens_teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Destination Women'
 OR (SELECT count(*) FROM public.team_league_memberships)<>2
 OR NOT EXISTS(SELECT FROM public.team_league_memberships WHERE season='2024' AND NOT active AND league_id=public.fixture_id(10))
 THEN RAISE EXCEPTION 'Relationship or historical membership mismatch'; END IF;
END $$;
-- Missing evidence is rejectable, not applicable; ordinary multi-line notes
-- remain reviewable but duplicate structural headers never become authority.
INSERT INTO public.support_tickets
 SELECT public.fixture_id(n),public.fixture_id(1),'Basketball data correction','team_request',description,'open',NULL,now()
 FROM (VALUES
  (30,replace(public.fixture_ticket('teams','city'),'https://league.invalid/club','Not supplied')),
  (31,replace(public.fixture_ticket('teams','city'),'Official updated value.',E'Official updated value.\nAdditional context for reviewer.')),
  (32,replace(public.fixture_ticket('teams','city'),'Official updated value.',E'Official updated value.\nField: name'))
 ) q(n,description);
SET LOCAL ROLE authenticated;
DO $evidence_review$ DECLARE d text; t uuid; r jsonb; BEGIN
 t:=public.fixture_id(30); d:=replace(public.fixture_ticket('teams','city'),'https://league.invalid/club','Not supplied');
 r:=public.review_directory_team_correction('preview',t,d);
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),r->>'value','Other city',true);
  RAISE EXCEPTION 'Missing evidence accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.review_directory_team_correction('reject',t,d,NULL,r->>'value','No public evidence provided',true);
 IF public.review_directory_team_correction('history',t,d)->>'reason' IS DISTINCT FROM 'No public evidence provided' THEN RAISE EXCEPTION 'Missing evidence rejection history failed'; END IF;
 t:=public.fixture_id(31); d:=replace(public.fixture_ticket('teams','city'),'Official updated value.',E'Official updated value.\nAdditional context for reviewer.');
 r:=public.review_directory_team_correction('preview',t,d);
 IF r->>'value' IS DISTINCT FROM 'Old city' THEN RAISE EXCEPTION 'Multi-line preview failed'; END IF;
 PERFORM public.review_directory_team_correction('reject',t,d,NULL,r->>'value','Evidence does not establish correction',true);
 t:=public.fixture_id(32); d:=replace(public.fixture_ticket('teams','city'),'Official updated value.',E'Official updated value.\nField: name');
 BEGIN PERFORM public.review_directory_team_correction('preview',t,d); RAISE EXCEPTION 'Forged field accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $evidence_review$;
RESET ROLE;
DO $evidence_persistence$ BEGIN
 IF (SELECT city FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'Old city'
 OR (SELECT count(*) FROM hoopcheck_directory_correction_private.receipts WHERE ticket_id IN (public.fixture_id(30),public.fixture_id(31)) AND decision='rejected')<>2
 OR (SELECT status FROM public.support_tickets WHERE id=public.fixture_id(32)) IS DISTINCT FROM 'open'
 THEN RAISE EXCEPTION 'Rejection mutated directory or forged ticket'; END IF;
END $evidence_persistence$;
-- Approved direct raster logos and current league season are distinct from historical memberships.
INSERT INTO public.support_tickets
 SELECT public.fixture_id(n),public.fixture_id(1),'Basketball data correction','team_request',public.fixture_ticket(kind,field),'open',NULL,now()
 FROM (VALUES (33,'teams','logo'),(34,'womens','logo'),(35,'leagues','logo'),(36,'leagues','season'),(37,'womens/leagues','logo'),(38,'teams','season')) q(n,kind,field);
SET LOCAL ROLE authenticated;
DO $logo_season$ DECLARE k text; t uuid; d text; r jsonb; v text; BEGIN
 FOREACH k IN ARRAY ARRAY['teams','womens','leagues'] LOOP
  t:=public.fixture_id(CASE k WHEN 'teams' THEN 33 WHEN 'womens' THEN 34 ELSE 35 END);d:=public.fixture_ticket(k,'logo');
  r:=public.review_directory_team_correction('preview',t,d);
  IF r->>'value' IS NOT NULL THEN RAISE EXCEPTION 'Logo preview expected null'; END IF;
  FOREACH v IN ARRAY ARRAY['https://other.invalid/logo.png','https://league.invalid/logo.svg','https://league.invalid/logo.png?secret=1','https://league.invalid/a/%2e%2e/logo.png','https://league.invalid/a/../logo.png'] LOOP
   BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),NULL,v,true);
    RAISE EXCEPTION 'Unsafe logo accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  END LOOP;
  v:='https://league.invalid/'||k||'.png';
  r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),NULL,v,true);
  IF r->>'value' IS DISTINCT FROM v OR public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Logo readback failed'; END IF;
 END LOOP;
 t:=public.fixture_id(36);d:=public.fixture_ticket('leagues','season');
 BEGIN PERFORM public.review_directory_team_correction('apply',t,d,public.fixture_id(4),NULL,'2024-2026',true);
  RAISE EXCEPTION 'Non-consecutive season accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.review_directory_team_correction('apply',t,d,public.fixture_id(4),NULL,'2026-2027',true);
 IF public.review_directory_team_correction('read',t,d) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Season readback failed'; END IF;
 BEGIN PERFORM public.review_directory_team_correction('preview',public.fixture_id(37),public.fixture_ticket('womens/leagues','logo'));
  RAISE EXCEPTION 'Unsupported field accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.review_directory_team_correction('preview',public.fixture_id(38),public.fixture_ticket('teams','season'));
  RAISE EXCEPTION 'Ambiguous team season accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $logo_season$;
RESET ROLE;
DO $logo_persistence$ BEGIN
 IF (SELECT logo_url FROM public.teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'https://league.invalid/teams.png'
 OR (SELECT logo_url FROM public.womens_teams WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'https://league.invalid/womens.png'
 OR (SELECT logo_url FROM public.leagues WHERE id=public.fixture_id(10)) IS DISTINCT FROM 'https://league.invalid/leagues.png'
 OR (SELECT season FROM public.leagues WHERE id=public.fixture_id(10)) IS DISTINCT FROM '2026-2027'
 OR (SELECT count(*) FROM public.team_league_memberships)<>2
 OR NOT EXISTS(SELECT FROM public.team_league_memberships WHERE season='2024' AND NOT active)
 THEN RAISE EXCEPTION 'Logo scope or historical membership changed'; END IF;
END $logo_persistence$;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_directory_correction_private') IS NOT NULL OR to_regprocedure('public.review_directory_team_correction(text,uuid,text,uuid,text,text,boolean)') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed';END IF;END $$;

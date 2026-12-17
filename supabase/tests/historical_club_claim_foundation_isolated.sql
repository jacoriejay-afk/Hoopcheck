\set ON_ERROR_STOP on
-- Disposable database fixture. No real players, staff, sources, or schedules.
-- Roles are shared by all databases in this disposable CI cluster.
DO $roles$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END
$roles$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA hoopcheck_deletion_private;
GRANT USAGE ON SCHEMA auth,hoopcheck_security TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.uid',true),'')::uuid$$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='yes'$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.mfa',true)='yes'$$;
CREATE FUNCTION hoopcheck_security.is_approved_owner() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid()='10000000-0000-4000-8000-000000000003'$$;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text NOT NULL);
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.teams(id uuid PRIMARY KEY);
CREATE TABLE public.womens_teams(id uuid PRIMARY KEY);
CREATE TABLE public.player_team_season_claims(id uuid PRIMARY KEY,player_id uuid,verification_status text,team_id uuid,womens_team_id uuid,season_start_year smallint,season_end_year smallint,start_date date,end_date date,created_at timestamptz);
GRANT SELECT ON public.profiles TO authenticated;

INSERT INTO public.profiles VALUES
 ('10000000-0000-4000-8000-000000000001','player'),
 ('10000000-0000-4000-8000-000000000002','player'),
 ('10000000-0000-4000-8000-000000000003','admin'),
 ('10000000-0000-4000-8000-000000000004','fan');
INSERT INTO public.admin_roles VALUES ('10000000-0000-4000-8000-000000000003','admin'),('10000000-0000-4000-8000-000000000004','admin');
INSERT INTO public.teams VALUES ('20000000-0000-4000-8000-000000000001');
INSERT INTO public.womens_teams VALUES ('20000000-0000-4000-8000-000000000002');
INSERT INTO public.player_team_season_claims(id,player_id,verification_status) VALUES ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','pending');
\ir ../migrations/20261217085000_historical_club_claim_foundation.sql

BEGIN;
INSERT INTO public.historical_club_seasons (id,team_id,womens_team_id,season_start_year,season_end_year,historical_name,historical_league,historical_country,club_state) VALUES
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',NULL,2021,2022,'Men fixture','League fixture','Portugal','active'),
 ('30000000-0000-4000-8000-000000000002',NULL,'20000000-0000-4000-8000-000000000002',2021,2022,'Women fixture','League fixture','Portugal','active');
INSERT INTO public.historical_club_provenance(snapshot_id,verified_by,source_reference) SELECT id,'10000000-0000-4000-8000-000000000003','Synthetic archive receipt' FROM public.historical_club_seasons;
COMMIT;
SET ROLE authenticated;
SET fixture.uid='10000000-0000-4000-8000-000000000001';SET fixture.active='yes';SET fixture.mfa='yes';
INSERT INTO public.historical_club_requests(player_id,historical_name,country,league_name,basketball_type,season_start_year,season_end_year)
 VALUES ('10000000-0000-4000-8000-000000000001','Former club','Portugal','League fixture','womens',2021,2022);
DO $t$ BEGIN
 IF (SELECT count(*) FROM public.historical_club_requests WHERE status='pending')<>1 THEN RAISE EXCEPTION 'Could not read own pending request'; END IF;
 IF has_table_privilege('authenticated','public.historical_club_provenance','SELECT') THEN RAISE EXCEPTION 'Provenance exposed'; END IF;
 BEGIN
  INSERT INTO public.historical_club_requests(player_id,historical_name,country,league_name,basketball_type,season_start_year,season_end_year)
   VALUES ('10000000-0000-4000-8000-000000000001',' former CLUB ','portugal','League fixture','womens',2021,2022);
  RAISE EXCEPTION 'Duplicate admitted'; EXCEPTION WHEN unique_violation THEN NULL;
 END;
 BEGIN PERFORM public.owner_list_historical_club_requests(); RAISE EXCEPTION 'Player saw owner queue'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SET fixture.mfa='no';
DO $t$ BEGIN
 IF EXISTS(SELECT FROM public.historical_club_requests) THEN RAISE EXCEPTION 'Read without required MFA'; END IF;
END $t$;
SET fixture.mfa='yes';SET fixture.uid='10000000-0000-4000-8000-000000000002';
DO $t$ BEGIN
 IF EXISTS(SELECT FROM public.historical_club_requests) THEN RAISE EXCEPTION 'Other players can see private intake'; END IF;
END $t$;
SET fixture.uid='10000000-0000-4000-8000-000000000004';
DO $t$ BEGIN
 BEGIN PERFORM public.owner_list_historical_club_requests(); RAISE EXCEPTION 'Non-owner staff saw owner queue'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SET fixture.uid='10000000-0000-4000-8000-000000000003';
DO $t$ DECLARE request_id uuid; BEGIN
 SELECT id INTO STRICT request_id FROM public.owner_list_historical_club_requests();
 IF public.decide_historical_club_request(request_id,'resolved','30000000-0000-4000-8000-000000000001') IS NOT NULL THEN RAISE EXCEPTION 'Cross-directory resolution'; END IF;
 IF public.decide_historical_club_request(request_id,'resolved','30000000-0000-4000-8000-000000000002') IS DISTINCT FROM 'resolved' THEN RAISE EXCEPTION 'Expected resolved decision'; END IF;
 IF public.decide_historical_club_request(request_id,'rejected',NULL) IS NOT NULL THEN RAISE EXCEPTION 'Terminal decision overwritten'; END IF;
END $t$;
SET fixture.uid='10000000-0000-4000-8000-000000000001';
DO $t$ BEGIN
 IF (SELECT status FROM public.historical_club_requests) IS DISTINCT FROM 'resolved' THEN RAISE EXCEPTION 'Player cannot see the authoritative status'; END IF;
END $t$;
RESET ROLE;
DO $t$ BEGIN
 IF (SELECT verification_status FROM public.player_team_season_claims) IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Directory resolution approved a player claim'; END IF;
END $t$;
CREATE SCHEMA hoopcheck_export_private;
\ir ../candidates/account_export_historical_career_projection_review_only.sql
INSERT INTO public.player_team_season_claims(id,player_id,verification_status) VALUES ('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','pending');
DO $t$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.historical_career_owned('10000000-0000-4000-8000-000000000001'))<>2 THEN
   RAISE EXCEPTION 'Owner-only career export projection is incomplete or includes another player'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_export_private.historical_career_owned('10000000-0000-4000-8000-000000000001') e
    WHERE e.payload ?| ARRAY['source_reference','verified_by','player_id']) THEN RAISE EXCEPTION 'Private provenance leaked to export'; END IF;
 IF has_function_privilege('authenticated','hoopcheck_export_private.historical_career_owned(uuid)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_export_private.historical_career_owned(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Export projection granted outside private worker context'; END IF;
END $t$;
DELETE FROM public.profiles WHERE id IN ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003');
DO $t$ BEGIN
 IF EXISTS(SELECT FROM public.historical_club_requests) THEN RAISE EXCEPTION 'Private intake survived account erasure'; END IF;
 IF (SELECT count(*) FROM public.historical_club_provenance WHERE verified_by IS NULL)<>2
 THEN RAISE EXCEPTION 'Erasure lost or retained the provenance reviewer identifier'; END IF;
END $t$;
\ir ../candidates/historical_club_claim_access_rollback_review_only.sql
DO $t$ BEGIN
 IF has_any_column_privilege('authenticated','public.historical_club_requests','INSERT')
 OR has_function_privilege('authenticated','public.owner_list_historical_club_requests(integer)','EXECUTE')
 OR (SELECT count(*) FROM public.historical_club_seasons)<>2 THEN RAISE EXCEPTION 'Rollback failed access-only invariant'; END IF;
END $t$;
SELECT 'PASS: historical career intake, exact review, erasure and access rollback';

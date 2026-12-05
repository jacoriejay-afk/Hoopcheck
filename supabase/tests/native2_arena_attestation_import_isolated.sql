\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_arena_import_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Only disposable Arena import fixture permitted';END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;
END $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,moderation_status text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE public.fan_live_games(id uuid PRIMARY KEY,scheduled_at timestamptz,started_at timestamptz,ends_at timestamptz);
CREATE TABLE public.native2_arena_game_venues(game_id uuid PRIMARY KEY,venue_id uuid,enabled boolean);
CREATE TABLE public.native2_arena_attestation_issuers(id uuid PRIMARY KEY,venue_id uuid,enabled boolean);
CREATE TABLE public.native2_arena_checkins(id uuid PRIMARY KEY,user_id uuid,game_id uuid,venue_id uuid,status text,checked_in_at timestamptz,consent_recorded_at timestamptz);
CREATE TABLE public.native2_arena_attestations(id uuid PRIMARY KEY,issuer_id uuid,user_id uuid,game_id uuid,venue_id uuid,event_digest text,observed_at timestamptz,UNIQUE(issuer_id,event_digest));
\ir ../candidates/native2_arena_attestation_import_review_only.sql
DO $$ BEGIN
 IF has_function_privilege('service_role','public.import_native2_arena_attestation(uuid,uuid,uuid,uuid,uuid,text,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.import_native2_arena_attestation(uuid,uuid,uuid,uuid,uuid,text,timestamptz)','EXECUTE')
 OR has_function_privilege('anon','public.import_native2_arena_attestation(uuid,uuid,uuid,uuid,uuid,text,timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'Import ACL regression';END IF;
END $$;
DO $test$
DECLARE owner uuid:=gen_random_uuid(); game uuid:=gen_random_uuid(); venue uuid:=gen_random_uuid(); issuer uuid:=gen_random_uuid(); evidence uuid:=gen_random_uuid(); observed timestamptz:=clock_timestamp()-interval '1 minute'; hash text:=repeat('a',64);
BEGIN
 INSERT INTO public.profiles VALUES(owner,'player','normal');
 INSERT INTO public.fan_live_games VALUES(game,observed,NULL,NULL);
 INSERT INTO public.native2_arena_game_venues VALUES(game,venue,true);
 INSERT INTO public.native2_arena_attestation_issuers VALUES(issuer,venue,false);
 INSERT INTO public.native2_arena_checkins VALUES(gen_random_uuid(),owner,game,venue,'pending',observed,observed);
 IF public.import_native2_arena_attestation(evidence,issuer,owner,game,venue,hash,observed) THEN RAISE EXCEPTION 'Disabled issuer allowed';END IF;
 UPDATE public.native2_arena_attestation_issuers SET enabled=true;
 IF public.import_native2_arena_attestation(evidence,issuer,owner,game,gen_random_uuid(),hash,observed)
 OR public.import_native2_arena_attestation(evidence,issuer,owner,game,venue,hash,observed-interval '2 hours')
 THEN RAISE EXCEPTION 'Mismatched evidence allowed';END IF;
 INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(owner);
 IF public.import_native2_arena_attestation(evidence,issuer,owner,game,venue,hash,observed) THEN RAISE EXCEPTION 'Frozen owner allowed';END IF;
 DELETE FROM hoopcheck_deletion_private.frozen_accounts;
 IF NOT public.import_native2_arena_attestation(evidence,issuer,owner,game,venue,hash,observed)
 THEN RAISE EXCEPTION 'Eligible evidence denied';END IF;
 IF public.import_native2_arena_attestation(evidence,issuer,owner,game,venue,hash,observed)
 OR public.import_native2_arena_attestation(gen_random_uuid(),issuer,owner,game,venue,repeat('b',64),observed)
 THEN RAISE EXCEPTION 'Evidence replay allowed';END IF;
 IF (SELECT count(*) FROM public.native2_arena_attestations)<>1
 OR EXISTS(SELECT FROM public.native2_arena_checkins WHERE status<>'pending')
 THEN RAISE EXCEPTION 'Evidence did not remain pending';END IF;
END $test$;
ROLLBACK;
DO $$ BEGIN IF to_regprocedure('public.import_native2_arena_attestation(uuid,uuid,uuid,uuid,uuid,text,timestamptz)') IS NOT NULL THEN RAISE EXCEPTION 'Import rollback incomplete';END IF;END $$;

\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'reel_fixture' THEN RAISE EXCEPTION 'Synthetic fixture required'; END IF; END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE SCHEMA hoopcheck_reel_submission_private;
CREATE TABLE hoopcheck_reel_submission_private.config(singleton boolean,enabled boolean,worker_enabled boolean,review_enabled boolean,publication_enabled boolean,cleanup_enabled boolean,lifetime_budget int,lifetime_used int);
INSERT INTO hoopcheck_reel_submission_private.config VALUES(true,false,false,false,false,false,0,0);
CREATE TABLE hoopcheck_reel_submission_private.requests(post_id uuid PRIMARY KEY,owner_id uuid NOT NULL);
INSERT INTO auth.users VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
\ir ../candidates/reel_production_intake_fence_review_only.sql
DO $$ BEGIN
 BEGIN INSERT INTO hoopcheck_reel_submission_private.requests VALUES(gen_random_uuid(),'11111111-1111-4111-8111-111111111111'); RAISE EXCEPTION 'Default allowed intake'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
UPDATE hoopcheck_reel_submission_private.owner_pilot_intake SET enabled=true,owner_id='11111111-1111-4111-8111-111111111111';
DO $$ BEGIN
 BEGIN INSERT INTO hoopcheck_reel_submission_private.requests VALUES(gen_random_uuid(),'22222222-2222-4222-8222-222222222222'); RAISE EXCEPTION 'Non-owner allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
BEGIN;
INSERT INTO hoopcheck_reel_submission_private.requests VALUES(gen_random_uuid(),'11111111-1111-4111-8111-111111111111');
ROLLBACK;
DO $$ BEGIN IF (SELECT accepted_count FROM hoopcheck_reel_submission_private.owner_pilot_intake)<>0 THEN RAISE EXCEPTION 'Aborted request charged'; END IF; END $$;
INSERT INTO hoopcheck_reel_submission_private.requests SELECT gen_random_uuid(),'11111111-1111-4111-8111-111111111111' FROM generate_series(1,10);
DELETE FROM hoopcheck_reel_submission_private.requests;
DO $$ BEGIN
 BEGIN INSERT INTO hoopcheck_reel_submission_private.requests VALUES(gen_random_uuid(),'11111111-1111-4111-8111-111111111111'); RAISE EXCEPTION 'Global cap bypassed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT accepted_count FROM hoopcheck_reel_submission_private.owner_pilot_intake)<>10 THEN RAISE EXCEPTION 'Counter reset'; END IF;
END $$;
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN UPDATE hoopcheck_reel_submission_private.owner_pilot_intake SET accepted_count=0; RAISE EXCEPTION 'Client reset allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111';
DO $$ BEGIN IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE owner_id IS NOT NULL) THEN RAISE EXCEPTION 'Pilot owner survived auth deletion'; END IF; END $$;

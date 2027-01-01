// Generates a disposable PostgreSQL fixture from the actual V10 binding predicate.
import {readFileSync} from "node:fs";
const sql=readFileSync(new URL("../../supabase/candidates/account_export_v10_signed_qualification_review_only.sql",import.meta.url),"utf8");
const start=sql.indexOf("OR EXISTS(SELECT FROM (VALUES(p_owner,p_owner_session,'owner')");
const end=sql.indexOf("\n  THEN RAISE EXCEPTION 'Exact signed synthetic actors held'",start);
if(start<0||end<0)throw Error("Missing binding predicate");
const declarations=sql.slice(sql.indexOf("DECLARE p hoopcheck_v10_qualification_private"),sql.indexOf("\nBEGIN",sql.indexOf("DECLARE p hoopcheck_v10_qualification_private")));
if(/\bfixture_actor\s+record\b/i.test(declarations))throw Error("Binding alias shadowed");
const predicate=sql.slice(start+3,end).replaceAll("auth.users","pg_temp.fixture_users").replaceAll("auth.sessions","pg_temp.fixture_sessions");
process.stdout.write(`
BEGIN;
CREATE TEMP TABLE fixture_users(id uuid,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb,role text,is_anonymous boolean);
CREATE TEMP TABLE fixture_sessions(id uuid,user_id uuid,aal text,not_after timestamptz,oauth_client_id uuid);
DO $fixture$
DECLARE p record; p_owner uuid := '11111111-1111-4111-8111-111111111111';
 p_observer uuid := '22222222-2222-4222-8222-222222222222';
 p_owner_session uuid := '33333333-3333-4333-8333-333333333333';
 p_observer_session uuid := '44444444-4444-4444-8444-444444444444';
BEGIN
 SELECT '55555555-5555-4555-8555-555555555555'::uuid AS id INTO p;
 INSERT INTO pg_temp.fixture_users VALUES
 (p_owner,'export-v10-'||p.id::text||'-owner@example.invalid',now(),jsonb_build_object('hc_v10_fixture_permit',p.id::text,'hc_v10_fixture_slot','owner'),'authenticated',false),
 (p_observer,'export-v10-'||p.id::text||'-observer@example.invalid',now(),jsonb_build_object('hc_v10_fixture_permit',p.id::text,'hc_v10_fixture_slot','observer'),'authenticated',false);
 INSERT INTO pg_temp.fixture_sessions VALUES (p_owner_session,p_owner,'aal2',NULL,NULL),(p_observer_session,p_observer,'aal2',NULL,NULL);
 IF ${predicate} THEN RAISE EXCEPTION 'Valid synthetic binding rejected'; END IF;
 UPDATE pg_temp.fixture_sessions SET aal='aal1' WHERE id=p_owner_session;
 IF NOT ${predicate} THEN RAISE EXCEPTION 'Unverified synthetic binding accepted'; END IF;
END $fixture$;
ROLLBACK;
`);

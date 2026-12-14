\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_provider_absence_fixture' OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Disposable fixture only'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoopcheck_apple_private;
CREATE SCHEMA hoopcheck_reel_submission_private;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT current_setting('request.jwt.claims',true)::jsonb$$;
CREATE FUNCTION public.verify_approved_deletion_exports_absent(uuid,uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid,policy_version text,fence uuid,next_step integer);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid,owner_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_receipts(request_id uuid,step_number integer,receipt text);
CREATE TABLE hoopcheck_deletion_private.reel_erasure_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.apple_revocation_receipts(request_id uuid);
CREATE TABLE hoopcheck_apple_private.authorization_vault(owner_id uuid);
CREATE TABLE hoopcheck_reel_submission_private.work(owner_id uuid);
CREATE TABLE hoopcheck_reel_submission_private.requests(owner_id uuid);
CREATE TABLE hoopcheck_reel_submission_private.reviews(reviewer_id uuid,revoked_by uuid);
CREATE TABLE hoopcheck_reel_submission_private.approved_sources(post_id uuid);
CREATE TABLE public.feed_posts(id uuid,author_id uuid);
CREATE FUNCTION public.assert_account_deletion_worker(uuid,uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION public.fixture_id(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
INSERT INTO public.account_deletion_requests VALUES(public.fixture_id(1),public.fixture_id(2));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fixture_id(1),'fixture',public.fixture_id(3),9);
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(1),public.fixture_id(2));
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),6,'apple_revocations_verified');
INSERT INTO hoopcheck_deletion_private.reel_erasure_receipts VALUES(public.fixture_id(1),'fixture');
INSERT INTO hoopcheck_apple_private.authorization_vault VALUES(public.fixture_id(4));
INSERT INTO hoopcheck_reel_submission_private.requests VALUES(public.fixture_id(4));
\ir ../candidates/appstore_deletion_provider_absence_review_only.sql
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)','EXECUTE')
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM true
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'wrong') IS DISTINCT FROM false
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(4),public.fixture_id(3),'fixture') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Provider catalog context not fenced'; END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10;
INSERT INTO hoopcheck_apple_private.authorization_vault VALUES(public.fixture_id(2));
SET ROLE service_role;
DO $$ BEGIN
 IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Late Apple authorization not detected'; END IF;
END $$;
RESET ROLE;
DELETE FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=public.fixture_id(2);
INSERT INTO hoopcheck_reel_submission_private.work VALUES(public.fixture_id(2));
SET ROLE service_role;
DO $$ BEGIN
 IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Late Reel item not detected'; END IF;
END $$;
RESET ROLE;
\ir ../candidates/appstore_deletion_provider_absence_rollback_review_only.sql
DO $$ BEGIN
 IF to_regprocedure('public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=public.fixture_id(4))
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(4))
 THEN RAISE EXCEPTION 'Rollback changed provider data or exposed proof'; END IF;
END $$;
\echo PASS: provider catalog known scope, wrong owner/policy denial, late Apple/Reel records held and read-only rollback

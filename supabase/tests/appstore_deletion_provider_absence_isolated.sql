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
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid,policy_version text,fence uuid,next_step integer,lease_until timestamptz);
CREATE TABLE hoopcheck_deletion_private.worker_config(singleton boolean,worker_enabled boolean,policy_version text);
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
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.assert_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
select exists(select 1 from hoopcheck_deletion_private.worker_state w join public.account_deletion_requests r on r.id=w.request_id
 join hoopcheck_deletion_private.worker_config c on c.singleton and c.worker_enabled and c.policy_version=w.policy_version
 where w.request_id=p_request and r.user_id=p_owner and r.status='processing' and w.fence=p_fence and w.lease_until>pg_catalog.clock_timestamp()
 and (select count(*) from hoopcheck_deletion_private.worker_receipts v where v.request_id=w.request_id)=w.next_step-1
 and not exists(select 1 from hoopcheck_deletion_private.worker_receipts v where v.request_id=w.request_id and v.step_number>=w.next_step))
$function$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.assert_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
select hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence)
$function$;
REVOKE ALL ON FUNCTION public.assert_account_deletion_worker(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.assert_account_deletion_worker(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.fixture_id(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
INSERT INTO public.account_deletion_requests VALUES(public.fixture_id(1),public.fixture_id(2),'processing');
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fixture_id(1),'fixture',public.fixture_id(3),7,clock_timestamp()+interval '30 minutes');
INSERT INTO hoopcheck_deletion_private.worker_config VALUES(true,true,'fixture');
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(1),public.fixture_id(2));
INSERT INTO hoopcheck_deletion_private.worker_receipts SELECT public.fixture_id(1),i,'step_'||i::text FROM generate_series(1,5) i;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),6,'apple_revocations_verified');
INSERT INTO hoopcheck_deletion_private.reel_erasure_receipts VALUES(public.fixture_id(1),'fixture');
INSERT INTO hoopcheck_apple_private.authorization_vault VALUES(public.fixture_id(4));
INSERT INTO hoopcheck_reel_submission_private.requests VALUES(public.fixture_id(4));
-- Reproduce the installed Test defect exactly and exercise the hash-pinned review.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(p_request uuid, p_owner uuid, p_fence uuid, p_policy text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
RETURN coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=w.request_id AND f.owner_id=p_owner
JOIN hoopcheck_deletion_private.reel_erasure_receipts c ON c.request_id=w.request_id AND c.policy_version=w.policy_version
JOIN hoopcheck_deletion_private.worker_receipts r ON r.request_id=w.request_id AND r.step_number=6 AND r.receipt='apple_revocations_verified'
WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step IN (9,10))
AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=p_owner OR revoked_by=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources a JOIN public.feed_posts p ON p.id=a.post_id WHERE p.author_id=p_owner);
END $function$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.verify_approved_deletion_provider_catalog_absent(p_request uuid, p_owner uuid, p_fence uuid, p_policy text)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
SELECT hoopcheck_deletion_private.verify_provider_catalog_erasure(p_request,p_owner,p_fence,p_policy)
$function$;
REVOKE ALL ON FUNCTION public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text) TO service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $test$ BEGIN
 IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) THEN RAISE EXCEPTION 'Fixture lease not valid'; END IF;
 BEGIN
  PERFORM public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture');
  RAISE EXCEPTION 'Expected installed duplicate_alias';
 EXCEPTION WHEN duplicate_alias THEN NULL;
 END;
END $test$;
RESET ROLE;
\ir ../candidates/appstore_deletion_provider_absence_step7_repair_review_only.sql
DO $$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text)'::regprocedure)<>'9dafd2a080574e93c0fb842999fe2f33'
 THEN RAISE EXCEPTION 'Review correction must roll back exactly'; END IF;
END $$;
\ir ../candidates/appstore_deletion_provider_absence_rollback_review_only.sql
\ir ../candidates/appstore_deletion_provider_absence_review_only.sql
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM true
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'wrong') IS DISTINCT FROM false
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(4),public.fixture_id(3),'fixture') IS DISTINCT FROM false
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(4),'fixture') IS DISTINCT FROM false
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(4),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false
 OR has_function_privilege('authenticated','public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Step 7 admission/owner/fence/policy/ACL not preserved'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=8;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),7,'step_7');
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Step 8 must be denied even with a valid lease'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=9;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),8,'step_8');
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Step 9 must remain admitted'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),9,'step_9');
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Step 10 must remain admitted'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=11;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),10,'step_10');
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Step 11 must remain denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_deletion_private.worker_receipts WHERE step_number>6;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=7,lease_until=clock_timestamp()-interval '1 second';
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Expired lease not denied'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()+interval '30 minutes';
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false;
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Disabled worker not denied'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true;
UPDATE hoopcheck_deletion_private.worker_receipts SET receipt='wrong' WHERE step_number=6;
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Missing exact Apple checkpoint not denied'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_receipts SET receipt='apple_revocations_verified' WHERE step_number=6;
UPDATE hoopcheck_deletion_private.reel_erasure_receipts SET policy_version='wrong';
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Wrong Reel receipt policy not denied'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_receipts SET policy_version='fixture';
DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id=public.fixture_id(1);
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Missing frozen owner not denied'; END IF; END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(1),public.fixture_id(2));
SELECT set_config('request.jwt.claims','{"role":"authenticated"}',false);
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Non-service JWT not denied'; END IF; END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
INSERT INTO hoopcheck_apple_private.authorization_vault(owner_id) VALUES(public.fixture_id(2));
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late Apple vault not denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=public.fixture_id(2);
INSERT INTO hoopcheck_deletion_private.apple_revocation_receipts(request_id) VALUES(public.fixture_id(1));
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late Apple receipt not denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=public.fixture_id(1);
INSERT INTO hoopcheck_reel_submission_private.work(owner_id) VALUES(public.fixture_id(2));
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late Reel work not denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.work WHERE owner_id=public.fixture_id(2);
INSERT INTO hoopcheck_reel_submission_private.requests(owner_id) VALUES(public.fixture_id(2));
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late Reel request not denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(2);
INSERT INTO hoopcheck_reel_submission_private.reviews(reviewer_id,revoked_by) VALUES(public.fixture_id(2),NULL);
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late reviewer not denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=public.fixture_id(2);
INSERT INTO hoopcheck_reel_submission_private.reviews(reviewer_id,revoked_by) VALUES(NULL,public.fixture_id(2));
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late revoker not denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.reviews WHERE revoked_by=public.fixture_id(2);
INSERT INTO public.feed_posts VALUES(public.fixture_id(9),public.fixture_id(2));
INSERT INTO hoopcheck_reel_submission_private.approved_sources VALUES(public.fixture_id(9));
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late approved source not denied'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=public.fixture_id(9);
DELETE FROM public.feed_posts WHERE id=public.fixture_id(9);
SET ROLE service_role;
DO $$ BEGIN IF public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Same exact Step 7 proof no longer admitted'; END IF; END $$;
RESET ROLE;
\ir ../candidates/appstore_deletion_provider_absence_rollback_review_only.sql
DO $$ BEGIN
 IF to_regprocedure('public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=public.fixture_id(4))
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(4))
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=public.fixture_id(1))<>6
 THEN RAISE EXCEPTION 'Rollback changed provider data, checkpoint receipts, or exposed proof'; END IF;
END $$;
\echo PASS: exact installed duplicate alias reproduced, pinned repair rollback, Steps 7/9/10 only, real lease and owner/fence/role/policy/receipts/absence, unrelated survivors

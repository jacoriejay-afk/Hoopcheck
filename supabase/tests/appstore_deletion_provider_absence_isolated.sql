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
CREATE TABLE hoopcheck_deletion_private.apple_revocation_receipts(request_id uuid);
CREATE TABLE hoopcheck_apple_private.authorization_vault(owner_id uuid);
CREATE TABLE hoopcheck_reel_submission_private.work(owner_id uuid NOT NULL,post_id uuid PRIMARY KEY,state text NOT NULL,upload_id text,asset_id text,moderation_id text);
CREATE TABLE hoopcheck_reel_submission_private.cleanup(post_id uuid PRIMARY KEY,state text NOT NULL,confirmed_at timestamptz);
CREATE TABLE hoopcheck_reel_submission_private.requests(owner_id uuid NOT NULL,post_id uuid PRIMARY KEY,state text NOT NULL,withdrawn_at timestamptz);
CREATE TABLE hoopcheck_reel_submission_private.reviews(post_id uuid PRIMARY KEY,reviewer_id uuid,revoked_by uuid);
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
-- Load the actual Reel phase gate, prepare/scrub RPCs, helper and checkpoint
-- trigger; never stub or pre-seed the Step 8 scrub receipt for a Step 7 success.
\ir ../candidates/hoopreels_account_erasure_review_only.sql
INSERT INTO public.account_deletion_requests VALUES(public.fixture_id(1),public.fixture_id(2),'processing');
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fixture_id(1),'fixture',public.fixture_id(3),7,clock_timestamp()+interval '30 minutes');
INSERT INTO hoopcheck_deletion_private.worker_config VALUES(true,true,'fixture');
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(1),public.fixture_id(2));
INSERT INTO hoopcheck_deletion_private.worker_receipts SELECT public.fixture_id(1),i,'step_'||i::text FROM generate_series(1,5) i;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),6,'apple_revocations_verified');
INSERT INTO hoopcheck_apple_private.authorization_vault VALUES(public.fixture_id(4));
INSERT INTO public.feed_posts VALUES(public.fixture_id(5),public.fixture_id(2)), (public.fixture_id(6),public.fixture_id(4)), (public.fixture_id(7),public.fixture_id(2));
INSERT INTO hoopcheck_reel_submission_private.work VALUES
 (public.fixture_id(2),public.fixture_id(5),'ready',NULL,'owner-provider-asset',NULL),
 (public.fixture_id(2),public.fixture_id(7),'claimed',NULL,NULL,NULL),
 (public.fixture_id(4),public.fixture_id(6),'ready',NULL,'unrelated-provider-asset',NULL);
INSERT INTO hoopcheck_reel_submission_private.requests VALUES
 (public.fixture_id(2),public.fixture_id(5),'pending_review',NULL),
 (public.fixture_id(4),public.fixture_id(6),'pending_review',NULL);
INSERT INTO hoopcheck_reel_submission_private.reviews VALUES
 (public.fixture_id(5),public.fixture_id(4),NULL),
 (public.fixture_id(6),public.fixture_id(2),public.fixture_id(2));
INSERT INTO hoopcheck_reel_submission_private.approved_sources VALUES(public.fixture_id(5)),(public.fixture_id(6));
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
-- Use the exact reviewed proof and actual phased RPCs, with a disposable
-- simulated provider receipt (no network). First confirm every prerequisite
-- and the original worker's real legal/retention schedule.
CREATE FUNCTION public.fixture_provider_proof() RETURNS boolean LANGUAGE sql AS $$
 SELECT public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'fixture')
$$;
SET ROLE service_role;
DO $$ BEGIN
 IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3))
 OR public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Missing approval must deny proof'; END IF;
 BEGIN
  PERFORM public.prepare_approved_deletion_reels(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3));
  RAISE EXCEPTION 'Missing legal approval unexpectedly admitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.reel_erasure_approvals VALUES(public.fixture_id(1),'fixture',false,false);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Legal hold must deny Step 7'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_approvals SET legal_hold_cleared=true;
SET ROLE service_role;
DO $$ BEGIN
 IF public.prepare_approved_deletion_reels(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3))->>'provider_cleanup_required' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Real prepare must observe unresolved owner asset'; END IF;
 IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Unresolved provider media must deny Step 7'; END IF;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_reel_submission_private.cleanup VALUES(public.fixture_id(5),'claimed',NULL);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Claimed provider effect must not count as confirmed'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.cleanup SET state='confirmed',confirmed_at=NULL WHERE post_id=public.fixture_id(5);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Missing provider confirmation timestamp must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.cleanup SET confirmed_at=clock_timestamp() WHERE post_id=public.fixture_id(5);
-- Provider absence is now supported by real staged proof while relational
-- work, withdrawn request, reviews and sources remain for Step 8.
DO $$ BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.reel_erasure_receipts WHERE request_id=public.fixture_id(1))
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=public.fixture_id(2))
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(2) AND state='withdrawn')
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE revoked_by=public.fixture_id(2))
 THEN RAISE EXCEPTION 'Fixture must faithfully preserve unfinished Step 8 relations'; END IF;
END $$;
SET ROLE service_role;
DO $$ BEGIN
 IF public.prepare_approved_deletion_reels(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3))->>'provider_cleanup_required' IS DISTINCT FROM 'false'
 OR public.fixture_provider_proof() IS DISTINCT FROM true
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3),'wrong') IS DISTINCT FROM false
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(4),public.fixture_id(3),'fixture') IS DISTINCT FROM false
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(1),public.fixture_id(2),public.fixture_id(4),'fixture') IS DISTINCT FROM false
 OR public.verify_approved_deletion_provider_catalog_absent(public.fixture_id(4),public.fixture_id(2),public.fixture_id(3),'fixture') IS DISTINCT FROM false
 OR has_function_privilege('authenticated','public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Step 7 proof or binding is incorrect'; END IF;
 BEGIN
  PERFORM public.scrub_approved_deletion_reels(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3));
  RAISE EXCEPTION 'Scrub must not be admitted at Step 7';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.requests SET state='pending_review' WHERE owner_id=public.fixture_id(2);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late unwithdrawn request must deny Step 7'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.requests SET state='withdrawn' WHERE owner_id=public.fixture_id(2);
UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()-interval '1 second';
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Expired lease must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()+interval '30 minutes';
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false;
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Disabled worker must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true;
UPDATE hoopcheck_deletion_private.worker_receipts SET receipt='wrong' WHERE step_number=6;
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Wrong Apple checkpoint must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_receipts SET receipt='apple_revocations_verified' WHERE step_number=6;
DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id=public.fixture_id(1);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Missing frozen owner must deny'; END IF; END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(1),public.fixture_id(2));
UPDATE hoopcheck_deletion_private.reel_erasure_approvals SET policy_version='wrong';
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Wrong Reel approval policy must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_approvals SET policy_version='fixture';
SELECT set_config('request.jwt.claims','{"role":"authenticated"}',false);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Wrong JWT role must deny'; END IF; END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
INSERT INTO hoopcheck_apple_private.authorization_vault VALUES(public.fixture_id(2));
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late Apple vault must deny'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=public.fixture_id(2);
INSERT INTO hoopcheck_deletion_private.apple_revocation_receipts VALUES(public.fixture_id(1));
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late Apple receipt must deny'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=public.fixture_id(1);
-- Advance only after the Step 7 proof and the real Reel checkpoint trigger.
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Clean Step 7 denied'; END IF; END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),7,'approved_storage_and_provider_media_absent');
UPDATE hoopcheck_deletion_private.worker_state SET next_step=8;
SET ROLE service_role;
DO $$ BEGIN
 IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3))
 OR public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Step 8 not forbidden even with real lease'; END IF;
 BEGIN
  PERFORM public.scrub_approved_deletion_reels(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3));
  RAISE EXCEPTION 'Step 8 scrub bypassed provider retention approval';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_approvals SET provider_retention_cleared=true;
SET ROLE service_role;
DO $$ BEGIN
 IF public.scrub_approved_deletion_reels(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3))->>'removed_jobs' IS DISTINCT FROM '2'
 OR public.scrub_approved_deletion_reels(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3))->>'removed_jobs' IS DISTINCT FROM '2'
 THEN RAISE EXCEPTION 'Real Step 8 scrub and idempotent receipt failed'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.reel_erasure_receipts WHERE request_id=public.fixture_id(1) AND policy_version='fixture' AND removed_jobs=2) THEN RAISE EXCEPTION 'Real Step 8 receipt missing'; END IF; END $$;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),8,'approved_data_erased_or_anonymized');
UPDATE hoopcheck_deletion_private.worker_state SET next_step=9;
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3))
 OR public.fixture_provider_proof() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Post-scrub Step 9 must be admitted'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_receipts SET policy_version='wrong';
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Wrong Step 8 receipt policy must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_receipts SET policy_version='fixture';
INSERT INTO hoopcheck_reel_submission_private.work VALUES(public.fixture_id(2),public.fixture_id(7),'claimed',NULL,NULL,NULL);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late work, even never-uploaded, must deny Step 9'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.work WHERE owner_id=public.fixture_id(2);
INSERT INTO hoopcheck_reel_submission_private.requests VALUES(public.fixture_id(2),public.fixture_id(7),'withdrawn',clock_timestamp());
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late request, even withdrawn, must deny Step 9'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(2);
UPDATE hoopcheck_reel_submission_private.reviews SET reviewer_id=public.fixture_id(2) WHERE post_id=public.fixture_id(6);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late reviewer must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.reviews SET reviewer_id=NULL,revoked_by=public.fixture_id(2) WHERE post_id=public.fixture_id(6);
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late revoker must deny'; END IF; END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.reviews SET revoked_by=NULL WHERE post_id=public.fixture_id(6);
INSERT INTO hoopcheck_reel_submission_private.approved_sources VALUES(public.fixture_id(5));
SET ROLE service_role;
DO $$ BEGIN IF public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Late approved source must deny'; END IF; END $$;
RESET ROLE;
DELETE FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=public.fixture_id(5);
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),9,'step_9');
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10;
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.fixture_provider_proof() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Step 10 must remain admitted'; END IF; END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(1),10,'step_10');
UPDATE hoopcheck_deletion_private.worker_state SET next_step=11;
SET ROLE service_role;
DO $$ BEGIN IF NOT public.assert_account_deletion_worker(public.fixture_id(1),public.fixture_id(2),public.fixture_id(3)) OR public.fixture_provider_proof() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Step 11 must remain denied'; END IF; END $$;
RESET ROLE;
DROP FUNCTION public.fixture_provider_proof();
\ir ../candidates/appstore_deletion_provider_absence_rollback_review_only.sql
DO $$ BEGIN
 IF to_regprocedure('public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=public.fixture_id(4))
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(4) AND state='pending_review')
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=public.fixture_id(4) AND asset_id='unrelated-provider-asset')
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=public.fixture_id(6))
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE post_id=public.fixture_id(6) AND reviewer_id IS NULL AND revoked_by IS NULL)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=public.fixture_id(1))<>10
 THEN RAISE EXCEPTION 'Proof rollback changed unrelated owners, checkpoint receipts or exposed proof'; END IF;
END $$;
\echo PASS: exact duplicate alias reproduced and pinned rollback; real Reel prepare, provider proof, Step 7 checkpoint, Step 8 scrub/receipt, full Step 9/10 proof, strict denial and unrelated survivors

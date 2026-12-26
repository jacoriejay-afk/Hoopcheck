-- ISOLATED REVIEW ONLY. Do not execute in production or while a worker is active.
-- Exact pre-image is the observed isolated Test function with duplicate receipt/request alias.
-- Rehearse only, then separately authorize reviewed installation from the same exact catalog.
-- Step 7 removes remaining media and needs this proof before its checkpoint; Step 9/10 also
-- consume it. Preserve every actor/owner/lease/fence/policy/receipt/absence/ACL condition.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$
DECLARE x record;
BEGIN
 FOR x IN SELECT * FROM (VALUES
  ('hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text)', '9dafd2a080574e93c0fb842999fe2f33', true),
  ('public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)', '595e16c465ecc7603056353351a30725', false),
  ('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)', 'd7f86e9e4d6240bee08ccc56ad319d8d', true),
  ('public.assert_account_deletion_worker(uuid,uuid,uuid)', '1a4af172611feb3ea11e8bd2547100de', false)
 ) AS v(signature,expected_md5,definer)
 LOOP
  IF NOT EXISTS(SELECT FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure(x.signature)
     AND pg_catalog.md5(p.prosrc)=x.expected_md5
     AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
     AND p.prosecdef=x.definer AND p.provolatile='v'
     AND p.prorettype='boolean'::pg_catalog.regtype
     AND p.proconfig=ARRAY['search_path=""']
     AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
  THEN RAISE EXCEPTION 'Provider proof exact catalog held: %',x.signature; END IF;
 END LOOP;
END $guard$;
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
JOIN hoopcheck_deletion_private.worker_receipts a ON a.request_id=w.request_id AND a.step_number=6 AND a.receipt='apple_revocations_verified'
WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step IN (7,9,10))
AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=p_owner OR revoked_by=p_owner)
AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources a JOIN public.feed_posts p ON p.id=a.post_id WHERE p.author_id=p_owner);
END $function$;
DO $guard$
DECLARE x record;
BEGIN
 FOR x IN SELECT * FROM (VALUES
  ('hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text)', '90e38a683d0af0a868f8daefb6380a17', true),
  ('public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text)', '595e16c465ecc7603056353351a30725', false),
  ('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)', 'd7f86e9e4d6240bee08ccc56ad319d8d', true),
  ('public.assert_account_deletion_worker(uuid,uuid,uuid)', '1a4af172611feb3ea11e8bd2547100de', false)
 ) AS v(signature,expected_md5,definer)
 LOOP
  IF NOT EXISTS(SELECT FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure(x.signature)
     AND pg_catalog.md5(p.prosrc)=x.expected_md5
     AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
     AND p.prosecdef=x.definer AND p.provolatile='v'
     AND p.prorettype='boolean'::pg_catalog.regtype
     AND p.proconfig=ARRAY['search_path=""']
     AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
  THEN RAISE EXCEPTION 'Provider proof exact catalog held: %',x.signature; END IF;
 END LOOP;
END $guard$;
ROLLBACK;

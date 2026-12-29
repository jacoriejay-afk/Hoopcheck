-- REVIEW ONLY / ROLLBACK ONLY. Ordinary zero-Arena successor; no records
-- erased, no full Arena approvals or flags, no replay changes or provider calls.
-- Hosted catalog pins independently observed 2026-12-29, exact project pair.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR to_regclass('hoopcheck_deletion_private.historical_stripe_coverage_receipt') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND NOT enabled)
 OR to_regclass('hoopcheck_deletion_private.ordinary_zero_arena_policy') IS NOT NULL
 OR to_regclass('hoopcheck_deletion_private.ordinary_zero_arena_receipts') IS NOT NULL
 OR (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.zero_financial_parent_delete_guard()')) IS DISTINCT FROM $previous$
DECLARE req uuid; lease_fence uuid; step_no integer; expected_step integer; coverage_sha text; mode_enabled boolean;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=OLD.id) THEN RETURN OLD; END IF;
 SELECT enabled,producer_coverage_sha256 INTO STRICT mode_enabled,coverage_sha FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton FOR SHARE NOWAIT;
 IF NOT mode_enabled AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission a JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=a.request_id WHERE f.owner_id=OLD.id) THEN RETURN OLD; END IF;
 expected_step := CASE WHEN TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='profiles' THEN 8 WHEN TG_TABLE_SCHEMA='auth' AND TG_TABLE_NAME='users' THEN 9 ELSE NULL END;
 SELECT r.id,w.fence,w.next_step INTO STRICT req,lease_fence,step_no
 FROM hoopcheck_deletion_private.frozen_accounts f JOIN public.account_deletion_requests r ON r.id=f.request_id AND r.user_id=f.owner_id
 JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE f.owner_id=OLD.id AND w.policy_version='hoopcheck-deletion-v1-owner-approved' FOR SHARE OF w,r,f NOWAIT;
 IF expected_step IS NULL OR step_no IS DISTINCT FROM expected_step OR NOT mode_enabled OR coverage_sha IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission a WHERE a.request_id=req AND a.policy_version='hoopcheck-deletion-v1-owner-approved' AND a.producer_coverage_sha256=coverage_sha)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(req,OLD.id,lease_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=req AND step_number=5 AND receipt='lawful_billing_retention_proof_verified')
 OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(OLD.id)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(req,OLD.id,lease_fence),false)
 THEN RAISE EXCEPTION 'Ordinary account financial guard held' USING ERRCODE='42501'; END IF;
 RETURN OLD;
END $previous$
 THEN RAISE EXCEPTION 'Exact ordinary zero-Arena successor held'; END IF;
END $pre$;
CREATE TABLE hoopcheck_deletion_private.ordinary_zero_arena_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 project_ref text CHECK(project_ref IN ('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl')),
 CHECK(NOT enabled OR project_ref IS NOT NULL)
);
INSERT INTO hoopcheck_deletion_private.ordinary_zero_arena_policy DEFAULT VALUES;
CREATE TABLE hoopcheck_deletion_private.ordinary_zero_arena_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE CASCADE,
 policy_version text NOT NULL CHECK(policy_version='hoopcheck-deletion-v1-owner-approved'),
 project_ref text NOT NULL CHECK(project_ref IN ('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl')),
 producer_coverage_sha256 text NOT NULL CHECK(producer_coverage_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_arena_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_arena_policy FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_arena_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_arena_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.ordinary_zero_arena_policy,hoopcheck_deletion_private.ordinary_zero_arena_receipts FROM PUBLIC,anon,authenticated,service_role;

-- Exact catalog, column, and all touching FK pins. No broad privileges.
-- No data changes, replay registry edits or Arena erasure receipt writes.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_zero_arena_subject_clear(p_owner uuid,p_project text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $clear$
DECLARE rel_count bigint; col_count bigint; edge_count bigint; col_pin text; edge_pin text;
BEGIN
 IF p_owner IS NULL OR p_project IS NULL OR p_project NOT IN ('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl') THEN RETURN false; END IF;
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001))
 OR NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771)) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_arena_personal.entries,hoopcheck_arena_personal.quota_receipts,hoopcheck_arena_personal.release_gate,
 hoopcheck_arena_replay.reservations,public.native2_arena_attendance_decisions,public.native2_arena_attestation_issuers,
 public.native2_arena_attestations,public.native2_arena_checkins,public.native2_arena_self_checkins,public.native2_arena_self_quota
 IN SHARE MODE NOWAIT;
 IF p_project='ucbdceaieyenljcwlhnj' THEN
  LOCK TABLE hoopcheck_arena_maintenance.policy,public.native2_arena_game_venues IN SHARE MODE NOWAIT;
 END IF;
 WITH ar AS(
  SELECT c.oid,n.nspname,c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relkind IN ('r','p') AND (n.nspname LIKE 'hoopcheck_arena%' OR (n.nspname='public' AND c.relname LIKE '%arena%'))
 ), cols AS(
  SELECT nspname,relname,a.attnum,nspname||'.'||relname||'.'||a.attname::text||':'||pg_catalog.format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text AS v
  FROM ar JOIN pg_catalog.pg_attribute a ON a.attrelid=ar.oid WHERE a.attnum>0 AND NOT a.attisdropped
 ), edges AS(
  SELECT sn.nspname||'.'||s.relname||':'||con.conname||':'||tn.nspname||'.'||t.relname||':'||con.conkey::text||':'||con.confkey::text||':'||con.confdeltype::text||':'||con.convalidated::text||':'||con.condeferrable::text AS v
  FROM pg_catalog.pg_constraint con JOIN pg_catalog.pg_class s ON s.oid=con.conrelid JOIN pg_catalog.pg_class t ON t.oid=con.confrelid
  JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
  WHERE con.contype='f' AND (con.conrelid IN(SELECT oid FROM ar) OR con.confrelid IN(SELECT oid FROM ar))
 )
 SELECT (SELECT count(*) FROM ar),(SELECT count(*) FROM cols),(SELECT count(*) FROM edges),
  (SELECT md5(string_agg(v,E'\n' ORDER BY nspname,relname,attnum)) FROM cols),
  (SELECT md5(string_agg(v,E'\n' ORDER BY v)) FROM edges)
 INTO rel_count,col_count,edge_count,col_pin,edge_pin;
 IF p_project='ucbdceaieyenljcwlhnj' THEN
  IF (rel_count,col_count,edge_count,col_pin,edge_pin) IS DISTINCT FROM (12::bigint,51::bigint,14::bigint,'31b5be1ea7aa57f3904e7f994d2b94e2'::text,'769b8ac9db94361503dd79c577b29f6b'::text) THEN RETURN false; END IF;
 ELSE
  IF (rel_count,col_count,edge_count,col_pin,edge_pin) IS DISTINCT FROM (10::bigint,42::bigint,13::bigint,'93210f67fefb44e8090995468923f847'::text,'802420c476114bb24989262d20f56fd4'::text) THEN RETURN false; END IF;
 END IF;
 RETURN NOT EXISTS(SELECT FROM hoopcheck_arena_personal.entries WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.native2_arena_self_checkins WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.native2_arena_self_quota WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.native2_arena_checkins WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.native2_arena_attestations WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.native2_arena_attendance_decisions d WHERE d.reviewer_id=p_owner
  OR EXISTS(SELECT FROM public.native2_arena_checkins c WHERE c.id=d.checkin_id AND c.user_id=p_owner)
  OR EXISTS(SELECT FROM public.native2_arena_attestations a WHERE a.id=d.attestation_id AND a.user_id=p_owner));
END $clear$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_zero_arena_subject_clear(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Service-only combined proof. Stage 1 checks no Arena data before contact,
-- freeze or destructive effects. Stage 8 records only a genuine empty-scope
-- proof, never full Arena erasure receipts. Stage 9/10 require this proof and
-- the unchanged, genuine export cleanup receipt. Any new data holds.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_zero_arena_guard(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $guard$
DECLARE pos integer; ref text; coverage text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(hoopcheck_deletion_private.zero_financial_worker_clear(p_request,p_owner,p_fence,p_policy),false) THEN RETURN false; END IF;
 SELECT w.next_step INTO pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step BETWEEN 1 AND 10 FOR SHARE OF w,r NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT project_ref INTO ref FROM hoopcheck_deletion_private.ordinary_zero_arena_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR ref IS NULL THEN RETURN false; END IF;
 SELECT producer_coverage_sha256 INTO coverage FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR coverage IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_coverage_receipt h WHERE h.singleton AND h.project_ref=ref AND h.producer_coverage_sha256=coverage)
 OR NOT hoopcheck_deletion_private.ordinary_zero_arena_subject_clear(p_owner,ref)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RETURN false; END IF;
 IF pos>=8 THEN
  IF NOT coalesce(hoopcheck_deletion_private.verify_account_frozen(p_request,p_owner,p_fence,p_policy),false)
  OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number=5 AND r.receipt='lawful_billing_retention_proof_verified') THEN RETURN false; END IF;
  IF pos=8 THEN INSERT INTO hoopcheck_deletion_private.ordinary_zero_arena_receipts(request_id,policy_version,project_ref,producer_coverage_sha256)
   VALUES(p_request,p_policy,ref,coverage) ON CONFLICT(request_id) DO NOTHING; END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy AND e.project_ref=ref AND e.producer_coverage_sha256=coverage) THEN RETURN false; END IF;
  IF pos>=9 AND (NOT EXISTS(SELECT FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy)
    OR EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.owner_id=p_owner)) THEN RETURN false; END IF;
 END IF;
 RETURN coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_zero_arena_guard(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.ordinary_zero_arena_guard(uuid,uuid,uuid,text) TO service_role;
CREATE FUNCTION public.deletion_ordinary_zero_arena_guard(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrap$
 SELECT hoopcheck_deletion_private.ordinary_zero_arena_guard(p_request,p_owner,p_fence,p_policy)
$wrap$;
REVOKE ALL ON FUNCTION public.deletion_ordinary_zero_arena_guard(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_ordinary_zero_arena_guard(uuid,uuid,uuid,text) TO service_role;

-- Parent guard has already established exact live lease, correct Step8/9,
-- freeze, financial receipt and fresh financial proof. No JWT assumption for
-- GoTrue parent DELETE. If zero mode is off and no zero proof, preserve the
-- full Arena path; switching off after zero proof parks that request.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_zero_arena_parent_ok(p_request uuid,p_owner uuid,p_policy text,p_coverage text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $parentok$
DECLARE gate boolean; ref text;
BEGIN
 SELECT enabled,project_ref INTO STRICT gate,ref FROM hoopcheck_deletion_private.ordinary_zero_arena_policy WHERE singleton FOR SHARE NOWAIT;
 IF NOT gate AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_receipts e WHERE e.request_id=p_request) THEN RETURN true; END IF;
 IF NOT gate OR ref IS NULL OR p_coverage IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_coverage_receipt h WHERE h.singleton AND h.project_ref=ref AND h.producer_coverage_sha256=p_coverage)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy AND e.project_ref=ref AND e.producer_coverage_sha256=p_coverage)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy)
 OR NOT hoopcheck_deletion_private.ordinary_zero_arena_subject_clear(p_owner,ref)
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.owner_id=p_owner) THEN RETURN false; END IF;
 RETURN true;
END $parentok$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_zero_arena_parent_ok(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.zero_financial_parent_delete_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $parent$
DECLARE req uuid; lease_fence uuid; step_no integer; expected_step integer; coverage_sha text; mode_enabled boolean;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=OLD.id) THEN RETURN OLD; END IF;
 SELECT enabled,producer_coverage_sha256 INTO STRICT mode_enabled,coverage_sha FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton FOR SHARE NOWAIT;
 IF NOT mode_enabled AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission a JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=a.request_id WHERE f.owner_id=OLD.id) THEN RETURN OLD; END IF;
 expected_step := CASE WHEN TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='profiles' THEN 8 WHEN TG_TABLE_SCHEMA='auth' AND TG_TABLE_NAME='users' THEN 9 ELSE NULL END;
 SELECT r.id,w.fence,w.next_step INTO STRICT req,lease_fence,step_no
 FROM hoopcheck_deletion_private.frozen_accounts f JOIN public.account_deletion_requests r ON r.id=f.request_id AND r.user_id=f.owner_id
 JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE f.owner_id=OLD.id AND w.policy_version='hoopcheck-deletion-v1-owner-approved' FOR SHARE OF w,r,f NOWAIT;
 IF expected_step IS NULL OR step_no IS DISTINCT FROM expected_step OR NOT mode_enabled OR coverage_sha IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission a WHERE a.request_id=req AND a.policy_version='hoopcheck-deletion-v1-owner-approved' AND a.producer_coverage_sha256=coverage_sha)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(req,OLD.id,lease_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=req AND step_number=5 AND receipt='lawful_billing_retention_proof_verified')
 OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(OLD.id)
 OR NOT hoopcheck_deletion_private.ordinary_zero_arena_parent_ok(req,OLD.id,'hoopcheck-deletion-v1-owner-approved',coverage_sha)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(req,OLD.id,lease_fence),false)
 THEN RAISE EXCEPTION 'Ordinary account financial guard held' USING ERRCODE='42501'; END IF;
 RETURN OLD;
END $parent$;
DO $post$
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_policy WHERE singleton AND NOT enabled AND project_ref IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_receipts) THEN RAISE EXCEPTION 'Ordinary zero-Arena successor not dormant'; END IF;
END $post$;
ROLLBACK;

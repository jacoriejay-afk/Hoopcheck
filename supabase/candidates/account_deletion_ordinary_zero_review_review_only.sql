-- REVIEW ONLY / ROLLBACK ONLY. No review retention, deletion, expiry,
-- provider work or activation. Exact #1954 parent and observed Step10 preimages.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR to_regclass('hoopcheck_deletion_private.ordinary_zero_arena_receipts') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_config WHERE singleton AND NOT enabled AND NOT expiry_enabled)
 OR to_regclass('hoopcheck_deletion_private.ordinary_zero_review_policy') IS NOT NULL
 OR to_regclass('hoopcheck_deletion_private.ordinary_zero_review_receipts') IS NOT NULL
 OR (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.zero_financial_parent_delete_guard()')) IS DISTINCT FROM $parentold$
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
END $parentold$
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)')
  AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""']
  AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}'
  AND md5(p.prosrc) IN('bb194bb2ffdd737cee2ff704e9e0efab','fa8ab8c6727feb5c134a58c11b08f092'))
 THEN RAISE EXCEPTION 'Ordinary zero-review successor preimage held'; END IF;
END $pre$;
CREATE TABLE hoopcheck_deletion_private.ordinary_zero_review_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 project_ref text CHECK(project_ref IN('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl')),
 CHECK(NOT enabled OR project_ref IS NOT NULL)
);
INSERT INTO hoopcheck_deletion_private.ordinary_zero_review_policy DEFAULT VALUES;
CREATE TABLE hoopcheck_deletion_private.ordinary_zero_review_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE CASCADE,
 policy_version text NOT NULL CHECK(policy_version='hoopcheck-deletion-v1-owner-approved'),
 project_ref text NOT NULL CHECK(project_ref IN('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl')),
 producer_coverage_sha256 text NOT NULL CHECK(producer_coverage_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_review_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_review_policy FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_review_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.ordinary_zero_review_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.ordinary_zero_review_policy,hoopcheck_deletion_private.ordinary_zero_review_receipts FROM PUBLIC,anon,authenticated,service_role;

-- Subject and actor links must be genuinely absent, including comments,
-- likes, reports, moderator links, Prod rate-limit records and Test official
-- responses. No author data is nulled; no legacy retention receipt is made.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_zero_review_subject_clear(p_owner uuid,p_project text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $clear$
DECLARE rel_count bigint; col_count bigint; edge_count bigint; col_pin text; edge_pin text;
BEGIN
 IF p_owner IS NULL OR p_project IS NULL OR p_project NOT IN('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl') THEN RETURN false; END IF;
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001))
 OR NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771)) THEN RETURN false; END IF;
 LOCK TABLE public.reviews,public.womens_team_reviews,public.review_comments,public.review_likes,
 public.review_reports,public.review_moderation_events,public.moderation_risk_flags IN SHARE MODE NOWAIT;
 IF p_project='ucbdceaieyenljcwlhnj' THEN LOCK TABLE public.review_submission_rate_limits IN SHARE MODE NOWAIT;
 ELSE LOCK TABLE public.review_official_responses IN SHARE MODE NOWAIT; END IF;
 WITH ar AS(
  SELECT c.oid,n.nspname,c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relkind IN('r','p') AND n.nspname='public'
   AND (c.relname IN('reviews','womens_team_reviews','moderation_risk_flags','content_reports') OR c.relname ~ '^review_')
 ), cols AS(
  SELECT nspname,relname,a.attnum,nspname||'.'||relname||'.'||a.attname::text||':'||pg_catalog.format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text AS v
  FROM ar JOIN pg_catalog.pg_attribute a ON a.attrelid=ar.oid WHERE a.attnum>0 AND NOT a.attisdropped
 ), edges AS(
  SELECT sn.nspname||'.'||s.relname||':'||con.conname||':'||tn.nspname||'.'||t.relname||':'||con.conkey::text||':'||con.confkey::text||':'||con.confdeltype::text||':'||con.convalidated::text||':'||con.condeferrable::text AS v
  FROM pg_catalog.pg_constraint con JOIN pg_catalog.pg_class s ON s.oid=con.conrelid JOIN pg_catalog.pg_class t ON t.oid=con.confrelid
  JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
  WHERE con.contype='f' AND(con.conrelid IN(SELECT oid FROM ar) OR con.confrelid IN(SELECT oid FROM ar))
 )
 SELECT (SELECT count(*) FROM ar),(SELECT count(*) FROM cols),(SELECT count(*) FROM edges),
  (SELECT md5(string_agg(v,E'\n' ORDER BY nspname,relname,attnum)) FROM cols),
  (SELECT md5(string_agg(v,E'\n' ORDER BY v)) FROM edges)
 INTO rel_count,col_count,edge_count,col_pin,edge_pin;
 IF p_project='ucbdceaieyenljcwlhnj' THEN
  IF (rel_count,col_count,edge_count,col_pin,edge_pin) IS DISTINCT FROM (8::bigint,74::bigint,19::bigint,'1ff71a40ecbae41ff60ac68690efdaf1'::text,'fb73c044a927452bb7f4edec389d983c'::text) THEN RETURN false; END IF;
  IF EXISTS(SELECT FROM public.review_submission_rate_limits WHERE user_id=p_owner) THEN RETURN false; END IF;
 ELSE
  IF (rel_count,col_count,edge_count,col_pin,edge_pin) IS DISTINCT FROM (8::bigint,78::bigint,19::bigint,'b811700511d0c2569a791a304669aaf0'::text,'cdc9d4664e019ce85942107dfdefc1dc'::text) THEN RETURN false; END IF;
  IF EXISTS(SELECT FROM public.review_official_responses WHERE responder_id=p_owner OR entity_id=p_owner) THEN RETURN false; END IF;
 END IF;
 RETURN NOT EXISTS(SELECT FROM public.reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.womens_team_reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.review_comments WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.review_likes WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.review_reports WHERE reporter_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.review_moderation_events WHERE actor_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.moderation_risk_flags WHERE reviewer_id=p_owner);
END $clear$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_zero_review_subject_clear(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Do not mix the no-data proof with full reviewed retention, historical
-- approvals, receipt replay or an enabled review-expiry worker.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_zero_review_exclusive(p_request uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $exclusive$
BEGIN
 LOCK TABLE hoopcheck_deletion_private.review_retention_approvals,hoopcheck_deletion_private.review_retention_receipts,hoopcheck_deletion_private.review_cleanup_approvals IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_config WHERE singleton AND NOT enabled AND NOT expiry_enabled FOR SHARE NOWAIT)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_approvals a WHERE a.request_id=p_request)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_receipts r WHERE r.request_id=p_request)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.review_cleanup_approvals a WHERE a.request_id=p_request)
 THEN RETURN false; END IF;
 RETURN true;
END $exclusive$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_zero_review_exclusive(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Combined exact ordinary financial/Arena/review service proof. Early review
-- census prevents starting partial erasure for an ineligible subject. At
-- Step8 only after genuine export cleanup can its distinct proof be recorded.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_zero_review_guard(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_require_receipt boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $guard$
DECLARE pos integer; ref text; coverage text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_require_receipt IS NULL OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false) THEN RETURN false; END IF;
 SELECT project_ref INTO ref FROM hoopcheck_deletion_private.ordinary_zero_review_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR ref IS NULL
 OR NOT coalesce(hoopcheck_deletion_private.ordinary_zero_arena_guard(p_request,p_owner,p_fence,p_policy),false)
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_exclusive(p_request) THEN RETURN false; END IF;
 SELECT w.next_step INTO pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step BETWEEN 1 AND 10 FOR SHARE OF w,r NOWAIT;
 IF NOT FOUND OR (p_require_receipt AND pos<>8) THEN RETURN false; END IF;
 SELECT producer_coverage_sha256 INTO coverage FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR coverage IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_policy WHERE singleton AND enabled AND project_ref=ref)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_coverage_receipt h WHERE h.singleton AND h.project_ref=ref AND h.producer_coverage_sha256=coverage)
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_subject_clear(p_owner,ref)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RETURN false; END IF;
 IF pos>=8 THEN
  IF NOT coalesce(hoopcheck_deletion_private.verify_account_frozen(p_request,p_owner,p_fence,p_policy),false)
  OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number=5 AND r.receipt='lawful_billing_retention_proof_verified') THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy)
   OR EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.owner_id=p_owner)
  THEN
   RETURN pos=8 AND NOT p_require_receipt AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_receipts e WHERE e.request_id=p_request);
  END IF;
  IF pos=8 THEN INSERT INTO hoopcheck_deletion_private.ordinary_zero_review_receipts(request_id,policy_version,project_ref,producer_coverage_sha256)
   VALUES(p_request,p_policy,ref,coverage) ON CONFLICT(request_id) DO NOTHING; END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy AND e.project_ref=ref AND e.producer_coverage_sha256=coverage) THEN RETURN false; END IF;
 END IF;
 RETURN coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_zero_review_guard(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.ordinary_zero_review_guard(uuid,uuid,uuid,text,boolean) TO service_role;
CREATE FUNCTION public.deletion_ordinary_zero_review_guard(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_require_receipt boolean)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrap$
 SELECT hoopcheck_deletion_private.ordinary_zero_review_guard(p_request,p_owner,p_fence,p_policy,p_require_receipt)
$wrap$;
REVOKE ALL ON FUNCTION public.deletion_ordinary_zero_review_guard(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_ordinary_zero_review_guard(uuid,uuid,uuid,text,boolean) TO service_role;

-- Called inside the actual parent DELETE transaction under existing exact
-- worker/financial/Arena fences. No JWT assumption for GoTrue Auth delete.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_zero_review_parent_ok(p_request uuid,p_owner uuid,p_policy text,p_coverage text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $parentok$
DECLARE gate boolean; ref text;
BEGIN
 SELECT enabled,project_ref INTO STRICT gate,ref FROM hoopcheck_deletion_private.ordinary_zero_review_policy WHERE singleton FOR SHARE NOWAIT;
 IF NOT gate AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_receipts e WHERE e.request_id=p_request) THEN RETURN true; END IF;
 IF NOT gate OR ref IS NULL OR p_coverage IS NULL OR NOT hoopcheck_deletion_private.ordinary_zero_review_exclusive(p_request)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_arena_policy WHERE singleton AND enabled AND project_ref=ref)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_coverage_receipt h WHERE h.singleton AND h.project_ref=ref AND h.producer_coverage_sha256=p_coverage)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy AND e.project_ref=ref AND e.producer_coverage_sha256=p_coverage)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy)
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_subject_clear(p_owner,ref)
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.owner_id=p_owner) THEN RETURN false; END IF;
 RETURN true;
END $parentok$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_zero_review_parent_ok(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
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
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_parent_ok(req,OLD.id,'hoopcheck-deletion-v1-owner-approved',coverage_sha)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(req,OLD.id,lease_fence),false)
 THEN RAISE EXCEPTION 'Ordinary account financial guard held' USING ERRCODE='42501'; END IF;
 RETURN OLD;
END $parent$;

-- Existing Step10 full-review path requires genuine legacy retention receipt.
-- Zero-review mode is exclusive and rechecks its distinct proof and live
-- financial/Arena state; never create or counterfeit a legacy receipt.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_review_completion_proof_ok(p_request uuid,p_owner uuid,p_policy text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $complete$
DECLARE gate boolean; coverage text;
BEGIN
 SELECT enabled INTO STRICT gate FROM hoopcheck_deletion_private.ordinary_zero_review_policy WHERE singleton FOR SHARE NOWAIT;
 IF NOT gate AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_receipts e WHERE e.request_id=p_request) THEN
  RETURN EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_receipts e WHERE e.request_id=p_request AND e.policy_version=p_policy);
 END IF;
 IF NOT gate THEN RETURN false; END IF;
 SELECT producer_coverage_sha256 INTO coverage FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR coverage IS NULL
 OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(p_owner)
 OR NOT hoopcheck_deletion_private.ordinary_zero_arena_parent_ok(p_request,p_owner,p_policy,coverage)
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_parent_ok(p_request,p_owner,p_policy,coverage)
 THEN RETURN false; END IF;
 RETURN true;
END $complete$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_review_completion_proof_ok(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Exact one-predicate successor for each independently observed Step10
-- body. Test retains its additional genuine feed-comment receipt/proofs.
DO $known$
DECLARE old_body text; new_body text;
 old_clause constant text:=$old$ OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.review_retention_receipts e WHERE e.request_id=p_request AND e.policy_version=version)$old$;
 new_clause constant text:=$new$ OR NOT hoopcheck_deletion_private.ordinary_review_completion_proof_ok(p_request,p_owner,version)$new$;
BEGIN
 SELECT prosrc INTO STRICT old_body FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)');
 IF md5(old_body) NOT IN('bb194bb2ffdd737cee2ff704e9e0efab','fa8ab8c6727feb5c134a58c11b08f092')
 OR length(old_body)-length(replace(old_body,old_clause,''))<>length(old_clause)
 THEN RAISE EXCEPTION 'Exact Step10 review predicate held'; END IF;
 new_body:=replace(old_body,old_clause,new_clause);
 EXECUTE format('CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=%L AS %L','',new_body);
 IF (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)')) IS DISTINCT FROM new_body
 THEN RAISE EXCEPTION 'Step10 review postimage held'; END IF;
END $known$;
DO $post$
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_policy WHERE singleton AND NOT enabled AND project_ref IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_receipts)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_config WHERE singleton AND NOT enabled AND NOT expiry_enabled)
 THEN RAISE EXCEPTION 'Ordinary zero-review successor not dormant'; END IF;
END $post$;
ROLLBACK;

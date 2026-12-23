-- Review-only distinct recovery lane; no installation or new pin authorized by this file.
BEGIN;
DO $$ BEGIN IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_stage41_raw_cleanup WHERE singleton AND run_id='51408222501' AND revision='d66dbc67f53c515a9889054378d097436430ba4d' AND review_bound_job_id='158845178805' AND expires_at<clock_timestamp() AND claim_id IS NULL AND claimed_at IS NULL AND cleanup_fence IS NULL AND confirmed_at IS NULL) OR NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(false) OR to_regclass('hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery') IS NOT NULL THEN RAISE EXCEPTION 'Held original prior pin'; END IF; END $$;
CREATE TABLE hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery(
 singleton boolean PRIMARY KEY CHECK(singleton),
 run_id text UNIQUE NOT NULL CHECK(run_id~'^[1-9][0-9]{0,19}$' AND run_id NOT IN ('50767546674','50769235169','50770362496','51127441071','51408222501')),
 revision text NOT NULL CHECK(revision~'^[a-f0-9]{40}$'),
 review_bound_job_id text UNIQUE NOT NULL CHECK(review_bound_job_id~'^[1-9][0-9]{0,19}$' AND review_bound_job_id NOT IN ('157888894139','158845178805')),
 legacy_fp text NOT NULL CHECK(legacy_fp~'^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL,
 claim_id uuid UNIQUE, claimed_at timestamptz, cleanup_fence uuid UNIQUE, confirmed_at timestamptz,
 CHECK(num_nonnulls(claim_id,claimed_at,cleanup_fence) IN (0,3)),
 CHECK(confirmed_at IS NULL OR claimed_at IS NOT NULL)
);
ALTER TABLE hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery FROM PUBLIC,anon,authenticated,service_role,hoopcheck_reel_fresh_stage_broker;
CREATE FUNCTION hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker(p_op text,p_run text,p_head text,p_claim uuid,p_fence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner constant uuid:='76054ea0-4c8b-40d5-9e2a-ef6827d8e534';
 draft constant uuid:='2a4fa01a-e818-49d4-a4e6-18dd6fa9cbb2';
 oid constant uuid:='1b75349a-92d6-481f-944c-d5ff5761cad5';
 ver constant text:='43d7c984-4e97-4d51-b124-f8c8c3c51ad5';
 stamp constant timestamptz:='2026-12-22T17:53:31.840171Z';
 staged constant timestamptz:='2026-12-22T17:53:34.472488Z';
 fixture constant uuid:='b4832c4d-b67b-4f69-b242-d21052adb74e';
 oldclaim constant uuid:='c8d1a9d7-3f19-4fa9-9742-3da8150a6155';
 path constant text:=v_owner::text||'/'||draft::text||'.mp4';
 p record;d record;plan jsonb;t timestamptz:=clock_timestamp();base jsonb;
BEGIN
 PERFORM 1 FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 IF NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(false) THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery WHERE singleton AND run_id=p_run AND revision=p_head FOR UPDATE;
 IF NOT FOUND OR (p_op='read-stage41-recovery-pin' AND p_claim IS NOT NULL) OR (p_op<>'read-stage41-recovery-pin' AND p_claim IS NULL) THEN RETURN NULL; END IF;
 -- Preserve prior #42 pin for audit. Recovery is a distinct reservation only after its expiry and definite zero claim/fence/confirmation.
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_stage41_raw_cleanup old
  WHERE old.singleton AND old.run_id='51408222501' AND old.revision='d66dbc67f53c515a9889054378d097436430ba4d'
    AND old.review_bound_job_id='158845178805' AND old.legacy_fp=p.legacy_fp AND old.expires_at<=t
    AND old.claim_id IS NULL AND old.claimed_at IS NULL AND old.cleanup_fence IS NULL AND old.confirmed_at IS NULL) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin a JOIN hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim c USING(fixture_id)
   WHERE a.fixture_id=fixture AND a.run_id='51127441071' AND a.revision='a9d9f140543cfba6d4b439c246ecaec07019aae9' AND a.owner_id=v_owner AND a.draft_id=draft AND c.claim_id=oldclaim AND c.closed_at IS NOT NULL)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim WHERE closed_at IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_work w WHERE w.owner_id=v_owner AND w.draft_id=draft)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_launch_permit WHERE spent_at IS NULL AND expires_at>t)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_witness WHERE fixture_id=fixture)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_subject_receipts r WHERE r.owner_id=v_owner AND r.draft_id=draft AND r.consent_version='reel-direct-processing-v1' AND r.consent_at IS NOT NULL AND r.reel_id IS NULL AND r.inspected_at IS NULL) THEN RETURN NULL; END IF;
 SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_drafts WHERE owner_id=v_owner AND draft_id=draft FOR UPDATE;
 IF NOT FOUND OR d.object_name<>path OR (d.storage_id,d.storage_version,d.storage_updated_at,d.staged_at,d.raw_bytes,d.declared_ms) IS DISTINCT FROM (oid,ver,stamp,staged,2504,1000)
 OR d.withdrawn_at IS NOT NULL OR d.cleaned_at IS NOT NULL
 OR t<staged+interval '24 hours 15 minutes' THEN RETURN NULL; END IF;
 base:=jsonb_build_object('fixture',fixture,'project','oibsppyngtbfaitlxlvl','mode','stage41-exact-cleanup-recovery-only','providerAuthority',false,'run',p_run,'head',p_head,'claim',p_claim);
 IF p_op IN ('read-stage41-recovery-pin','claim-stage41-recovery') THEN
  IF p_fence IS NOT NULL OR p.claim_id IS NOT NULL OR d.cleanup_fence IS NOT NULL OR p.expires_at<=t+interval '20 seconds' OR p.expires_at>t+interval '5 minutes'
  OR (SELECT count(*) FROM storage.objects WHERE bucket_id='hoopreels-private-drafts' AND name=path)<>1
  OR NOT EXISTS(SELECT FROM storage.objects o JOIN storage.buckets b ON b.id=o.bucket_id AND NOT b.public WHERE o.bucket_id='hoopreels-private-drafts' AND o.name=path AND o.owner_id=v_owner::text AND (o.id,o.version,o.updated_at)=(oid,ver,stamp) AND o.archived_at IS NULL AND o.is_delete_marker IS NOT TRUE AND o.metadata->>'size'='2504' AND o.metadata->>'mimetype'='video/mp4') THEN RETURN NULL; END IF;
  IF p_op='read-stage41-recovery-pin' THEN RETURN base||jsonb_build_object('state','stage41_exact_recovery_pin_held','expiresAt',floor(extract(epoch FROM p.expires_at))::bigint,'owner',v_owner,'draft',draft,'objectId',oid,'version',ver,'updatedAt',stamp,'path',path,'legacyServiceKeySha256',p.legacy_fp); END IF;
  -- Existing reviewed native planner captures the genuine natural-expiry fence; no new deletion mechanism.
  plan:=public.plan_direct_reel_raw_cleanup(v_owner,draft);
  IF plan IS NULL OR plan->>'owner'<>v_owner::text OR plan->>'draft'<>draft::text OR plan->>'path'<>path
  OR plan->>'storage_id'<>oid::text OR plan->>'version'<>ver OR (plan->>'updated_at')::timestamptz IS DISTINCT FROM stamp
  OR coalesce(plan->>'fence','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' THEN RAISE EXCEPTION 'Held exact cleanup plan'; END IF;
  UPDATE hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery SET claim_id=p_claim,claimed_at=t,cleanup_fence=(plan->>'fence')::uuid WHERE singleton AND claim_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Held cleanup claim'; END IF;
  RETURN base||jsonb_build_object('state','stage41_exact_recovery_claimed','plan',plan);
 ELSIF p_op='confirm-stage41-recovery' THEN
  -- No second plan or delete. A late confirmation is allowed only for the exact already-burned operation,
  -- and native catalog absence plus the reviewed Storage readback is mandatory.
  IF p.claim_id IS DISTINCT FROM p_claim OR p.cleanup_fence IS DISTINCT FROM p_fence OR p_fence IS NULL OR p.confirmed_at IS NOT NULL
  OR p.claimed_at< t-interval '10 minutes' OR d.cleanup_fence IS DISTINCT FROM p_fence OR (d.cleanup_storage_id,d.cleanup_storage_version,d.cleanup_storage_updated_at) IS DISTINCT FROM (oid,ver,stamp)
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopreels-private-drafts' AND name=path) THEN RETURN NULL; END IF;
  IF public.confirm_direct_reel_raw_cleanup(v_owner,draft,p_fence) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Held native cleanup confirmation'; END IF;
  UPDATE hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery SET confirmed_at=t WHERE singleton AND confirmed_at IS NULL;
  RETURN base||jsonb_build_object('state','stage41_exact_recovery_confirmed','fence',p_fence);
 END IF;
 RETURN NULL;
END$$;

REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker(text,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_reel_fresh_stage_broker;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker(text,text,text,uuid,uuid) TO hoopcheck_reel_fresh_stage_broker;
DO $$ BEGIN IF (SELECT count(*) FROM hoopcheck_reel_submission_private.broker_stage41_raw_cleanup_recovery)<>0 OR has_function_privilege('authenticated','hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker(text,text,text,uuid,uuid)','EXECUTE') OR has_function_privilege('service_role','hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker(text,text,text,uuid,uuid)','EXECUTE') OR NOT has_function_privilege('hoopcheck_reel_fresh_stage_broker','hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker(text,text,text,uuid,uuid)','EXECUTE') OR hoopcheck_reel_submission_private.stage41_raw_cleanup_recovery_broker('read-stage41-recovery-pin','99999999999999999999',repeat('a',40),NULL,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Held recovery baseline'; END IF; END $$;
ROLLBACK;

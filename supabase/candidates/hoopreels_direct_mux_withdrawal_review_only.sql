-- REVIEW ONLY. No provider calls. Apply only after the stopped direct worker and
-- durable-publication baseline. Do not apply to an already-dispatched pilot.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.direct_work') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND NOT worker_enabled AND NOT direct_worker_enabled AND NOT publication_enabled)
 THEN RAISE EXCEPTION 'Direct Reel withdrawal requires stopped processing and publication'; END IF;
END $g$;

CREATE TABLE hoopcheck_reel_submission_private.direct_mux_bindings(
 reel_id uuid PRIMARY KEY REFERENCES hoopcheck_reel_submission_private.direct_work(reel_id) ON DELETE RESTRICT,
 work_fence uuid NOT NULL UNIQUE,
 project_binding text NOT NULL CHECK(project_binding ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$'),
 test_asset boolean NOT NULL CHECK(test_asset IS TRUE)
);
CREATE TABLE hoopcheck_reel_submission_private.direct_mux_withdrawals(
 reel_id uuid PRIMARY KEY REFERENCES hoopcheck_reel_submission_private.direct_work(reel_id) ON DELETE RESTRICT,
 cleanup_fence uuid NOT NULL UNIQUE DEFAULT pg_catalog.gen_random_uuid(),
 snapshot jsonb NOT NULL,
 proof jsonb,
 confirmed_at timestamptz,
 CHECK ((proof IS NULL)=(confirmed_at IS NULL))
);
ALTER TABLE hoopcheck_reel_submission_private.direct_mux_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.direct_mux_bindings FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.direct_mux_withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.direct_mux_withdrawals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.direct_mux_bindings,hoopcheck_reel_submission_private.direct_mux_withdrawals FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_reel_submission_private.direct_mux_withdrawal_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_withdrawals WHERE reel_id=OLD.reel_id)
 OR (NEW.state='creating' AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_bindings WHERE reel_id=OLD.reel_id AND work_fence=OLD.fence))
 THEN RAISE EXCEPTION 'Direct Reel provider work is not authorized' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_mux_withdrawal_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER direct_mux_withdrawal_guard BEFORE UPDATE ON hoopcheck_reel_submission_private.direct_work
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_reel_submission_private.direct_mux_withdrawal_guard();

-- The existing worker/owner use config -> work -> draft ordering wherever
-- locks overlap. Bind is called by an isolated operator *before* its first
-- reservation; the adapter must independently verify the Mux project represented
-- by its non-secret binding. This cannot bless an already-issued legacy job.
CREATE FUNCTION hoopcheck_reel_submission_private.direct_mux_withdrawal(p_action text,p_reel uuid,p_lease jsonb,p_proof jsonb,p_project text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE c hoopcheck_reel_submission_private.config%ROWTYPE;
DECLARE w hoopcheck_reel_submission_private.direct_work%ROWTYPE;
DECLARE d hoopcheck_reel_submission_private.direct_drafts%ROWTYPE;
DECLARE r hoopcheck_reel_submission_private.direct_subject_receipts%ROWTYPE;
DECLARE b hoopcheck_reel_submission_private.direct_mux_bindings%ROWTYPE;
DECLARE x hoopcheck_reel_submission_private.direct_mux_withdrawals%ROWTYPE;
DECLARE payload jsonb;
DECLARE expected jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Direct Reel withdrawal denied' USING ERRCODE='42501'; END IF;
 IF p_reel IS NULL OR p_action NOT IN ('bind','verify_binding','claim','verify','confirm') THEN RETURN NULL; END IF;
 SELECT * INTO c FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO w FROM hoopcheck_reel_submission_private.direct_work WHERE reel_id=p_reel FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_drafts WHERE owner_id=w.owner_id AND draft_id=w.draft_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO r FROM hoopcheck_reel_submission_private.direct_subject_receipts WHERE reel_id=p_reel;
 IF NOT FOUND OR (r.owner_id,r.draft_id,r.storage_id,r.storage_version,r.storage_updated_at,r.source_sha256)
   IS DISTINCT FROM (w.owner_id,w.draft_id,w.source_id,w.source_version,w.source_updated_at,w.approved_sha256)
 OR (d.storage_id,d.storage_version,d.storage_updated_at,d.raw_bytes) IS DISTINCT FROM
   (w.source_id,w.source_version,w.source_updated_at,w.source_bytes) THEN RETURN NULL; END IF;
 SELECT * INTO b FROM hoopcheck_reel_submission_private.direct_mux_bindings WHERE reel_id=p_reel;
 IF p_action='bind' THEN
  IF d.withdrawn_at IS NOT NULL OR w.state<>'claimed' OR c.publication_enabled IS DISTINCT FROM false
   OR p_lease IS DISTINCT FROM jsonb_build_object('fence',w.fence) OR p_project IS NULL
   OR p_project !~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$'
   OR num_nonnulls(w.upload_id,w.asset_id,w.playback_id,w.moderation_id)<>0 THEN RETURN NULL; END IF;
  IF b.reel_id IS NULL THEN
   INSERT INTO hoopcheck_reel_submission_private.direct_mux_bindings VALUES(p_reel,w.fence,p_project,true);
   RETURN 'true'::jsonb;
  END IF;
  RETURN to_jsonb(b.work_fence=w.fence AND b.project_binding=p_project AND b.test_asset);
 END IF;
 IF p_action='verify_binding' THEN
  IF b.work_fence IS DISTINCT FROM w.fence OR b.test_asset IS DISTINCT FROM true
   OR p_project IS DISTINCT FROM b.project_binding OR d.withdrawn_at IS NOT NULL
   OR c.publication_enabled IS DISTINCT FROM false OR NOT (c.enabled AND c.worker_enabled AND c.direct_worker_enabled)
   OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_withdrawals WHERE reel_id=p_reel)
  THEN RETURN NULL; END IF;
  -- Reuse exact source/membership/expiry/withdrawal eligibility without making
  -- a reservation or extending a lease. Re-locks occur in the same transaction.
  RETURN to_jsonb(hoopcheck_reel_submission_private.direct_worker('read',p_reel,NULL,NULL,NULL,NULL,NULL) IS NOT NULL);
 END IF;
 IF d.withdrawn_at IS NULL OR c.worker_enabled IS DISTINCT FROM false OR c.direct_worker_enabled IS DISTINCT FROM false
  OR c.publication_enabled IS DISTINCT FROM false OR b.work_fence IS DISTINCT FROM w.fence OR b.test_asset IS DISTINCT FROM true
  OR p_project IS DISTINCT FROM b.project_binding THEN RETURN NULL; END IF;
 IF NOT ((w.state='claimed' AND num_nonnulls(w.upload_id,w.asset_id,w.playback_id,w.moderation_id)=0)
  OR (w.state='issued' AND w.upload_id IS NOT NULL AND num_nonnulls(w.asset_id,w.playback_id,w.moderation_id)=0)
  OR (w.state IN ('moderation_submitted','human_review','flagged') AND num_nonnulls(w.upload_id,w.asset_id,w.playback_id,w.moderation_id)=4
      AND w.moderation_id ~ '^rjob_[A-Za-z0-9_-]{3,115}$')) THEN RETURN NULL; END IF;
 payload:=jsonb_build_object('source_kind','direct_draft','reel_id',w.reel_id,'owner_id',w.owner_id,
  'draft_id',w.draft_id,'fence',w.fence,'state',w.state,'upload_id',w.upload_id,'asset_id',w.asset_id,
  'playback_id',w.playback_id,'moderation_id',w.moderation_id,'withdrawn',true,'no_new_work',true,
  'excluded_from_catalog',true,'test_asset',b.test_asset,'project_binding',b.project_binding);
 SELECT * INTO x FROM hoopcheck_reel_submission_private.direct_mux_withdrawals WHERE reel_id=p_reel FOR UPDATE;
 IF p_action='claim' AND x.reel_id IS NULL THEN
  INSERT INTO hoopcheck_reel_submission_private.direct_mux_withdrawals(reel_id,snapshot)
   VALUES(p_reel,payload) RETURNING * INTO x;
 END IF;
 IF x.reel_id IS NULL OR x.snapshot IS DISTINCT FROM payload THEN RETURN NULL; END IF;
 payload:=payload||jsonb_build_object('cleanup_fence',x.cleanup_fence);
 IF p_action='claim' THEN IF x.confirmed_at IS NULL THEN RETURN payload; ELSE RETURN NULL; END IF; END IF;
 IF p_lease IS DISTINCT FROM payload THEN RETURN NULL; END IF;
 IF p_action='verify' THEN RETURN to_jsonb(x.confirmed_at IS NULL); END IF;

 CASE w.state
 WHEN 'claimed' THEN expected:=jsonb_build_object('upload','not_issued','asset','not_created','moderation','not_submitted');
 WHEN 'issued' THEN
  IF p_proof->>'upload' NOT IN ('cancelled','timed_out') THEN RETURN NULL; END IF;
  expected:=jsonb_build_object('upload',p_proof->>'upload','asset','not_created','moderation','not_submitted');
 ELSE
  IF p_proof->>'moderation_status' NOT IN ('completed','errored','cancelled') THEN RETURN NULL; END IF;
  expected:=jsonb_build_object('upload','asset_created','asset','absent_confirmed','moderation','terminal_retained_by_mux',
   'moderation_status',p_proof->>'moderation_status');
 END CASE;
 IF p_proof IS DISTINCT FROM expected OR (w.state='issued' AND p_proof->>'upload' IS NULL)
  OR (w.state NOT IN ('claimed','issued') AND p_proof->>'moderation_status' IS NULL) THEN RETURN NULL; END IF;
 IF x.confirmed_at IS NOT NULL THEN RETURN to_jsonb(x.proof=p_proof); END IF;
 UPDATE hoopcheck_reel_submission_private.direct_mux_withdrawals
  SET proof=p_proof,confirmed_at=clock_timestamp() WHERE reel_id=p_reel;
 RETURN 'true'::jsonb;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_mux_withdrawal(text,uuid,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.direct_mux_withdrawal(text,uuid,jsonb,jsonb,text) TO service_role;

CREATE FUNCTION public.bind_direct_reel_mux_test_environment(p_reel uuid,p_fence uuid,p_project text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_reel_submission_private.direct_mux_withdrawal('bind',p_reel,jsonb_build_object('fence',p_fence),NULL,p_project)='true'::jsonb,false)
$f$;
CREATE FUNCTION public.verify_direct_reel_mux_test_environment(p_reel uuid,p_project text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_reel_submission_private.direct_mux_withdrawal('verify_binding',p_reel,NULL,NULL,p_project)='true'::jsonb,false)
$f$;
CREATE FUNCTION public.claim_direct_reel_mux_withdrawal(p_reel uuid,p_project text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.direct_mux_withdrawal('claim',p_reel,NULL,NULL,p_project)
$f$;
CREATE FUNCTION public.verify_direct_reel_mux_withdrawal(p_reel uuid,p_project text,p_lease jsonb) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_reel_submission_private.direct_mux_withdrawal('verify',p_reel,p_lease,NULL,p_project)='true'::jsonb,false)
$f$;
CREATE FUNCTION public.confirm_direct_reel_mux_withdrawal(p_reel uuid,p_project text,p_lease jsonb,p_proof jsonb) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_reel_submission_private.direct_mux_withdrawal('confirm',p_reel,p_lease,p_proof,p_project)='true'::jsonb,false)
$f$;
REVOKE ALL ON FUNCTION public.bind_direct_reel_mux_test_environment(uuid,uuid,text),public.verify_direct_reel_mux_test_environment(uuid,text),public.claim_direct_reel_mux_withdrawal(uuid,text),public.verify_direct_reel_mux_withdrawal(uuid,text,jsonb),public.confirm_direct_reel_mux_withdrawal(uuid,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.bind_direct_reel_mux_test_environment(uuid,uuid,text),public.verify_direct_reel_mux_test_environment(uuid,text),public.claim_direct_reel_mux_withdrawal(uuid,text),public.verify_direct_reel_mux_withdrawal(uuid,text,jsonb),public.confirm_direct_reel_mux_withdrawal(uuid,text,jsonb,jsonb) TO service_role;
COMMIT;

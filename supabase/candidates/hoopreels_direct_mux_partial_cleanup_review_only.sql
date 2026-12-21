-- REVIEW ONLY. Install only in dedicated Reel acceptance; never on production.
BEGIN;
CREATE TABLE hoopcheck_reel_submission_private.direct_mux_partial_actions(
 reel_id uuid NOT NULL REFERENCES hoopcheck_reel_submission_private.direct_work(reel_id) ON DELETE RESTRICT,
 action text NOT NULL CHECK(action IN ('cancel_upload','cancel_job','delete_asset','finish_upload')),
 permit uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 snapshot jsonb NOT NULL,
 plan jsonb NOT NULL,
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 confirmed_at timestamptz,
 PRIMARY KEY(reel_id,action)
);
ALTER TABLE hoopcheck_reel_submission_private.direct_mux_partial_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.direct_mux_partial_actions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.direct_mux_partial_actions FROM PUBLIC,anon,authenticated,service_role;

-- The recovery ledger cannot be reused to advance a withdrawn work item.
CREATE FUNCTION hoopcheck_reel_submission_private.guard_direct_mux_partial_action()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_partial_actions WHERE reel_id=OLD.reel_id)
 THEN RAISE EXCEPTION 'Withdrawn Direct Reel has an isolated recovery reservation' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.guard_direct_mux_partial_action() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER direct_mux_partial_action_guard BEFORE UPDATE ON hoopcheck_reel_submission_private.direct_work
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_reel_submission_private.guard_direct_mux_partial_action();

CREATE FUNCTION hoopcheck_reel_submission_private.direct_mux_partial_action(
 p_operation text,p_reel uuid,p_project text,p_snapshot jsonb,p_action text,p_plan jsonb,p_permit uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE x hoopcheck_reel_submission_private.direct_mux_partial_actions%ROWTYPE;
DECLARE target text;
DECLARE phase text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Reel recovery denied' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('reserve','verify','finish','witness','reconcile_absence') OR
    p_action IS NULL OR p_action NOT IN ('cancel_upload','cancel_job','delete_asset','finish_upload') OR
    p_reel IS NULL OR p_snapshot IS NULL OR
    (p_operation<>'witness' AND jsonb_typeof(p_plan) IS DISTINCT FROM 'object') THEN RETURN NULL; END IF;
 PERFORM FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 PERFORM FROM hoopcheck_reel_submission_private.direct_work WHERE reel_id=p_reel FOR UPDATE;
 PERFORM FROM hoopcheck_reel_submission_private.direct_drafts d
   JOIN hoopcheck_reel_submission_private.direct_work w USING (owner_id,draft_id)
   WHERE w.reel_id=p_reel FOR UPDATE OF d;
 IF public.inspect_direct_reel_mux_partial(p_reel,p_project) IS DISTINCT FROM p_snapshot THEN RETURN NULL; END IF;
 -- A witness only reveals the precise previously verified delete plan. It can
 -- never issue a new permit, return the old permit, or itself acknowledge absence.
 IF p_operation='witness' THEN
  IF p_action<>'delete_asset' OR p_permit IS NOT NULL OR p_plan IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO x FROM hoopcheck_reel_submission_private.direct_mux_partial_actions
   WHERE reel_id=p_reel AND action='delete_asset' AND snapshot=p_snapshot AND confirmed_at IS NULL
     AND reserved_at<=clock_timestamp()-interval '90 seconds';
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN x.plan;
 END IF;
 phase:=p_snapshot->>'state';
 IF coalesce(p_plan->>'uploadId','') !~ '^[A-Za-z0-9_-]{8,120}$' OR
    (phase<>'creating' AND p_plan->>'uploadId' IS DISTINCT FROM p_snapshot->>'upload_id') OR
    EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_partial_actions a
      WHERE a.reel_id=p_reel AND (a.snapshot<>p_snapshot OR
      a.plan->>'uploadId' IS DISTINCT FROM p_plan->>'uploadId' OR
      (a.plan->>'assetId' IS NOT NULL AND a.plan->>'assetId' IS DISTINCT FROM p_plan->>'assetId') OR
      (a.plan->>'jobId' IS NOT NULL AND a.plan->>'jobId' IS DISTINCT FROM p_plan->>'jobId') OR
      a.confirmed_at IS NOT NULL)) THEN RETURN NULL; END IF;
 IF p_action IN ('cancel_job','delete_asset') THEN
  IF phase='creating' OR coalesce(p_plan->>'assetId','') !~ '^[A-Za-z0-9_-]{8,120}$' OR
     (phase='moderation_creating' AND (p_plan->>'assetId' IS DISTINCT FROM p_snapshot->>'asset_id' OR
       coalesce(p_plan->>'jobId','') !~ '^rjob_[A-Za-z0-9_-]{3,115}$')) OR
     (phase<>'moderation_creating' AND p_plan->>'jobId' IS NOT NULL) THEN RETURN NULL; END IF;
  IF p_action='cancel_job' THEN
   IF phase<>'moderation_creating' OR p_plan->>'state' IS DISTINCT FROM 'cancel_exact_job_then_recheck' OR
     coalesce(p_plan->>'jobStatus','') NOT IN ('pending','processing') THEN RETURN NULL; END IF;
   target:=p_plan->>'jobId';
  ELSE
   IF p_plan->>'state' IS DISTINCT FROM 'delete_exact_asset_after_recheck' OR
     (phase='moderation_creating' AND coalesce(p_plan->>'jobStatus','') NOT IN ('completed','errored','cancelled'))
     THEN RETURN NULL; END IF;
   target:=p_plan->>'assetId';
  END IF;
 ELSE
  IF phase='moderation_creating' OR p_plan->>'assetId' IS NOT NULL OR p_plan->>'jobId' IS NOT NULL THEN RETURN NULL; END IF;
  IF p_action='cancel_upload' THEN
   IF p_plan->>'state' IS DISTINCT FROM 'cancel_exact_upload_then_recheck' OR p_plan->>'status' IS DISTINCT FROM 'waiting' THEN RETURN NULL; END IF;
  ELSE
   IF p_plan->>'state' IS DISTINCT FROM 'verify_no_linked_asset' OR
      coalesce(p_plan->>'status','') NOT IN ('cancelled','timed_out','errored') THEN RETURN NULL; END IF;
  END IF;
  target:=p_plan->>'uploadId';
 END IF;
 IF p_operation='reserve' THEN
  IF p_action='finish_upload' OR p_permit IS NOT NULL THEN RETURN NULL; END IF;
  INSERT INTO hoopcheck_reel_submission_private.direct_mux_partial_actions(reel_id,action,snapshot,plan)
    VALUES(p_reel,p_action,p_snapshot,p_plan) ON CONFLICT(reel_id,action) DO NOTHING RETURNING * INTO x;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('id',x.permit,'action',p_action,'target',target);
 END IF;
 IF p_operation='finish' AND p_action='finish_upload' AND p_permit IS NULL THEN
  INSERT INTO hoopcheck_reel_submission_private.direct_mux_partial_actions(reel_id,action,snapshot,plan,confirmed_at)
    VALUES(p_reel,p_action,p_snapshot,p_plan,clock_timestamp()) ON CONFLICT(reel_id,action) DO NOTHING RETURNING * INTO x;
  RETURN to_jsonb(FOUND);
 END IF;
 SELECT * INTO x FROM hoopcheck_reel_submission_private.direct_mux_partial_actions WHERE reel_id=p_reel AND action=p_action;
 IF p_operation='reconcile_absence' THEN
  IF NOT FOUND OR p_action<>'delete_asset' OR p_permit IS NOT NULL OR p_plan IS DISTINCT FROM x.plan OR
      x.reserved_at>clock_timestamp()-interval '90 seconds' THEN RETURN NULL; END IF;
  UPDATE hoopcheck_reel_submission_private.direct_mux_partial_actions SET confirmed_at=clock_timestamp() WHERE permit=x.permit;
  RETURN 'true'::jsonb;
 END IF;
 IF NOT FOUND OR p_permit IS DISTINCT FROM x.permit OR p_plan IS DISTINCT FROM x.plan OR
   x.reserved_at < clock_timestamp()-interval '90 seconds' THEN RETURN NULL; END IF;
 IF p_operation='verify' THEN RETURN 'true'::jsonb; END IF;
 IF p_action<>'delete_asset' THEN RETURN NULL; END IF;
 UPDATE hoopcheck_reel_submission_private.direct_mux_partial_actions SET confirmed_at=clock_timestamp() WHERE permit=p_permit;
 RETURN 'true'::jsonb;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_mux_partial_action(text,uuid,text,jsonb,text,jsonb,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.direct_mux_partial_action(text,uuid,text,jsonb,text,jsonb,uuid)
 TO service_role;
CREATE FUNCTION public.direct_reel_mux_partial_action(
 p_operation text,p_reel uuid,p_project text,p_snapshot jsonb,p_action text,p_plan jsonb,p_permit uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.direct_mux_partial_action(p_operation,p_reel,p_project,p_snapshot,p_action,p_plan,p_permit)
$f$;
REVOKE ALL ON FUNCTION public.direct_reel_mux_partial_action(text,uuid,text,jsonb,text,jsonb,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.direct_reel_mux_partial_action(text,uuid,text,jsonb,text,jsonb,uuid) TO service_role;
COMMIT;

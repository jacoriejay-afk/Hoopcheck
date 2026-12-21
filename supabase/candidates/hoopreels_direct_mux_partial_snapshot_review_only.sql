-- REVIEW ONLY. Read-only evidence, not authority to mutate providers or advance
-- work. Install only after the separately reviewed, stopped test-worker kernel.
BEGIN;
CREATE FUNCTION public.inspect_direct_reel_mux_partial(p_reel uuid,p_project text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE snapshot jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'Direct Reel reconciliation denied' USING ERRCODE='42501'; END IF;
 IF p_reel IS NULL OR p_project IS NULL OR p_project !~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$' THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('reel_id',w.reel_id,'owner_id',w.owner_id,
  'draft_id',w.draft_id,'fence',w.fence,'source_kind','direct_draft','state',w.state,
  'project_binding',b.project_binding,'test_asset',b.test_asset,
  'source_id',w.source_id,'source_version',w.source_version,'source_updated_at',w.source_updated_at,
  'source_sha256',w.approved_sha256,'source_bytes',w.source_bytes,'withdrawn_at',d.withdrawn_at,
  'upload_id',w.upload_id,'asset_id',w.asset_id,'playback_id',w.playback_id,'moderation_id',w.moderation_id,
  'withdrawn',true,'no_new_work',true,'excluded_from_catalog',true,'operator_quiescent',true)
 INTO snapshot
 FROM hoopcheck_reel_submission_private.direct_work w
 JOIN hoopcheck_reel_submission_private.direct_mux_bindings b ON b.reel_id=w.reel_id AND b.work_fence=w.fence
 JOIN hoopcheck_reel_submission_private.direct_drafts d ON d.owner_id=w.owner_id AND d.draft_id=w.draft_id
 JOIN hoopcheck_reel_submission_private.direct_subject_receipts r ON r.reel_id=w.reel_id AND r.owner_id=d.owner_id AND r.draft_id=d.draft_id
 CROSS JOIN hoopcheck_reel_submission_private.config c
 WHERE w.reel_id=p_reel AND b.project_binding=p_project AND b.test_asset IS TRUE
 AND c.singleton AND c.worker_enabled IS FALSE AND c.direct_worker_enabled IS FALSE AND c.publication_enabled IS FALSE
 AND d.withdrawn_at<=statement_timestamp()-interval '15 minutes'
 AND (d.storage_id,d.storage_version,d.storage_updated_at,d.raw_bytes)=(w.source_id,w.source_version,w.source_updated_at,w.source_bytes)
 AND (r.storage_id,r.storage_version,r.storage_updated_at,r.source_sha256)=(w.source_id,w.source_version,w.source_updated_at,w.approved_sha256)
 AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_withdrawals x WHERE x.reel_id=w.reel_id)
 AND (
  (w.state='creating' AND num_nonnulls(w.upload_id,w.asset_id,w.playback_id,w.moderation_id)=0)
  OR (w.state IN ('transferring','transferred') AND w.upload_id ~ '^[A-Za-z0-9_-]{8,120}$'
     AND num_nonnulls(w.asset_id,w.playback_id,w.moderation_id)=0)
  OR (w.state='moderation_creating' AND w.upload_id ~ '^[A-Za-z0-9_-]{8,120}$'
     AND w.asset_id ~ '^[A-Za-z0-9_-]{8,120}$' AND w.playback_id ~ '^[A-Za-z0-9_-]{8,120}$' AND w.moderation_id IS NULL)
 );
 RETURN snapshot;
END $f$;
REVOKE ALL ON FUNCTION public.inspect_direct_reel_mux_partial(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.inspect_direct_reel_mux_partial(uuid,text) TO service_role;
COMMIT;

-- Isolated Test only. Read-only exact stopped candidate; grants no login
-- and does not authorize cleanup or alter any production switches.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE FUNCTION hoopcheck_story_inspection.read_mux_cleanup_candidate(p_job uuid,p_sha text,p_run text,p_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_test_permits%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_cleanup_witness' THEN RETURN NULL;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_test_permits WHERE job_id=p_job AND video_sha256=p_sha AND runner_run=p_run AND runner_sha=p_revision FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NULL OR p.stopped_at>clock_timestamp()-interval '90 seconds'
 OR p.stage NOT BETWEEN 2 AND 4 OR p.upload_id IS NULL OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_cleanup_authorizations WHERE permit_id=p.permit_id)
 THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('permit_id',p.permit_id,'job_id',p.job_id,'scan_id',p.scan_id,'video_sha256',p.video_sha256,'project_ref',p.project_ref,'environment_id',p.environment_id,'stage',p.stage,'upload_id',p.upload_id,'asset_id',p.asset_id,'moderation_id',p.moderation_id,'stopped_at',p.stopped_at,'created_at',p.created_at,'original_run',p.runner_run,'original_sha',p.runner_sha);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.read_mux_cleanup_candidate(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_executor,hoopcheck_story_mux_test_stopper,hoopcheck_story_mux_cleanup_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_mux_cleanup_candidate(uuid,text,text,text) TO hoopcheck_story_mux_cleanup_witness;
COMMIT;

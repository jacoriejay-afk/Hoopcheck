-- REVIEW ONLY: isolated Story Mux Test bound read. No activation, new jobs,
-- provider call or data deletion. Installed only after source/fixture review.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE FUNCTION hoopcheck_story_inspection.read_mux_test_media(p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_sha text,p_run text,p_revision text,p_actor text,p_cap integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.mux_test_config%ROWTYPE;
 p hoopcheck_story_inspection.mux_test_permits%ROWTYPE; lim timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_test_executor' THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.mux_test_config WHERE singleton FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.lifetime_used<>1 OR cfg.lifetime_max<>1 OR p_cap IS NULL OR p_cap NOT BETWEEN 2 AND 100 OR p_cap>cfg.max_us_cents THEN RETURN false;END IF;
 lim:=hoopcheck_story_inspection.mux_test_current_scan(p_job,p_scan,p_fence,p_sha);
 IF lim IS NULL THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NOT NULL OR p.expires_at<=clock_timestamp() OR lim<=clock_timestamp() OR p.stage<>0
 OR (p.job_id,p.scan_id,p.fence,p.video_sha256,p.runner_run,p.runner_sha,p.runner_actor,p.max_us_cents) IS DISTINCT FROM (p_job,p_scan,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 THEN RETURN false;END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.read_mux_test_media(uuid,uuid,uuid,uuid,text,text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_mux_test_media(uuid,uuid,uuid,uuid,text,text,text,text,integer) TO hoopcheck_story_mux_test_executor;
COMMIT;

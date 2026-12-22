-- REVIEW ONLY. Exact single fresh isolated synthetic acceptance after the first
-- stopped create-only attempt was independently observed timed_out without asset.
-- Never run in production. Original config, permit, scan, and burn remain unchanged.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE TABLE hoopcheck_story_inspection.mux_retry_config(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 job_id uuid NOT NULL UNIQUE REFERENCES public.hoop_story_video_jobs(id) ON DELETE RESTRICT CHECK(job_id<>'c9bc1b27-c616-4b7f-9fc1-d1ac38eaa89e'::uuid),
 fence uuid NOT NULL,video_sha256 text NOT NULL CHECK(video_sha256~'^[a-f0-9]{64}$'),
 runner_run text NOT NULL CHECK(runner_run~'^[1-9][0-9]{0,19}$' AND runner_run<>'50873970751'),
 runner_sha text NOT NULL CHECK(runner_sha~'^[a-f0-9]{40}$' AND runner_sha<>'e3016a670f85a3a064a29873e76d3470bd962535'),
 runner_actor text NOT NULL CHECK(runner_actor='336123767'),
 max_us_cents integer NOT NULL CHECK(max_us_cents=100),
 settled_receipt_sha256 text NOT NULL CHECK(settled_receipt_sha256='29592083226d5880206b17c98f62ec99f1e7599212db7584079328edf075fb79'),
 expires_at timestamptz NOT NULL,
 permit_id uuid UNIQUE REFERENCES hoopcheck_story_inspection.mux_test_permits(permit_id) ON DELETE RESTRICT CHECK(permit_id<>'e544adc7-b563-47b7-b6a4-dcaaa23478cf'::uuid)
);
ALTER TABLE hoopcheck_story_inspection.mux_retry_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.mux_retry_config FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_executor,hoopcheck_story_mux_test_stopper;
-- No seed row or active authorization. The operator must first verify exact
-- independent expiry receipt, new signed fixture, owner consent and exact run.
CREATE FUNCTION hoopcheck_story_inspection.mux_retry_original_settled() RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_config WHERE singleton AND NOT enabled AND lifetime_max=1 AND lifetime_used=1 AND max_us_cents=100)
 AND EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id='e544adc7-b563-47b7-b6a4-dcaaa23478cf'::uuid AND job_id='c9bc1b27-c616-4b7f-9fc1-d1ac38eaa89e'::uuid AND scan_id='11c671b9-5b8a-4dc2-b905-fa15748d27e9'::uuid AND runner_run='50873970751' AND runner_sha='e3016a670f85a3a064a29873e76d3470bd962535' AND stage=1 AND stopped_at IS NOT NULL AND expires_at<clock_timestamp() AND upload_id IS NULL AND asset_id IS NULL AND moderation_id IS NULL)
 AND (SELECT count(*) FROM hoopcheck_story_inspection.mux_test_burns WHERE permit_id='e544adc7-b563-47b7-b6a4-dcaaa23478cf'::uuid)=1
 AND EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_burns WHERE permit_id='e544adc7-b563-47b7-b6a4-dcaaa23478cf'::uuid AND stage=1)
 AND NOT EXISTS(SELECT FROM hoopcheck_story_inspection.mux_cleanup_authorizations WHERE permit_id='e544adc7-b563-47b7-b6a4-dcaaa23478cf'::uuid)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.mux_retry_original_settled() FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_executor,hoopcheck_story_mux_test_stopper;
CREATE FUNCTION hoopcheck_story_inspection.arm_mux_retry_permit(p_job uuid,p_scan uuid,p_fence uuid,p_sha text,p_run text,p_revision text,p_actor text,p_review text,p_cap integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.mux_retry_config%ROWTYPE;lim timestamptz;moment timestamptz;deadline timestamptz;new_id uuid;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_test_admitter'
 OR p_run IS NULL OR p_run!~'^[1-9][0-9]{0,19}$' OR p_revision IS NULL OR p_revision!~'^[a-f0-9]{40}$'
 OR p_actor IS DISTINCT FROM '336123767' OR p_review IS NULL OR p_review!~'^[A-Za-z0-9_-]{8,120}$'
 OR p_cap IS NULL OR p_cap NOT BETWEEN 1 AND 100 THEN RETURN NULL;END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.mux_retry_config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.permit_id IS NOT NULL OR cfg.expires_at<=clock_timestamp()
 OR (cfg.job_id,cfg.fence,cfg.video_sha256,cfg.runner_run,cfg.runner_sha,cfg.runner_actor,cfg.max_us_cents) IS DISTINCT FROM (p_job,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 OR p_review IS DISTINCT FROM 'story-review-'||p_run OR NOT hoopcheck_story_inspection.mux_retry_original_settled()
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id<>'e544adc7-b563-47b7-b6a4-dcaaa23478cf'::uuid) THEN RETURN NULL;END IF;
 lim:=hoopcheck_story_inspection.mux_test_current_scan(p_job,p_scan,p_fence,p_sha);
 moment:=clock_timestamp();
 IF lim IS NULL OR lim<=moment+interval '15 seconds' THEN RETURN NULL;END IF;
 deadline:=least(lim,cfg.expires_at,moment+interval '5 minutes');
 IF deadline<=moment+interval '15 seconds' THEN RETURN NULL;END IF;new_id:=gen_random_uuid();
 INSERT INTO hoopcheck_story_inspection.mux_test_permits(permit_id,job_id,scan_id,fence,video_sha256,project_ref,environment_id,runner_run,runner_sha,runner_actor,review_ref,max_us_cents,created_at,expires_at)
 VALUES(new_id,p_job,p_scan,p_fence,p_sha,'oibsppyngtbfaitlxlvl','imgi34',p_run,p_revision,p_actor,p_review,p_cap,moment,deadline);
 UPDATE hoopcheck_story_inspection.mux_retry_config SET permit_id=new_id WHERE singleton AND permit_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Retry one-use CAS mismatch';END IF;
 RETURN jsonb_build_object('permit_id',new_id,'test_only',true,'job_id',p_job,'scan_id',p_scan,'video_sha256',p_sha,'max_assets',1,'max_moderation_jobs',1,'max_question_jobs',1,'max_us_cents',p_cap,'expires_at',deadline);
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.reserve_mux_retry_mutation(p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_sha text,p_run text,p_revision text,p_actor text,p_cap integer,p_stage text,p_upload text,p_asset text,p_moderation text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.mux_retry_config%ROWTYPE;p hoopcheck_story_inspection.mux_test_permits%ROWTYPE;next_stage integer;moment timestamptz;lim timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_test_executor' THEN RETURN false;END IF;
 next_stage:=CASE p_stage WHEN 'upload_create' THEN 1 WHEN 'upload_transfer' THEN 2 WHEN 'moderation_create' THEN 3 WHEN 'policy_create' THEN 4 ELSE NULL END;
 IF next_stage IS NULL THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.mux_retry_config WHERE singleton FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.permit_id IS DISTINCT FROM p_permit OR cfg.expires_at<=clock_timestamp()
 OR (cfg.job_id,cfg.fence,cfg.video_sha256,cfg.runner_run,cfg.runner_sha,cfg.runner_actor,cfg.max_us_cents) IS DISTINCT FROM (p_job,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 OR NOT hoopcheck_story_inspection.mux_retry_original_settled() THEN RETURN false;END IF;
 lim:=hoopcheck_story_inspection.mux_test_current_scan(p_job,p_scan,p_fence,p_sha);
 IF lim IS NULL THEN RETURN false;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id=p_permit FOR UPDATE;
 moment:=clock_timestamp();
 IF NOT FOUND OR p.stopped_at IS NOT NULL OR p.expires_at<=moment OR lim<=moment
 OR (p.job_id,p.scan_id,p.fence,p.video_sha256,p.runner_run,p.runner_sha,p.runner_actor,p.max_us_cents) IS DISTINCT FROM (p_job,p_scan,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 OR p.stage<>next_stage-1 THEN RETURN false;END IF;
 IF next_stage=1 AND (p_upload IS NOT NULL OR p_asset IS NOT NULL OR p_moderation IS NOT NULL) THEN RETURN false;END IF;
 IF next_stage=2 AND (p_upload IS NULL OR p_upload!~'^[A-Za-z0-9_-]{8,120}$' OR p_asset IS NOT NULL OR p_moderation IS NOT NULL) THEN RETURN false;END IF;
 IF next_stage=3 AND (p_upload IS DISTINCT FROM p.upload_id OR p_asset IS NULL OR p_asset!~'^[A-Za-z0-9_-]{8,120}$' OR p_moderation IS NOT NULL) THEN RETURN false;END IF;
 IF next_stage=4 AND (p_upload IS DISTINCT FROM p.upload_id OR p_asset IS DISTINCT FROM p.asset_id OR p_moderation IS NULL OR p_moderation!~'^[A-Za-z0-9_-]{8,120}$') THEN RETURN false;END IF;
 INSERT INTO hoopcheck_story_inspection.mux_test_burns(permit_id,stage,reserved_at) VALUES(p_permit,next_stage,moment) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.mux_test_permits SET stage=next_stage,upload_id=coalesce(p.upload_id,p_upload),asset_id=coalesce(p.asset_id,p_asset),moderation_id=coalesce(p.moderation_id,p_moderation) WHERE permit_id=p_permit AND stage=next_stage-1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Story test burn CAS mismatch';END IF;
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.read_mux_retry_media(p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_sha text,p_run text,p_revision text,p_actor text,p_cap integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.mux_retry_config%ROWTYPE;
 p hoopcheck_story_inspection.mux_test_permits%ROWTYPE; lim timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_test_executor' THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.mux_retry_config WHERE singleton FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.permit_id IS DISTINCT FROM p_permit OR cfg.expires_at<=clock_timestamp()
 OR (cfg.job_id,cfg.fence,cfg.video_sha256,cfg.runner_run,cfg.runner_sha,cfg.runner_actor,cfg.max_us_cents) IS DISTINCT FROM (p_job,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 OR NOT hoopcheck_story_inspection.mux_retry_original_settled() THEN RETURN false;END IF;
 lim:=hoopcheck_story_inspection.mux_test_current_scan(p_job,p_scan,p_fence,p_sha);
 IF lim IS NULL THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NOT NULL OR p.expires_at<=clock_timestamp() OR lim<=clock_timestamp() OR p.stage<>0
 OR (p.job_id,p.scan_id,p.fence,p.video_sha256,p.runner_run,p.runner_sha,p.runner_actor,p.max_us_cents) IS DISTINCT FROM (p_job,p_scan,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 THEN RETURN false;END IF;
 RETURN true;
END $f$;

REVOKE ALL ON FUNCTION hoopcheck_story_inspection.arm_mux_retry_permit(uuid,uuid,uuid,text,text,text,text,text,integer),hoopcheck_story_inspection.reserve_mux_retry_mutation(uuid,uuid,uuid,uuid,text,text,text,text,integer,text,text,text,text),hoopcheck_story_inspection.read_mux_retry_media(uuid,uuid,uuid,uuid,text,text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_executor,hoopcheck_story_mux_test_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.arm_mux_retry_permit(uuid,uuid,uuid,text,text,text,text,text,integer) TO hoopcheck_story_mux_test_admitter;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.reserve_mux_retry_mutation(uuid,uuid,uuid,uuid,text,text,text,text,integer,text,text,text,text),hoopcheck_story_inspection.read_mux_retry_media(uuid,uuid,uuid,uuid,text,text,text,text,integer) TO hoopcheck_story_mux_test_executor;
COMMIT;

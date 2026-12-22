-- Review-only second, separately approved spoken synthetic Mux test. Old permits are never altered or reused.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
-- REVIEW ONLY / isolated Test project. No production install.
-- This is a durable reservation boundary, not a live cost estimate, provider
-- witness, credential installation, OIDC broker, or cleanup authorization.



CREATE ROLE hoopcheck_story_mux_audio_test_admitter NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE ROLE hoopcheck_story_mux_audio_test_executor NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE ROLE hoopcheck_story_mux_audio_test_stopper NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE TABLE hoopcheck_story_inspection.mux_audio_test_config(
 singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false,
 lifetime_max integer NOT NULL DEFAULT 0 CHECK(lifetime_max BETWEEN 0 AND 1),
 lifetime_used integer NOT NULL DEFAULT 0 CHECK(lifetime_used BETWEEN 0 AND 1),
 max_us_cents integer NOT NULL DEFAULT 0 CHECK(max_us_cents BETWEEN 0 AND 100)
);
INSERT INTO hoopcheck_story_inspection.mux_audio_test_config(singleton) VALUES(true);
CREATE TABLE hoopcheck_story_inspection.mux_audio_test_permits(
 permit_id uuid PRIMARY KEY,job_id uuid NOT NULL UNIQUE REFERENCES public.hoop_story_video_jobs(id) ON DELETE RESTRICT,
 scan_id uuid NOT NULL UNIQUE REFERENCES hoopcheck_story_inspection.machine_scans(scan_id) ON DELETE RESTRICT,
 fence uuid NOT NULL,video_sha256 text NOT NULL CHECK(video_sha256~'^[0-9a-f]{64}$'),
 project_ref text NOT NULL CHECK(project_ref='oibsppyngtbfaitlxlvl'),environment_id text NOT NULL CHECK(environment_id='imgi34'),
 runner_run text NOT NULL CHECK(runner_run~'^[1-9][0-9]{0,19}$'),runner_sha text NOT NULL CHECK(runner_sha~'^[a-f0-9]{40}$'),
 runner_actor text NOT NULL CHECK(runner_actor='336123767'),review_ref text NOT NULL CHECK(review_ref~'^[A-Za-z0-9_-]{8,120}$'),
 max_us_cents integer NOT NULL CHECK(max_us_cents BETWEEN 1 AND 100),
 created_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,stopped_at timestamptz,
 stage integer NOT NULL DEFAULT 0 CHECK(stage BETWEEN 0 AND 4),
 upload_id text CHECK(upload_id~'^[A-Za-z0-9_-]{8,120}$'),asset_id text CHECK(asset_id~'^[A-Za-z0-9_-]{8,120}$'),
 moderation_id text CHECK(moderation_id~'^[A-Za-z0-9_-]{8,120}$'),
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '5 minutes'),
 CHECK((stage>=2)=(upload_id IS NOT NULL) AND (stage>=3)=(asset_id IS NOT NULL) AND (stage=4)=(moderation_id IS NOT NULL))
);
CREATE TABLE hoopcheck_story_inspection.mux_audio_test_burns(
 permit_id uuid NOT NULL REFERENCES hoopcheck_story_inspection.mux_audio_test_permits(permit_id) ON DELETE RESTRICT,
 stage integer NOT NULL CHECK(stage BETWEEN 1 AND 4),reserved_at timestamptz NOT NULL,
 PRIMARY KEY(permit_id,stage)
);
ALTER TABLE hoopcheck_story_inspection.mux_audio_test_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.mux_audio_test_permits ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.mux_audio_test_burns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.mux_audio_test_config,hoopcheck_story_inspection.mux_audio_test_permits,hoopcheck_story_inspection.mux_audio_test_burns
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_executor,hoopcheck_story_mux_audio_test_stopper;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_executor,hoopcheck_story_mux_audio_test_stopper;
-- Revalidate the same fenced transcode and source/object versions under the
-- existing output-current predicate. Caller acquires config before this lock.
CREATE FUNCTION hoopcheck_story_inspection.mux_audio_test_current_scan(p_job uuid,p_scan uuid,p_fence uuid,p_sha text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;t hoopcheck_story_inspection.transcodes%ROWTYPE;s hoopcheck_story_inspection.machine_scans%ROWTYPE;
BEGIN
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND id='6a2b35de-5e8a-495e-bf9f-d7c366661d24'::uuid AND state='awaiting_moderation' AND inspection_state='verified' AND inspected_audio AND inspected_duration_ms=4345 AND inspected_sha256='e7dc24cf74323572044531e61644270737a34d7d621381d69addcc64c0deceec' FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' AND fence=p_fence FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.output_current(j,t) THEN RETURN NULL;END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=j.id AND scan_id=p_scan AND decision='claimed' AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR s.video_sha256 IS DISTINCT FROM p_sha OR s.video_sha256 IS DISTINCT FROM 'a321de481cfd7e65136d2b9b60b3829d446bfb0ce74242b92595af5f99e061a4' OR s.thumbnail_sha256 IS DISTINCT FROM '489a81605e518537a1125d7efee37d4121fc40c9ad98dbf0059982573f303306' OR
 (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,s.thumbnail_version,s.thumbnail_sha256,s.audio)
 IS DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio)
 THEN RETURN NULL;END IF;
 RETURN s.expires_at;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.mux_audio_test_current_scan(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_executor,hoopcheck_story_mux_audio_test_stopper;
-- Independent admission is intentionally disconnected from GitHub/OIDC.
-- The actual broker must verify signed run identity, exact owner approval,
-- synthetic fixture consent, project and spend/cleanup prerequisites.
CREATE FUNCTION hoopcheck_story_inspection.arm_mux_audio_test_permit(p_job uuid,p_scan uuid,p_fence uuid,p_sha text,p_run text,p_revision text,p_actor text,p_review text,p_cap integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.mux_audio_test_config%ROWTYPE;lim timestamptz;moment timestamptz;deadline timestamptz;new_id uuid;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_test_admitter'
 OR p_run IS NULL OR p_run!~'^[1-9][0-9]{0,19}$' OR p_revision IS NULL OR p_revision!~'^[a-f0-9]{40}$'
 OR p_actor IS DISTINCT FROM '336123767' OR p_review IS NULL OR p_review!~'^[A-Za-z0-9_-]{8,120}$'
 OR p_cap IS NULL OR p_cap NOT BETWEEN 1 AND 100 THEN RETURN NULL;END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.mux_audio_test_config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.lifetime_max<>1 OR cfg.lifetime_used<>0 OR cfg.max_us_cents<p_cap THEN RETURN NULL;END IF;
 IF EXISTS(SELECT FROM hoopcheck_story_inspection.mux_audio_test_permits) OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_config WHERE enabled) OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits WHERE stopped_at IS NULL) THEN RETURN NULL;END IF;
 lim:=hoopcheck_story_inspection.mux_audio_test_current_scan(p_job,p_scan,p_fence,p_sha);
 moment:=clock_timestamp();
 IF lim IS NULL OR lim<=moment+interval '15 seconds' THEN RETURN NULL;END IF;
 deadline:=least(lim,moment+interval '5 minutes');new_id:=gen_random_uuid();
 INSERT INTO hoopcheck_story_inspection.mux_audio_test_permits(permit_id,job_id,scan_id,fence,video_sha256,project_ref,environment_id,runner_run,runner_sha,runner_actor,review_ref,max_us_cents,created_at,expires_at)
 VALUES(new_id,p_job,p_scan,p_fence,p_sha,'oibsppyngtbfaitlxlvl','imgi34',p_run,p_revision,p_actor,p_review,p_cap,moment,deadline);
 UPDATE hoopcheck_story_inspection.mux_audio_test_config SET lifetime_used=1 WHERE singleton;
 RETURN jsonb_build_object('permit_id',new_id,'test_only',true,'job_id',p_job,'scan_id',p_scan,'video_sha256',p_sha,'max_assets',1,'max_moderation_jobs',1,'max_question_jobs',1,'max_us_cents',p_cap,'expires_at',deadline);
END $f$;
-- One CAS per external mutation. IDs below are the trusted adapter's
-- correlated observations, NOT independent provider witnesses. Unknown
-- outcomes remain burned and held; no retry/reset/recycle endpoint exists.
CREATE FUNCTION hoopcheck_story_inspection.reserve_mux_audio_test_mutation(p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_sha text,p_run text,p_revision text,p_actor text,p_cap integer,p_stage text,p_upload text,p_asset text,p_moderation text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.mux_audio_test_config%ROWTYPE;p hoopcheck_story_inspection.mux_audio_test_permits%ROWTYPE;next_stage integer;moment timestamptz;lim timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_test_executor' THEN RETURN false;END IF;
 next_stage:=CASE p_stage WHEN 'upload_create' THEN 1 WHEN 'upload_transfer' THEN 2 WHEN 'moderation_create' THEN 3 WHEN 'policy_create' THEN 4 ELSE NULL END;
 IF next_stage IS NULL THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.mux_audio_test_config WHERE singleton FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.lifetime_used<>1 OR cfg.lifetime_max<>1 OR p_cap IS NULL OR p_cap<1 OR p_cap>cfg.max_us_cents THEN RETURN false;END IF;
 lim:=hoopcheck_story_inspection.mux_audio_test_current_scan(p_job,p_scan,p_fence,p_sha);
 IF lim IS NULL THEN RETURN false;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE permit_id=p_permit FOR UPDATE;
 moment:=clock_timestamp();
 IF NOT FOUND OR p.stopped_at IS NOT NULL OR p.expires_at<=moment OR lim<=moment
 OR (p.job_id,p.scan_id,p.fence,p.video_sha256,p.runner_run,p.runner_sha,p.runner_actor,p.max_us_cents) IS DISTINCT FROM (p_job,p_scan,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 OR p.stage<>next_stage-1 THEN RETURN false;END IF;
 IF next_stage=1 AND (p_upload IS NOT NULL OR p_asset IS NOT NULL OR p_moderation IS NOT NULL) THEN RETURN false;END IF;
 IF next_stage=2 AND (p_upload IS NULL OR p_upload!~'^[A-Za-z0-9_-]{8,120}$' OR p_asset IS NOT NULL OR p_moderation IS NOT NULL) THEN RETURN false;END IF;
 IF next_stage=3 AND (p_upload IS DISTINCT FROM p.upload_id OR p_asset IS NULL OR p_asset!~'^[A-Za-z0-9_-]{8,120}$' OR p_moderation IS NOT NULL) THEN RETURN false;END IF;
 IF next_stage=4 AND (p_upload IS DISTINCT FROM p.upload_id OR p_asset IS DISTINCT FROM p.asset_id OR p_moderation IS NULL OR p_moderation!~'^[A-Za-z0-9_-]{8,120}$') THEN RETURN false;END IF;
 INSERT INTO hoopcheck_story_inspection.mux_audio_test_burns(permit_id,stage,reserved_at) VALUES(p_permit,next_stage,moment) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.mux_audio_test_permits SET stage=next_stage,upload_id=coalesce(p.upload_id,p_upload),asset_id=coalesce(p.asset_id,p_asset),moderation_id=coalesce(p.moderation_id,p_moderation) WHERE permit_id=p_permit AND stage=next_stage-1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Story test burn CAS mismatch';END IF;
 RETURN true;
END $f$;
-- Independent stop; does not erase history, refund budget, remove provider
-- media, or authorize another call. Already burned in-flight work is held.
CREATE FUNCTION hoopcheck_story_inspection.stop_mux_audio_test_permit(p_permit uuid,p_run text,p_revision text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_test_stopper' THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.mux_audio_test_permits SET stopped_at=coalesce(stopped_at,clock_timestamp())
 WHERE permit_id=p_permit AND runner_run=p_run AND runner_sha=p_revision;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.arm_mux_audio_test_permit(uuid,uuid,uuid,text,text,text,text,text,integer),hoopcheck_story_inspection.reserve_mux_audio_test_mutation(uuid,uuid,uuid,uuid,text,text,text,text,integer,text,text,text,text),hoopcheck_story_inspection.stop_mux_audio_test_permit(uuid,text,text)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_executor,hoopcheck_story_mux_audio_test_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.arm_mux_audio_test_permit(uuid,uuid,uuid,text,text,text,text,text,integer) TO hoopcheck_story_mux_audio_test_admitter;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.reserve_mux_audio_test_mutation(uuid,uuid,uuid,uuid,text,text,text,text,integer,text,text,text,text) TO hoopcheck_story_mux_audio_test_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.stop_mux_audio_test_permit(uuid,text,text) TO hoopcheck_story_mux_audio_test_stopper;

-- REVIEW ONLY: isolated Story Mux Test bound read. No activation, new jobs,
-- provider call or data deletion. Installed only after source/fixture review.



CREATE FUNCTION hoopcheck_story_inspection.read_mux_audio_test_media(p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_sha text,p_run text,p_revision text,p_actor text,p_cap integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.mux_audio_test_config%ROWTYPE;
 p hoopcheck_story_inspection.mux_audio_test_permits%ROWTYPE; lim timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_test_executor' THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.mux_audio_test_config WHERE singleton FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.lifetime_used<>1 OR cfg.lifetime_max<>1 OR p_cap IS NULL OR p_cap NOT BETWEEN 2 AND 100 OR p_cap>cfg.max_us_cents THEN RETURN false;END IF;
 lim:=hoopcheck_story_inspection.mux_audio_test_current_scan(p_job,p_scan,p_fence,p_sha);
 IF lim IS NULL THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NOT NULL OR p.expires_at<=clock_timestamp() OR lim<=clock_timestamp() OR p.stage<>0
 OR (p.job_id,p.scan_id,p.fence,p.video_sha256,p.runner_run,p.runner_sha,p.runner_actor,p.max_us_cents) IS DISTINCT FROM (p_job,p_scan,p_fence,p_sha,p_run,p_revision,p_actor,p_cap)
 THEN RETURN false;END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.read_mux_audio_test_media(uuid,uuid,uuid,uuid,text,text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_mux_audio_test_media(uuid,uuid,uuid,uuid,text,text,text,text,integer) TO hoopcheck_story_mux_audio_test_executor;

-- REVIEW ONLY / isolated Story test. No production install, live credential,
-- automatic cleanup, publication, or provider job erasure claim.



CREATE ROLE hoopcheck_story_mux_audio_cleanup_witness NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE ROLE hoopcheck_story_mux_audio_cleanup_executor NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE TABLE hoopcheck_story_inspection.mux_audio_cleanup_config(
 singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_story_inspection.mux_audio_cleanup_config(singleton) VALUES(true);
CREATE TABLE hoopcheck_story_inspection.mux_audio_cleanup_authorizations(
 witness_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 permit_id uuid NOT NULL UNIQUE REFERENCES hoopcheck_story_inspection.mux_audio_test_permits(permit_id) ON DELETE RESTRICT,
 cleanup_run text NOT NULL CHECK(cleanup_run~'^[1-9][0-9]{0,19}$'),
 cleanup_sha text NOT NULL CHECK(cleanup_sha~'^[a-f0-9]{40}$'),
 cleanup_actor text NOT NULL CHECK(cleanup_actor='336123767'),
 review_ref text NOT NULL CHECK(review_ref~'^[A-Za-z0-9_-]{8,120}$'),
 settlement_sha256 text NOT NULL CHECK(settlement_sha256~'^[a-f0-9]{64}$'),
 runner_completed_at timestamptz NOT NULL,
 observed_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 action text NOT NULL CHECK(action IN ('cancel_upload','delete_asset')),
 burned_at timestamptz,
 CHECK(expires_at>observed_at AND expires_at<=observed_at+interval '5 minutes'),
 CHECK(runner_completed_at<=observed_at-interval '90 seconds')
);
ALTER TABLE hoopcheck_story_inspection.mux_audio_cleanup_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.mux_audio_cleanup_authorizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.mux_audio_cleanup_config,hoopcheck_story_inspection.mux_audio_cleanup_authorizations FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_mux_audio_cleanup_witness,hoopcheck_story_mux_audio_cleanup_executor,hoopcheck_story_mux_audio_test_executor,hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_stopper;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_mux_audio_cleanup_witness,hoopcheck_story_mux_audio_cleanup_executor;
-- Only a separately authenticated witness broker may attest that the exact
-- original GitHub run completed, provider operations settled, and the exact
-- synthetic target was independently observed. This SQL does not verify an
-- OIDC token or provider API response; do not grant a login until broker proof.
CREATE FUNCTION hoopcheck_story_inspection.authorize_mux_audio_cleanup(p_permit uuid,p_original_run text,p_original_sha text,p_cleanup_run text,p_cleanup_sha text,p_cleanup_actor text,p_review text,p_settlement_sha text,p_completed timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_audio_test_permits%ROWTYPE;moment timestamptz;w uuid;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_cleanup_witness' OR p_cleanup_actor IS DISTINCT FROM '336123767'
 OR p_cleanup_run IS NULL OR p_cleanup_run!~'^[1-9][0-9]{0,19}$' OR p_cleanup_run IS NOT DISTINCT FROM p_original_run
 OR p_cleanup_sha IS NULL OR p_cleanup_sha!~'^[a-f0-9]{40}$' OR p_review IS NULL OR p_review!~'^[A-Za-z0-9_-]{8,120}$'
 OR p_settlement_sha IS NULL OR p_settlement_sha!~'^[a-f0-9]{64}$' THEN RETURN NULL;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_audio_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE permit_id=p_permit FOR UPDATE;
 moment:=clock_timestamp();
 IF NOT FOUND OR p.stopped_at IS NULL OR p_completed IS NULL OR p_completed<p.created_at OR p_completed>moment-interval '90 seconds'
 OR p.stopped_at>moment-interval '90 seconds' OR (p.runner_run,p.runner_sha) IS DISTINCT FROM (p_original_run,p_original_sha)
 OR p.stage NOT BETWEEN 2 AND 4 OR p.upload_id IS NULL THEN RETURN NULL;END IF;
 INSERT INTO hoopcheck_story_inspection.mux_audio_cleanup_authorizations(permit_id,cleanup_run,cleanup_sha,cleanup_actor,review_ref,settlement_sha256,runner_completed_at,observed_at,expires_at,action)
 VALUES(p.permit_id,p_cleanup_run,p_cleanup_sha,p_cleanup_actor,p_review,p_settlement_sha,p_completed,moment,moment+interval '5 minutes',CASE WHEN p.stage=2 THEN 'cancel_upload' ELSE 'delete_asset' END)
 ON CONFLICT(permit_id) DO NOTHING RETURNING witness_id INTO w;
 RETURN w;
END $f$;
-- Bound read for the cleanup transport. No generic SQL or arbitrary provider
-- identifiers are exposed. After a burn the same run can read its witness
-- for readback, but the one-use reservation cannot be repeated.
CREATE FUNCTION hoopcheck_story_inspection.read_mux_audio_cleanup_witness(p_witness uuid,p_permit uuid,p_run text,p_rev text,p_actor text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_audio_test_permits%ROWTYPE;w hoopcheck_story_inspection.mux_audio_cleanup_authorizations%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_cleanup_executor' THEN RETURN NULL;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_audio_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO w FROM hoopcheck_story_inspection.mux_audio_cleanup_authorizations WHERE witness_id=p_witness AND permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR (w.cleanup_run,w.cleanup_sha,w.cleanup_actor) IS DISTINCT FROM (p_run,p_rev,p_actor) OR w.expires_at<=clock_timestamp() THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('permit_id',p.permit_id,'job_id',p.job_id,'scan_id',p.scan_id,'video_sha256',p.video_sha256,'project_ref',p.project_ref,'environment_id',p.environment_id,'stage',p.stage,'upload_id',p.upload_id,'asset_id',p.asset_id,'moderation_id',p.moderation_id,'stopped_at',p.stopped_at,'inflight_settled',true);
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.reserve_mux_audio_cleanup(p_witness uuid,p_permit uuid,p_run text,p_rev text,p_actor text,p_job uuid,p_scan uuid,p_sha text,p_upload text,p_asset text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_audio_test_permits%ROWTYPE;w hoopcheck_story_inspection.mux_audio_cleanup_authorizations%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_cleanup_executor' THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_audio_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NULL OR (p.job_id,p.scan_id,p.video_sha256,p.upload_id,p.asset_id) IS DISTINCT FROM (p_job,p_scan,p_sha,p_upload,p_asset) THEN RETURN false;END IF;
 SELECT * INTO w FROM hoopcheck_story_inspection.mux_audio_cleanup_authorizations WHERE witness_id=p_witness AND permit_id=p_permit FOR UPDATE;
 IF NOT FOUND OR (w.cleanup_run,w.cleanup_sha,w.cleanup_actor,w.action) IS DISTINCT FROM (p_run,p_rev,p_actor,p_action) OR w.expires_at<=clock_timestamp() OR w.burned_at IS NOT NULL THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.mux_audio_cleanup_authorizations SET burned_at=clock_timestamp() WHERE witness_id=p_witness AND burned_at IS NULL;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.authorize_mux_audio_cleanup(uuid,text,text,text,text,text,text,text,timestamptz),hoopcheck_story_inspection.read_mux_audio_cleanup_witness(uuid,uuid,text,text,text),hoopcheck_story_inspection.reserve_mux_audio_cleanup(uuid,uuid,text,text,text,uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_executor,hoopcheck_story_mux_audio_test_stopper,hoopcheck_story_mux_audio_cleanup_witness,hoopcheck_story_mux_audio_cleanup_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.authorize_mux_audio_cleanup(uuid,text,text,text,text,text,text,text,timestamptz) TO hoopcheck_story_mux_audio_cleanup_witness;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_mux_audio_cleanup_witness(uuid,uuid,text,text,text),hoopcheck_story_inspection.reserve_mux_audio_cleanup(uuid,uuid,text,text,text,uuid,uuid,text,text,text,text) TO hoopcheck_story_mux_audio_cleanup_executor;

-- Isolated Test only. Read-only exact stopped candidate; grants no login
-- and does not authorize cleanup or alter any production switches.



CREATE FUNCTION hoopcheck_story_inspection.read_mux_audio_cleanup_candidate(p_job uuid,p_sha text,p_run text,p_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_audio_test_permits%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_audio_cleanup_witness' THEN RETURN NULL;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_audio_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE job_id=p_job AND video_sha256=p_sha AND runner_run=p_run AND runner_sha=p_revision FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NULL OR p.stopped_at>clock_timestamp()-interval '90 seconds'
 OR p.stage NOT BETWEEN 2 AND 4 OR p.upload_id IS NULL OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_audio_cleanup_authorizations WHERE permit_id=p.permit_id)
 THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('permit_id',p.permit_id,'job_id',p.job_id,'scan_id',p.scan_id,'video_sha256',p.video_sha256,'project_ref',p.project_ref,'environment_id',p.environment_id,'stage',p.stage,'upload_id',p.upload_id,'asset_id',p.asset_id,'moderation_id',p.moderation_id,'stopped_at',p.stopped_at,'created_at',p.created_at,'original_run',p.runner_run,'original_sha',p.runner_sha);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.read_mux_audio_cleanup_candidate(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_mux_audio_test_admitter,hoopcheck_story_mux_audio_test_executor,hoopcheck_story_mux_audio_test_stopper,hoopcheck_story_mux_audio_cleanup_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_mux_audio_cleanup_candidate(uuid,text,text,text) TO hoopcheck_story_mux_audio_cleanup_witness;

COMMIT;

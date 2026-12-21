-- REVIEW ONLY / isolated Story test. No production install, live credential,
-- automatic cleanup, publication, or provider job erasure claim.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE ROLE hoopcheck_story_mux_cleanup_witness NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE ROLE hoopcheck_story_mux_cleanup_executor NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE TABLE hoopcheck_story_inspection.mux_cleanup_config(
 singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_story_inspection.mux_cleanup_config(singleton) VALUES(true);
CREATE TABLE hoopcheck_story_inspection.mux_cleanup_authorizations(
 witness_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 permit_id uuid NOT NULL UNIQUE REFERENCES hoopcheck_story_inspection.mux_test_permits(permit_id) ON DELETE RESTRICT,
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
ALTER TABLE hoopcheck_story_inspection.mux_cleanup_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.mux_cleanup_authorizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.mux_cleanup_config,hoopcheck_story_inspection.mux_cleanup_authorizations FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_mux_cleanup_witness,hoopcheck_story_mux_cleanup_executor,hoopcheck_story_mux_test_executor,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_stopper;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_mux_cleanup_witness,hoopcheck_story_mux_cleanup_executor;
-- Only a separately authenticated witness broker may attest that the exact
-- original GitHub run completed, provider operations settled, and the exact
-- synthetic target was independently observed. This SQL does not verify an
-- OIDC token or provider API response; do not grant a login until broker proof.
CREATE FUNCTION hoopcheck_story_inspection.authorize_mux_cleanup(p_permit uuid,p_original_run text,p_original_sha text,p_cleanup_run text,p_cleanup_sha text,p_cleanup_actor text,p_review text,p_settlement_sha text,p_completed timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_test_permits%ROWTYPE;moment timestamptz;w uuid;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_cleanup_witness' OR p_cleanup_actor IS DISTINCT FROM '336123767'
 OR p_cleanup_run IS NULL OR p_cleanup_run!~'^[1-9][0-9]{0,19}$' OR p_cleanup_run IS NOT DISTINCT FROM p_original_run
 OR p_cleanup_sha IS NULL OR p_cleanup_sha!~'^[a-f0-9]{40}$' OR p_review IS NULL OR p_review!~'^[A-Za-z0-9_-]{8,120}$'
 OR p_settlement_sha IS NULL OR p_settlement_sha!~'^[a-f0-9]{64}$' THEN RETURN NULL;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id=p_permit FOR UPDATE;
 moment:=clock_timestamp();
 IF NOT FOUND OR p.stopped_at IS NULL OR p_completed IS NULL OR p_completed<p.created_at OR p_completed>moment-interval '90 seconds'
 OR p.stopped_at>moment-interval '90 seconds' OR (p.runner_run,p.runner_sha) IS DISTINCT FROM (p_original_run,p_original_sha)
 OR p.stage NOT BETWEEN 2 AND 4 OR p.upload_id IS NULL THEN RETURN NULL;END IF;
 INSERT INTO hoopcheck_story_inspection.mux_cleanup_authorizations(permit_id,cleanup_run,cleanup_sha,cleanup_actor,review_ref,settlement_sha256,runner_completed_at,observed_at,expires_at,action)
 VALUES(p.permit_id,p_cleanup_run,p_cleanup_sha,p_cleanup_actor,p_review,p_settlement_sha,p_completed,moment,moment+interval '5 minutes',CASE WHEN p.stage=2 THEN 'cancel_upload' ELSE 'delete_asset' END)
 ON CONFLICT(permit_id) DO NOTHING RETURNING witness_id INTO w;
 RETURN w;
END $f$;
-- Bound read for the cleanup transport. No generic SQL or arbitrary provider
-- identifiers are exposed. After a burn the same run can read its witness
-- for readback, but the one-use reservation cannot be repeated.
CREATE FUNCTION hoopcheck_story_inspection.read_mux_cleanup_witness(p_witness uuid,p_permit uuid,p_run text,p_rev text,p_actor text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_test_permits%ROWTYPE;w hoopcheck_story_inspection.mux_cleanup_authorizations%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_cleanup_executor' THEN RETURN NULL;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO w FROM hoopcheck_story_inspection.mux_cleanup_authorizations WHERE witness_id=p_witness AND permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR (w.cleanup_run,w.cleanup_sha,w.cleanup_actor) IS DISTINCT FROM (p_run,p_rev,p_actor) OR w.expires_at<=clock_timestamp() THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('permit_id',p.permit_id,'job_id',p.job_id,'scan_id',p.scan_id,'video_sha256',p.video_sha256,'project_ref',p.project_ref,'environment_id',p.environment_id,'stage',p.stage,'upload_id',p.upload_id,'asset_id',p.asset_id,'moderation_id',p.moderation_id,'stopped_at',p.stopped_at,'inflight_settled',true);
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.reserve_mux_cleanup(p_witness uuid,p_permit uuid,p_run text,p_rev text,p_actor text,p_job uuid,p_scan uuid,p_sha text,p_upload text,p_asset text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.mux_test_permits%ROWTYPE;w hoopcheck_story_inspection.mux_cleanup_authorizations%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_cleanup_executor' THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.mux_cleanup_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.mux_test_permits WHERE permit_id=p_permit FOR SHARE;
 IF NOT FOUND OR p.stopped_at IS NULL OR (p.job_id,p.scan_id,p.video_sha256,p.upload_id,p.asset_id) IS DISTINCT FROM (p_job,p_scan,p_sha,p_upload,p_asset) THEN RETURN false;END IF;
 SELECT * INTO w FROM hoopcheck_story_inspection.mux_cleanup_authorizations WHERE witness_id=p_witness AND permit_id=p_permit FOR UPDATE;
 IF NOT FOUND OR (w.cleanup_run,w.cleanup_sha,w.cleanup_actor,w.action) IS DISTINCT FROM (p_run,p_rev,p_actor,p_action) OR w.expires_at<=clock_timestamp() OR w.burned_at IS NOT NULL THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.mux_cleanup_authorizations SET burned_at=clock_timestamp() WHERE witness_id=p_witness AND burned_at IS NULL;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.authorize_mux_cleanup(uuid,text,text,text,text,text,text,text,timestamptz),hoopcheck_story_inspection.read_mux_cleanup_witness(uuid,uuid,text,text,text),hoopcheck_story_inspection.reserve_mux_cleanup(uuid,uuid,text,text,text,uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_executor,hoopcheck_story_mux_test_stopper,hoopcheck_story_mux_cleanup_witness,hoopcheck_story_mux_cleanup_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.authorize_mux_cleanup(uuid,text,text,text,text,text,text,text,timestamptz) TO hoopcheck_story_mux_cleanup_witness;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_mux_cleanup_witness(uuid,uuid,text,text,text),hoopcheck_story_inspection.reserve_mux_cleanup(uuid,uuid,text,text,text,uuid,uuid,text,text,text,text) TO hoopcheck_story_mux_cleanup_executor;
COMMIT;

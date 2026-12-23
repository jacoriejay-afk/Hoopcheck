-- HoopStories supplemental reservations, 2026-12-22.
-- Promotion of supabase/candidates/hoop_story_supplemental_reservations_review_only.sql into a migration, prepared
-- Dec 22, 2026 under the HoopStories migration-promotion task (owner's
-- Dec 22, 2026 named authorizations). Body is the reviewed candidate
-- VERBATIM; only this header replaces the candidate's review-only banner.
-- The candidate file remains in place as the review record and must NOT
-- be applied separately.
-- Depends on 20261222120400 (machine_scans/machine_config). Creates roles hoopcheck_story_supplemental_executor / hoopcheck_story_supplemental_stopper and supplemental_config (enabled=false).
-- Every config singleton created by this chain ships DISABLED
-- (enabled=false): installation alone activates nothing.
-- Isolated-install note: this file is a single transaction and fails
-- closed (full rollback, no partial application) if any of its objects
-- already exist. The isolated project oibsppyngtbfaitlxlvl is known to
-- carry hoopcheck_story_inspection objects installed direct-to-DB, so
-- run the live-catalog checks in the promotion PR before installing
-- there and skip any migration whose objects are already effective.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE ROLE hoopcheck_story_supplemental_executor NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE ROLE hoopcheck_story_supplemental_stopper NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE TABLE hoopcheck_story_inspection.supplemental_config(
 singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_story_inspection.supplemental_config VALUES(true,false);
CREATE TABLE hoopcheck_story_inspection.supplemental_permits(
 permit_id uuid PRIMARY KEY,scan_id uuid NOT NULL UNIQUE REFERENCES hoopcheck_story_inspection.machine_scans(scan_id) ON DELETE RESTRICT,
 job_id uuid NOT NULL,video_sha256 text NOT NULL CHECK(video_sha256~'^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL,max_requests integer NOT NULL CHECK(max_requests BETWEEN 1 AND 481),
 enabled boolean NOT NULL DEFAULT false,stopped boolean NOT NULL DEFAULT false,started_at timestamptz,stopped_at timestamptz,
 caption_read_sha256 text CHECK(caption_read_sha256~'^[0-9a-f]{64}$'),caption_reserved_at timestamptz,
 CHECK(stopped=(stopped_at IS NOT NULL)),CHECK((caption_read_sha256 IS NULL)=(caption_reserved_at IS NULL)),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes')
);
CREATE TABLE hoopcheck_story_inspection.supplemental_requests(
 permit_id uuid NOT NULL REFERENCES hoopcheck_story_inspection.supplemental_permits(permit_id) ON DELETE RESTRICT,
 seq integer NOT NULL CHECK(seq BETWEEN 1 AND 481),
 input_sha256 text NOT NULL CHECK(input_sha256~'^[0-9a-f]{64}$'),input_type text NOT NULL CHECK(input_type IN('image_url','text')),
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),result text CHECK(result IN('no_signal','review')),
 receipt_sha256 text CHECK(receipt_sha256~'^[0-9a-f]{64}$'),settled_at timestamptz,
 PRIMARY KEY(permit_id,seq),
 CHECK((result IS NULL AND receipt_sha256 IS NULL AND settled_at IS NULL) OR (result IS NOT NULL AND receipt_sha256 IS NOT NULL AND settled_at IS NOT NULL))
);
ALTER TABLE hoopcheck_story_inspection.supplemental_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.supplemental_permits ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.supplemental_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.supplemental_config,hoopcheck_story_inspection.supplemental_permits,hoopcheck_story_inspection.supplemental_requests FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper;
-- Lock the same exact job/transcode/scan versions and permit in one transaction.
-- Internal helper is inaccessible to all runtime roles; the executor can only
-- reserve or settle below. Owner-created permits remain disabled by default.
CREATE FUNCTION hoopcheck_story_inspection.supplemental_current(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;t hoopcheck_story_inspection.transcodes%ROWTYPE;s hoopcheck_story_inspection.machine_scans%ROWTYPE;p hoopcheck_story_inspection.supplemental_permits%ROWTYPE;
BEGIN
 PERFORM FROM hoopcheck_story_inspection.supplemental_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND state='awaiting_moderation' AND inspection_state='verified' FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.output_current(j,t) THEN RETURN false;END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=j.id AND scan_id=p_scan AND decision='claimed' FOR UPDATE;
 IF NOT FOUND OR s.expires_at<=clock_timestamp() OR s.video_sha256 IS DISTINCT FROM p_sha
 OR (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,s.thumbnail_version,s.thumbnail_sha256,s.audio)
 IS DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio) THEN RETURN false;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND job_id=p_job AND scan_id=p_scan AND video_sha256=p_sha AND enabled AND NOT stopped FOR UPDATE;
 RETURN FOUND AND p.expires_at>clock_timestamp() AND p.expires_at<=s.expires_at;
END $f$;
-- Read-only liveness for the broker. Does not require the supplemental permit
-- to remain active after a flag has durably stopped it. Locks are transaction
-- scoped; every provider mutation still needs the independent reservation.
CREATE FUNCTION hoopcheck_story_inspection.check_supplemental_scan(p_job uuid,p_scan uuid,p_fence uuid,p_video_sha text,p_thumbnail_sha text,p_source_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;t hoopcheck_story_inspection.transcodes%ROWTYPE;s hoopcheck_story_inspection.machine_scans%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_executor' THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.supplemental_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND state='awaiting_moderation' AND inspection_state='verified' FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.output_current(j,t) THEN RETURN false;END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=j.id AND scan_id=p_scan AND decision='claimed' FOR UPDATE;
 IF NOT FOUND OR s.expires_at<=clock_timestamp()
 OR (s.transcode_fence,s.video_sha256,s.thumbnail_sha256,s.source_sha256) IS DISTINCT FROM (p_fence,p_video_sha,p_thumbnail_sha,p_source_sha)
 OR (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,s.thumbnail_version,s.thumbnail_sha256,s.audio)
 IS DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio)
 THEN RETURN false;END IF;
 RETURN true;
END $f$;
-- Single admitted worker per permit; lost begin acknowledgement cannot be replayed.
CREATE FUNCTION hoopcheck_story_inspection.begin_supplemental_attempt(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_executor'
 OR NOT hoopcheck_story_inspection.supplemental_current(p_permit,p_job,p_scan,p_sha) THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.supplemental_permits SET started_at=clock_timestamp()
 WHERE permit_id=p_permit AND started_at IS NULL;
 RETURN FOUND;
END $f$;
-- One exact caption read reservation per admitted attempt. Its digest binds
-- the exact caption asset/track/lease selected by the trusted broker.
CREATE FUNCTION hoopcheck_story_inspection.reserve_supplemental_caption(p_permit uuid,p_job uuid,p_scan uuid,p_sha text,p_read_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_executor'
 OR p_read_sha IS NULL OR p_read_sha!~'^[0-9a-f]{64}$'
 OR NOT hoopcheck_story_inspection.supplemental_current(p_permit,p_job,p_scan,p_sha) THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT 1 FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND audio) THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.supplemental_permits SET caption_read_sha256=p_read_sha,caption_reserved_at=clock_timestamp()
 WHERE permit_id=p_permit AND started_at IS NOT NULL AND caption_read_sha256 IS NULL;
 RETURN FOUND;
END $f$;
-- Independent stop after any uncertain or known outcome; requires exact
-- identity, never resets spend or admission. Already stopped is confirmed.
CREATE FUNCTION hoopcheck_story_inspection.stop_supplemental_attempt(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_stopper' THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.supplemental_permits SET stopped=true,stopped_at=coalesce(stopped_at,clock_timestamp())
 WHERE permit_id=p_permit AND job_id=p_job AND scan_id=p_scan AND video_sha256=p_sha;
 RETURN FOUND;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.reserve_supplemental_request(p_permit uuid,p_job uuid,p_scan uuid,p_sha text,p_seq integer,p_input_sha text,p_input_type text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE n integer;pending boolean;cap integer;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_executor'
 OR p_seq IS NULL OR p_seq<1 OR p_input_sha IS NULL OR p_input_sha!~'^[0-9a-f]{64}$' OR p_input_type IS NULL OR p_input_type NOT IN('image_url','text')
 OR NOT hoopcheck_story_inspection.supplemental_current(p_permit,p_job,p_scan,p_sha) THEN RETURN false;END IF;
 SELECT max_requests INTO cap FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND started_at IS NOT NULL;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT count(*)::integer,coalesce(bool_or(result IS NULL OR result='review'),false) INTO n,pending FROM hoopcheck_story_inspection.supplemental_requests WHERE permit_id=p_permit;
 IF pending OR p_seq<>n+1 OR p_seq>cap THEN RETURN false;END IF;
 INSERT INTO hoopcheck_story_inspection.supplemental_requests(permit_id,seq,input_sha256,input_type) VALUES(p_permit,p_seq,p_input_sha,p_input_type) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $f$;
-- A known provider reply may settle exactly once; unknown replies leave an
-- unsettled spent reservation, preventing subsequent operations or replay.
CREATE FUNCTION hoopcheck_story_inspection.settle_supplemental_request(p_permit uuid,p_job uuid,p_scan uuid,p_sha text,p_seq integer,p_input_sha text,p_input_type text,p_result text,p_receipt_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_executor'
 OR p_result IS NULL OR p_result NOT IN('no_signal','review') OR p_receipt_sha IS NULL OR p_receipt_sha!~'^[0-9a-f]{64}$'
 OR NOT hoopcheck_story_inspection.supplemental_current(p_permit,p_job,p_scan,p_sha) THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.supplemental_requests SET result=p_result,receipt_sha256=p_receipt_sha,settled_at=clock_timestamp()
 WHERE permit_id=p_permit AND seq=p_seq AND input_sha256=p_input_sha AND input_type=p_input_type AND result IS NULL;
 IF NOT FOUND THEN RETURN false;END IF;
 IF p_result='review' THEN UPDATE hoopcheck_story_inspection.supplemental_permits SET stopped=true,stopped_at=clock_timestamp() WHERE permit_id=p_permit;END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.supplemental_current(uuid,uuid,uuid,text),hoopcheck_story_inspection.reserve_supplemental_request(uuid,uuid,uuid,text,integer,text,text),hoopcheck_story_inspection.settle_supplemental_request(uuid,uuid,uuid,text,integer,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.reserve_supplemental_request(uuid,uuid,uuid,text,integer,text,text),hoopcheck_story_inspection.settle_supplemental_request(uuid,uuid,uuid,text,integer,text,text,text,text) TO hoopcheck_story_supplemental_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.begin_supplemental_attempt(uuid,uuid,uuid,text),hoopcheck_story_inspection.reserve_supplemental_caption(uuid,uuid,uuid,text,text),hoopcheck_story_inspection.stop_supplemental_attempt(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.begin_supplemental_attempt(uuid,uuid,uuid,text),hoopcheck_story_inspection.reserve_supplemental_caption(uuid,uuid,uuid,text,text) TO hoopcheck_story_supplemental_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.stop_supplemental_attempt(uuid,uuid,uuid,text) TO hoopcheck_story_supplemental_stopper;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.check_supplemental_scan(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.check_supplemental_scan(uuid,uuid,uuid,text,text,text) TO hoopcheck_story_supplemental_executor;
COMMIT;

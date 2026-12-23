-- HoopStories automated moderation boundary, 2026-12-22.
-- Promotion of supabase/candidates/hoop_story_video_automated_moderation_review_only.sql into a migration, prepared
-- Dec 22, 2026 under the HoopStories migration-promotion task (owner's
-- Dec 22, 2026 named authorizations). Body is the reviewed candidate
-- VERBATIM; only this header replaces the candidate's review-only banner.
-- The candidate file remains in place as the review record and must NOT
-- be applied separately.
-- Depends on 20261222120300 (output_current) and 20261222120200 (transcodes). Creates role hoopcheck_story_machine_moderator and machine_config (enabled=false).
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
CREATE ROLE hoopcheck_story_machine_moderator NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
CREATE TABLE hoopcheck_story_inspection.machine_config(
 singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_story_inspection.machine_config VALUES(true,false);
ALTER TABLE hoopcheck_story_inspection.machine_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.machine_config FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator;
CREATE TABLE hoopcheck_story_inspection.machine_scans(
 job_id uuid PRIMARY KEY REFERENCES public.hoop_story_video_jobs(id) ON DELETE RESTRICT,
 scan_id uuid NOT NULL UNIQUE,transcode_fence uuid NOT NULL,
 source_id uuid NOT NULL,source_version text NOT NULL,source_sha256 text NOT NULL CHECK(source_sha256~'^[a-f0-9]{64}$'),
 video_id uuid NOT NULL,video_version text NOT NULL,video_sha256 text NOT NULL CHECK(video_sha256~'^[a-f0-9]{64}$'),
 thumbnail_id uuid NOT NULL,thumbnail_version text NOT NULL,thumbnail_sha256 text NOT NULL CHECK(thumbnail_sha256~'^[a-f0-9]{64}$'),
 audio boolean NOT NULL,claimed_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 decision text NOT NULL DEFAULT 'claimed' CHECK(decision IN ('claimed','clean_candidate','flagged','held')),
 evidence_sha256 text CHECK(evidence_sha256~'^[a-f0-9]{64}$'),finished_at timestamptz,
 CHECK((decision='claimed' AND evidence_sha256 IS NULL AND finished_at IS NULL)
    OR (decision<>'claimed' AND evidence_sha256 IS NOT NULL AND finished_at IS NOT NULL)),
 CHECK(expires_at>claimed_at)
);
ALTER TABLE hoopcheck_story_inspection.machine_scans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.machine_scans FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_machine_moderator;
-- One exact work reservation; a lost/expired scan stays held, never retried
-- automatically or silently swapped for another storage object.
CREATE FUNCTION hoopcheck_story_inspection.claim_machine_story_scan(p_job uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;t hoopcheck_story_inspection.transcodes%ROWTYPE;s hoopcheck_story_inspection.machine_scans%ROWTYPE;now_at timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_machine_moderator' THEN RETURN NULL; END IF;
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','disabled');END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND state='awaiting_moderation' AND inspection_state='verified' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.output_current(j,t) THEN RETURN NULL;END IF;
 now_at:=clock_timestamp();
 INSERT INTO hoopcheck_story_inspection.machine_scans(job_id,scan_id,transcode_fence,source_id,source_version,source_sha256,video_id,video_version,video_sha256,thumbnail_id,thumbnail_version,thumbnail_sha256,audio,claimed_at,expires_at)
 VALUES(j.id,gen_random_uuid(),t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio,now_at,now_at+interval '5 minutes')
 ON CONFLICT(job_id) DO NOTHING RETURNING * INTO s;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','held');END IF;
 RETURN jsonb_build_object('state','claimed','job_id',j.id,'scan_id',s.scan_id,'fence',t.fence,'source_sha256',s.source_sha256,
 'video_id',s.video_id,'video_version',s.video_version,'video_sha256',s.video_sha256,'thumbnail_id',s.thumbnail_id,'thumbnail_version',s.thumbnail_version,'thumbnail_sha256',s.thumbnail_sha256,
 'video_path','story-processed/'||j.owner_id||'/'||j.id||'/'||t.fence||'/video.mp4','thumbnail_path','story-processed/'||j.owner_id||'/'||j.id||'/'||t.fence||'/thumbnail.jpg','audio',s.audio,'duration_ms',j.inspected_duration_ms,'expires_at',s.expires_at);
END $f$;
-- The worker is intentionally unable to publish. "clean_candidate" is not
-- approval. The provider adapter must validate all configured policy coverage
-- and bind its canonical evidence digest to the exact read-back bytes.
CREATE FUNCTION hoopcheck_story_inspection.finish_machine_story_scan(p_job uuid,p_scan uuid,p_fence uuid,p_video_sha text,p_thumbnail_sha text,p_evidence_sha text,p_visual text,p_audio text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;t hoopcheck_story_inspection.transcodes%ROWTYPE;s hoopcheck_story_inspection.machine_scans%ROWTYPE;next_decision text;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_machine_moderator' OR p_evidence_sha IS NULL OR p_evidence_sha!~'^[a-f0-9]{64}$'
 OR p_visual IS NULL OR p_visual NOT IN ('clear','flagged','incomplete') OR p_audio IS NULL OR p_audio NOT IN ('clear','flagged','incomplete','no_audio') THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND state='awaiting_moderation' AND inspection_state='verified' FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.output_current(j,t) THEN RETURN false;END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=j.id AND scan_id=p_scan AND decision='claimed' FOR UPDATE;
 IF NOT FOUND OR s.expires_at<=clock_timestamp() OR (s.transcode_fence,s.video_sha256,s.thumbnail_sha256) IS DISTINCT FROM (p_fence,p_video_sha,p_thumbnail_sha)
 OR (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,s.thumbnail_version,s.thumbnail_sha256,s.audio)
 IS DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio)
 OR (p_audio='no_audio') IS DISTINCT FROM (NOT s.audio) THEN RETURN false;END IF;
 next_decision:=CASE WHEN p_visual='flagged' OR p_audio='flagged' THEN 'flagged'
 WHEN p_visual='clear' AND p_audio IN ('clear','no_audio') THEN 'clean_candidate' ELSE 'held' END;
 UPDATE hoopcheck_story_inspection.machine_scans m SET decision=next_decision,evidence_sha256=p_evidence_sha,finished_at=clock_timestamp() WHERE m.job_id=p_job AND m.scan_id=p_scan AND m.decision='claimed';
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.claim_machine_story_scan(uuid),hoopcheck_story_inspection.finish_machine_story_scan(uuid,uuid,uuid,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.claim_machine_story_scan(uuid),hoopcheck_story_inspection.finish_machine_story_scan(uuid,uuid,uuid,text,text,text,text,text) TO hoopcheck_story_machine_moderator;
COMMIT;

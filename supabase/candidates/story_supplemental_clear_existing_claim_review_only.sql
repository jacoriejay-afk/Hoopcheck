-- REVIEW ONLY: exact existing permit + scan recovery for the isolated Story
-- clear runner. No new permit or scan issuer, no grant to service_role or
-- clients, no config flip. Never execute in production during source review.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.claim_machine_story_scan(uuid)') AND md5(p.prosrc)='4e4e0691e561d755dc86134d65724064' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef)
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.supplemental_current(uuid,uuid,uuid,text)') AND md5(p.prosrc)='8b5f62d5aedc2dd2c343733e018b4e72' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef)
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.begin_supplemental_attempt(uuid,uuid,uuid,text)') AND md5(p.prosrc)='6d6746d984ada1daf9ff7e6a0532fc79' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef)
 THEN RAISE EXCEPTION 'Story permit/claim contract drifted'; END IF;
END $guard$;
CREATE FUNCTION hoopcheck_story_inspection.read_existing_supplemental_clear_claim(p_job uuid,p_permit uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.supplemental_permits%ROWTYPE; s hoopcheck_story_inspection.machine_scans%ROWTYPE; j public.hoop_story_video_jobs%ROWTYPE; required integer;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_executor' OR p_job IS NULL OR p_permit IS NULL THEN RETURN NULL; END IF;
 -- Read the permit identity first without changing it, then use the audited
 -- currentness function's standard lock ordering (config, job, transcode,
 -- scan, permit). No new one-shot claim is ever created by this reader.
 SELECT * INTO p FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND job_id=p_job AND enabled AND NOT stopped AND started_at IS NULL;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.supplemental_current(p.permit_id,p.job_id,p.scan_id,p.video_sha256) THEN RETURN NULL; END IF;
 -- Currentness already holds row locks and verifies exact source/output
 -- IDs, versions, hashes and both expiry fences. Recheck one-use admission.
 SELECT * INTO p FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND job_id=p_job AND enabled AND NOT stopped AND started_at IS NULL;
 IF NOT FOUND OR p.expires_at<=clock_timestamp() THEN RETURN NULL; END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p.scan_id AND decision='claimed';
 IF NOT FOUND OR s.expires_at<=clock_timestamp() OR s.audio THEN RETURN NULL; END IF;
 -- The actual shipped runner has no transcript source, so audio-bearing
 -- claims do not spend an OpenAI request or consume the permit begin.
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job;
 IF NOT FOUND OR j.inspected_duration_ms IS NULL OR j.inspected_duration_ms NOT BETWEEN 1 AND 60000 THEN RETURN NULL; END IF;
 -- Reserve enough authorized inputs to cover all silent frames at the
 -- existing 4fps density (including inspector rounding tolerance) + thumbnail.
 required:=least(240,ceil((j.inspected_duration_ms+250)::numeric/250)::integer)+1;
 IF p.max_requests<required OR p.max_requests>481 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object(
 'permit_id',p.permit_id,'permit_expires_at',p.expires_at,'max_requests',p.max_requests,
 'claim',jsonb_build_object('state','claimed','job_id',j.id,'scan_id',s.scan_id,'fence',s.transcode_fence,
 'source_sha256',s.source_sha256,'video_id',s.video_id,'video_version',s.video_version,'video_sha256',s.video_sha256,
 'thumbnail_id',s.thumbnail_id,'thumbnail_version',s.thumbnail_version,'thumbnail_sha256',s.thumbnail_sha256,
 'video_path','story-processed/'||j.owner_id||'/'||j.id||'/'||s.transcode_fence||'/video.mp4',
 'thumbnail_path','story-processed/'||j.owner_id||'/'||j.id||'/'||s.transcode_fence||'/thumbnail.jpg',
 'audio',s.audio,'duration_ms',j.inspected_duration_ms,'expires_at',s.expires_at));
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.read_existing_supplemental_clear_claim(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_supplemental_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_existing_supplemental_clear_claim(uuid,uuid) TO hoopcheck_story_supplemental_executor;
COMMIT;

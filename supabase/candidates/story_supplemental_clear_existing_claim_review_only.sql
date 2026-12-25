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
-- Gate supplemental egress through the same shared app ledger as technical
-- reads: no second independent headroom bucket and no release of ambiguous
-- reservations. The operator must install technical_budget_review_only first.
-- Provider moderation allowance/consent remains separate and production CLI is held.
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_story_inspection.technical_budget_config') IS NULL
 OR to_regclass('hoopcheck_story_inspection.technical_budget_months') IS NULL
 OR EXISTS (SELECT FROM hoopcheck_story_inspection.supplemental_permits WHERE started_at IS NOT NULL AND NOT stopped AND expires_at>clock_timestamp())
 THEN RAISE EXCEPTION 'Story shared budget missing or active attempt exists; do not install'; END IF;
END $guard$;
CREATE FUNCTION hoopcheck_story_inspection.begin_supplemental_clear_budgeted(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.technical_budget_config%ROWTYPE; mo date; t timestamptz; used bigint;
 -- One bounded read of source-output MP4 (50 MiB) and thumbnail (1 MiB).
 -- App admission envelope, not an org-wide provider invoice guarantee.
 egress CONSTANT bigint:=53477376;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_supplemental_executor' THEN RETURN false; END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 t:=clock_timestamp();mo:=(date_trunc('month',t AT TIME ZONE 'UTC'))::date;
 IF (date_trunc('month',(t+interval '15 minutes') AT TIME ZONE 'UTC'))::date<>mo
 OR NOT cfg.enabled OR cfg.approved_month IS DISTINCT FROM mo OR cfg.verified_at IS NULL OR cfg.verified_at>t
 OR cfg.verified_until IS NULL OR cfg.verified_until<t+interval '10 minutes'
 OR cfg.verified_until>cfg.verified_at+interval '24 hours' OR cfg.allowance_evidence_sha256 IS NULL THEN RETURN false; END IF;
 INSERT INTO hoopcheck_story_inspection.technical_budget_months(month) VALUES(mo) ON CONFLICT DO NOTHING;
 SELECT reserved_egress_bytes INTO STRICT used FROM hoopcheck_story_inspection.technical_budget_months WHERE month=mo FOR UPDATE;
 IF used+egress>cfg.max_monthly_egress_bytes THEN RETURN false; END IF;
 -- The original atomic begin acquires its independently reviewed locks and
 -- refuses duplicate/missing/expired/foreign permits. Same transaction as
 -- budget admission, no reservation for a failed begin. No output allocation.
 IF NOT hoopcheck_story_inspection.begin_supplemental_attempt(p_permit,p_job,p_scan,p_sha) THEN RETURN false; END IF;
 -- This runner is silent-only; roll back begin if the current scan contradicts it.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND NOT audio) THEN
  RAISE EXCEPTION 'Unapproved supplemental audio; rollback admission';
 END IF;
 UPDATE hoopcheck_story_inspection.technical_budget_months SET reserved_egress_bytes=reserved_egress_bytes+egress WHERE month=mo;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.begin_supplemental_clear_budgeted(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_machine_moderator,hoopcheck_story_supplemental_stopper;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.begin_supplemental_clear_budgeted(uuid,uuid,uuid,text) TO hoopcheck_story_supplemental_executor;
-- No executable direct legacy begin for executor after this candidate installs.
REVOKE EXECUTE ON FUNCTION hoopcheck_story_inspection.begin_supplemental_attempt(uuid,uuid,uuid,text) FROM hoopcheck_story_supplemental_executor;
COMMIT;

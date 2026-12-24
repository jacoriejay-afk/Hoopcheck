-- Read-only contract diagnostic. NOT an RPC, migration, classifier, approval,
-- grant or publication authority. Never schedule it or expose private rows.
-- Bind exactly one reviewed job UUID as $1. No identifier or object path is
-- returned. Even a fully matched historical clean_candidate remains HELD:
-- the installed schema contains no independently authenticated full-coverage
-- provider evidence record. This query never creates an approval.
WITH bound AS (
 SELECT s.decision,s.scan_id,s.evidence_sha256,s.finished_at,s.claimed_at,s.expires_at,
  j.id,j.owner_id,t.fence,
  j.state='awaiting_moderation' AND j.inspection_state='verified'
   AND t.state='ready' AND hoopcheck_story_inspection.output_current(j,t)
   AND (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,
     s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,
     s.thumbnail_version,s.thumbnail_sha256,s.audio)
     IS NOT DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,
     t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,
     t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio) AS exact_current,
  EXISTS(SELECT FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled)
   AND EXISTS(SELECT FROM hoopcheck_story_inspection.review_config WHERE singleton AND enabled)
   AND EXISTS(SELECT FROM hoopcheck_story_inspection.publication_config WHERE singleton AND enabled) AS switches_on,
  EXISTS(SELECT FROM hoopcheck_story_inspection.reviews r WHERE r.job_id=j.id
   AND (r.revoked_at IS NOT NULL OR r.visual_decision='rejected' OR r.audio_decision='rejected')) AS review_denied
 FROM public.hoop_story_video_jobs j JOIN hoopcheck_story_inspection.transcodes t ON t.job_id=j.id
 JOIN hoopcheck_story_inspection.machine_scans s ON s.job_id=j.id
 WHERE j.id=$1::uuid
)
SELECT CASE
 WHEN NOT EXISTS(SELECT FROM bound) THEN 'held_missing_candidate'
 WHEN EXISTS(SELECT FROM bound WHERE review_denied) THEN 'held_review_denied'
 WHEN EXISTS(SELECT FROM bound WHERE switches_on IS NOT TRUE) THEN 'held_config'
 WHEN NOT EXISTS(SELECT FROM bound WHERE exact_current IS TRUE AND decision='clean_candidate'
    AND scan_id IS NOT NULL AND evidence_sha256~'^[a-f0-9]{64}$'
    AND finished_at>=claimed_at AND finished_at<=expires_at)
 THEN 'held_candidate_unconfirmed'
 ELSE 'held_provider_evidence_not_authenticated'
 END AS state;

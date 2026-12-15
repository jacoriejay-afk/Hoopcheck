-- REVIEW ONLY: isolated rehearsal. Existing publication gates stay unchanged.
DO $guard$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_reel_submission_private.catalog()'))
  IS DISTINCT FROM '567ab4b7bbed342db2bcf9d6d619451c'
  OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_reel_submission_private.list_with_progress()'))
  IS DISTINCT FROM '5c4ed84e86ba4779ddd9a06499bb7780'
  THEN RAISE EXCEPTION 'Unexpected isolated Reel catalog baseline'; END IF;
END $guard$;
ALTER TABLE hoopcheck_reel_submission_private.config ADD COLUMN auto_publish_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE hoopcheck_reel_submission_private.approved_sources ADD COLUMN machine_rights_verified boolean NOT NULL DEFAULT false;
ALTER TABLE hoopcheck_reel_submission_private.reviews ADD COLUMN machine_approved boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT reel_machine_approval_not_staff CHECK (NOT machine_approved OR (reviewer_id IS NULL AND decision='approved'));
-- A trusted private service submits a matching provider result, never an uploader.
CREATE FUNCTION public.finalize_clean_reel_scan(p_post uuid,p_fence uuid,p_asset text,p_job text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE w hoopcheck_reel_submission_private.work%ROWTYPE; cfg boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Automated Reel review denied' USING ERRCODE='42501';
 END IF;
 -- Existing transaction takes the owner lock, checks the fence, and records the transition.
 IF hoopcheck_reel_submission_private.worker('advance',p_post,p_fence,'moderation_submitted','human_review',NULL,NULL)
   IS DISTINCT FROM 'true'::jsonb THEN RETURN false; END IF;
 SELECT auto_publish_enabled AND enabled AND worker_enabled INTO cfg
 FROM hoopcheck_reel_submission_private.config WHERE singleton;
 IF cfg IS NOT TRUE THEN RAISE EXCEPTION 'Automated Reel review held'; END IF;
 SELECT * INTO w FROM hoopcheck_reel_submission_private.work WHERE post_id=p_post FOR UPDATE;
 IF NOT FOUND OR w.fence IS DISTINCT FROM p_fence OR w.asset_id IS DISTINCT FROM p_asset
    OR w.moderation_id IS DISTINCT FROM p_job OR NOT hoopcheck_reel_submission_private.reviewable(p_post)
    OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources a WHERE a.post_id=p_post
       AND a.approved_sha256=w.approved_sha256 AND a.machine_rights_verified)
 THEN RAISE EXCEPTION 'Automated Reel review evidence changed'; END IF;
 INSERT INTO hoopcheck_reel_submission_private.reviews(post_id,fence,source_sha256,asset_id,playback_id,moderation_id,decision,machine_approved)
 VALUES(p_post,w.fence,w.approved_sha256,w.asset_id,w.playback_id,w.moderation_id,'approved',true);
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION public.finalize_clean_reel_scan(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finalize_clean_reel_scan(uuid,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Catalog denied' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND publication_enabled AND enabled) THEN RETURN '[]'::jsonb;END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q."postId"),'[]'::jsonb) INTO result FROM (
 SELECT w.post_id AS "postId",w.asset_id AS "assetId",w.playback_id AS "playbackId",w.moderation_id AS "moderationJobId",true AS reviewed
 FROM hoopcheck_reel_submission_private.work w JOIN hoopcheck_reel_submission_private.reviews d ON d.post_id=w.post_id
 WHERE d.decision='approved' AND d.revoked_at IS NULL AND (d.reviewer_id IS NOT NULL OR (d.machine_approved AND EXISTS (SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND auto_publish_enabled) AND EXISTS (SELECT FROM hoopcheck_reel_submission_private.approved_sources a WHERE a.post_id=w.post_id AND a.approved_sha256=w.approved_sha256 AND a.machine_rights_verified)))
 AND d.fence=w.fence AND d.source_sha256=w.approved_sha256 AND d.asset_id=w.asset_id AND d.playback_id=w.playback_id AND d.moderation_id=w.moderation_id
 AND hoopcheck_reel_submission_private.reviewable(w.post_id)
 ORDER BY w.post_id LIMIT 11) q;
 IF jsonb_array_length(result)>10 THEN RAISE EXCEPTION 'Catalog bound exceeded';END IF;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.list_with_progress()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE base jsonb; result jsonb;
BEGIN
 base:=hoopcheck_reel_submission_private.execute('list',NULL,false);
 SELECT coalesce(jsonb_agg(entry.value || jsonb_build_object('progress',
  CASE
   WHEN entry.value->>'state'='eligible' THEN 'eligible'
   WHEN entry.value->>'state'='withdrawn' THEN 'withdrawn'
   WHEN d.revoked_at IS NOT NULL THEN 'revoked'
   WHEN d.decision='rejected' OR w.state='flagged' THEN 'rejected'
   WHEN w.post_id IS NULL THEN 'awaiting_review'
   WHEN NOT hoopcheck_reel_submission_private.current_source(w.post_id) THEN 'unavailable'
   WHEN d.decision='approved' AND hoopcheck_reel_submission_private.reviewable(w.post_id)
     AND (d.reviewer_id IS NOT NULL OR (d.machine_approved AND EXISTS (SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND auto_publish_enabled) AND EXISTS (SELECT FROM hoopcheck_reel_submission_private.approved_sources a WHERE a.post_id=w.post_id AND a.approved_sha256=w.approved_sha256 AND a.machine_rights_verified))) AND d.fence=w.fence AND d.source_sha256=w.approved_sha256
     AND d.asset_id=w.asset_id AND d.playback_id=w.playback_id AND d.moderation_id=w.moderation_id
    THEN CASE WHEN EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND publication_enabled AND enabled)
     THEN 'publication_eligible' ELSE 'approved_held' END
   WHEN d.decision='approved' THEN 'unavailable'
   WHEN w.state='human_review' THEN 'human_review'
   WHEN w.state IN ('moderation_creating','moderation_submitted') THEN 'moderating'
   ELSE 'processing'
  END) ORDER BY entry.ordinality),'[]'::jsonb) INTO result
 FROM jsonb_array_elements(base) WITH ORDINALITY AS entry(value,ordinality)
 LEFT JOIN hoopcheck_reel_submission_private.work w ON w.post_id=(entry.value->>'post_id')::uuid AND w.owner_id=auth.uid()
 LEFT JOIN hoopcheck_reel_submission_private.reviews d ON d.post_id=w.post_id;
 RETURN result;
END $function$;

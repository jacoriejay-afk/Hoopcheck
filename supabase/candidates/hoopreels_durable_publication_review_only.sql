-- REVIEW ONLY. Apply after the Reel submission and reviewed worker candidates
-- on a disposable actual-schema restore. Publication and review default OFF.
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.work') IS NULL
 OR to_regclass('public.admin_roles') IS NULL
 OR to_regclass('hoopcheck_reel_submission_private.reviews') IS NOT NULL
 THEN RAISE EXCEPTION 'Reel review baseline drift';END IF;
END $guard$;
ALTER TABLE hoopcheck_reel_submission_private.config ADD COLUMN review_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN publication_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE hoopcheck_reel_submission_private.reviews(
 post_id uuid PRIMARY KEY REFERENCES hoopcheck_reel_submission_private.work(post_id) ON DELETE RESTRICT,
 fence uuid NOT NULL,
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[0-9a-f]{64}$'),
 asset_id text NOT NULL,
 playback_id text NOT NULL,
 moderation_id text NOT NULL,
 reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_at timestamptz,
 revoked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
ALTER TABLE hoopcheck_reel_submission_private.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.reviews FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_reel_submission_private.reviews FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_reel_submission_private.reviewable(p_post uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work w
 JOIN hoopcheck_reel_submission_private.approved_sources a ON a.post_id=w.post_id AND a.approved_sha256=w.approved_sha256
 WHERE w.post_id=p_post AND w.state='human_review' AND w.asset_id IS NOT NULL AND w.playback_id IS NOT NULL
 AND w.moderation_id IS NOT NULL AND hoopcheck_reel_submission_private.current_source(w.post_id))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.reviewable(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Reviewer must personally check the exact provider asset, complete audio
-- and visual playback, and media rights. The decision is bound to an exact
-- fence/digest/asset and the existing provider receipt, not a free-form ID.
CREATE FUNCTION hoopcheck_reel_submission_private.review(p_action text,p_post uuid,p_fence uuid,p_sha text,p_asset text,p_visual boolean,p_audio boolean,p_rights boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE caller uuid:=auth.uid(); owner uuid; w hoopcheck_reel_submission_private.work%ROWTYPE; result jsonb;
BEGIN
 IF caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id=caller AND lower(btrim(role)) IN ('admin','moderator'))
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=caller AND is_adult IS TRUE AND moderation_status='normal')
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=caller AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=caller)
 THEN RAISE EXCEPTION 'Review denied' USING ERRCODE='42501';END IF;
 IF p_action='queue' THEN
  IF p_post IS NOT NULL OR p_fence IS NOT NULL OR p_sha IS NOT NULL OR p_asset IS NOT NULL THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023';END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
   SELECT job.post_id,job.fence,job.approved_sha256 AS source_sha256,job.asset_id,
    coalesce(d.decision,'pending') AS decision,(d.revoked_at IS NOT NULL) AS revoked
   FROM hoopcheck_reel_submission_private.work job JOIN hoopcheck_reel_submission_private.requests r ON r.post_id=job.post_id
   LEFT JOIN hoopcheck_reel_submission_private.reviews d ON d.post_id=job.post_id
   WHERE r.owner_id<>caller AND (d.post_id IS NOT NULL OR
    (EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND review_enabled)
     AND hoopcheck_reel_submission_private.reviewable(job.post_id)))
   ORDER BY job.post_id LIMIT 11) q;
  IF jsonb_array_length(result)>10 THEN RAISE EXCEPTION 'Review bound exceeded';END IF;
  RETURN result;
 END IF;
 IF p_action IS NULL OR p_action NOT IN ('approve','reject','revoke') OR p_post IS NULL OR p_fence IS NULL OR p_sha IS NULL OR p_asset IS NULL
 THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023';END IF;
 SELECT owner_id INTO owner FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post;
 IF NOT FOUND OR owner=caller THEN RAISE EXCEPTION 'Review denied' USING ERRCODE='42501';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text,17001));
 SELECT * INTO w FROM hoopcheck_reel_submission_private.work WHERE post_id=p_post FOR UPDATE;
 IF NOT FOUND OR p_fence IS DISTINCT FROM w.fence OR p_sha IS DISTINCT FROM w.approved_sha256 OR p_asset IS DISTINCT FROM w.asset_id
 THEN RAISE EXCEPTION 'Review changed' USING ERRCODE='40001';END IF;
 IF p_action='revoke' THEN
  UPDATE hoopcheck_reel_submission_private.reviews SET revoked_at=clock_timestamp(),revoked_by=caller
  WHERE post_id=p_post AND fence=p_fence AND source_sha256=p_sha AND asset_id=p_asset AND decision='approved' AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review changed' USING ERRCODE='40001';END IF;
  RETURN jsonb_build_object('post_id',p_post,'decision','revoked');
 END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND review_enabled)
 OR NOT hoopcheck_reel_submission_private.reviewable(p_post)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE post_id=p_post)
 THEN RAISE EXCEPTION 'Review unavailable' USING ERRCODE='42501';END IF;
 IF p_action='approve' AND (p_visual IS DISTINCT FROM true OR p_audio IS DISTINCT FROM true OR p_rights IS DISTINCT FROM true)
 THEN RAISE EXCEPTION 'Complete independent review required' USING ERRCODE='22023';END IF;
 INSERT INTO hoopcheck_reel_submission_private.reviews(post_id,fence,source_sha256,asset_id,playback_id,moderation_id,reviewer_id,decision)
 VALUES(p_post,w.fence,w.approved_sha256,w.asset_id,w.playback_id,w.moderation_id,caller,CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END);
 RETURN jsonb_build_object('post_id',p_post,'decision',CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.review(text,uuid,uuid,text,text,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.review(text,uuid,uuid,text,text,boolean,boolean,boolean) TO authenticated;
CREATE FUNCTION public.review_reel_submission(p_action text,p_post uuid DEFAULT NULL,p_fence uuid DEFAULT NULL,p_sha text DEFAULT NULL,p_asset text DEFAULT NULL,p_visual boolean DEFAULT false,p_audio boolean DEFAULT false,p_rights boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.review(p_action,p_post,p_fence,p_sha,p_asset,p_visual,p_audio,p_rights)
$f$;
REVOKE ALL ON FUNCTION public.review_reel_submission(text,uuid,uuid,text,text,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_reel_submission(text,uuid,uuid,text,text,boolean,boolean,boolean) TO authenticated;
-- Service-only minimal manifest. No raw paths, owners, review reasons, URLs
-- or direct viewer grants. Existing scoped catalog RLS and provider receipt
-- validation remain mandatory. Re-reading excludes stale consent and sources.
CREATE FUNCTION hoopcheck_reel_submission_private.catalog()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE result jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Catalog denied' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND publication_enabled AND enabled) THEN RETURN '[]'::jsonb;END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q."postId"),'[]'::jsonb) INTO result FROM (
 SELECT w.post_id AS "postId",w.asset_id AS "assetId",w.playback_id AS "playbackId",w.moderation_id AS "moderationJobId",true AS reviewed
 FROM hoopcheck_reel_submission_private.work w JOIN hoopcheck_reel_submission_private.reviews d ON d.post_id=w.post_id
 WHERE d.decision='approved' AND d.revoked_at IS NULL AND d.reviewer_id IS NOT NULL
 AND d.fence=w.fence AND d.source_sha256=w.approved_sha256 AND d.asset_id=w.asset_id AND d.playback_id=w.playback_id AND d.moderation_id=w.moderation_id
 AND hoopcheck_reel_submission_private.reviewable(w.post_id)
 ORDER BY w.post_id LIMIT 11) q;
 IF jsonb_array_length(result)>10 THEN RAISE EXCEPTION 'Catalog bound exceeded';END IF;
 RETURN result;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.catalog() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.catalog() TO service_role;
CREATE FUNCTION public.read_durable_reel_catalog() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.catalog()
$f$;
REVOKE ALL ON FUNCTION public.read_durable_reel_catalog() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_durable_reel_catalog() TO service_role;
-- Existing signed URLs may remain usable until expiry. Approved provider-side
-- revocation/asset deletion and retention reconciliation must be accepted
-- before public activation. No hosted execution.

-- Review-only owner lifecycle projection; no provider secrets or public grant.
CREATE FUNCTION hoopcheck_reel_submission_private.list_with_progress(p_post uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE base jsonb; result jsonb;
BEGIN
 base:=hoopcheck_reel_submission_private.execute(CASE WHEN p_post IS NULL THEN 'list' ELSE 'get' END,p_post,false);
 SELECT coalesce(jsonb_agg(entry.value || jsonb_build_object('progress',
  CASE
   WHEN entry.value->>'state'='eligible' THEN 'eligible'
   WHEN entry.value->>'state'='withdrawn' THEN 'withdrawn'
   WHEN d.revoked_at IS NOT NULL THEN 'revoked'
   WHEN d.decision='rejected' OR w.state='flagged' THEN 'rejected'
   WHEN w.post_id IS NULL THEN 'awaiting_review'
   WHEN NOT hoopcheck_reel_submission_private.current_source(w.post_id) THEN 'unavailable'
   WHEN d.decision='approved' AND hoopcheck_reel_submission_private.reviewable(w.post_id)
     AND d.reviewer_id IS NOT NULL AND d.fence=w.fence AND d.source_sha256=w.approved_sha256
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
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.list_with_progress(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.list_with_progress(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.reel_submission_execute(p_action text,p_post uuid DEFAULT NULL,p_consent boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT CASE WHEN ((p_action='list' AND p_post IS NULL) OR (p_action='get' AND p_post IS NOT NULL)) AND p_consent IS NOT TRUE
  THEN hoopcheck_reel_submission_private.list_with_progress(p_post)
  ELSE hoopcheck_reel_submission_private.execute(p_action,p_post,p_consent) END
$f$;
-- CREATE OR REPLACE preserves the restricted ACL and mutation receipts.

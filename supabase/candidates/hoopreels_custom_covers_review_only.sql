-- REVIEW ONLY. Apply after reviewed submission, worker and durable-publication
-- packages, on disposable actual-schema restore first. No provider writes.
-- Caller must wrap this review-only package in a transaction, as for the other
-- Reel candidate SQL packages. Do not commit a surrounding rehearsal.
ALTER TABLE hoopcheck_reel_submission_private.requests ADD COLUMN cover_ms integer
 CHECK(cover_ms IS NULL OR cover_ms BETWEEN 0 AND 59999);
-- Atomic submission and cover preference: the existing caller-bound execute
-- performs all session/MFA/age/membership/source/consent/rate checks and locks.
CREATE FUNCTION hoopcheck_reel_submission_private.submit_with_cover(p_post uuid,p_cover_ms integer,p_consent boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE receipt jsonb; caller uuid:=auth.uid();
BEGIN
 IF caller IS NULL OR p_cover_ms IS NULL OR p_cover_ms NOT BETWEEN 0 AND 59999
 THEN RAISE EXCEPTION 'Invalid Reel cover' USING ERRCODE='22023'; END IF;
 receipt:=hoopcheck_reel_submission_private.execute('submit',p_post,p_consent);
 IF receipt IS DISTINCT FROM jsonb_build_object('post_id',p_post,'state','pending_review') THEN RAISE EXCEPTION 'Submission not confirmed';END IF;
 UPDATE hoopcheck_reel_submission_private.requests SET cover_ms=p_cover_ms
 WHERE post_id=p_post AND owner_id=caller AND state='pending_review' AND cover_ms IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cover not recorded';END IF;
 RETURN receipt;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.submit_with_cover(uuid,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.submit_with_cover(uuid,integer,boolean) TO authenticated;
CREATE FUNCTION public.submit_reel_with_cover(p_post uuid,p_cover_ms integer,p_consent boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.submit_with_cover(p_post,p_cover_ms,p_consent)
$f$;
REVOKE ALL ON FUNCTION public.submit_reel_with_cover(uuid,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.submit_reel_with_cover(uuid,integer,boolean) TO authenticated;
CREATE FUNCTION hoopcheck_reel_submission_private.catalog_with_covers()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE result jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Catalog denied' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND publication_enabled AND enabled) THEN RETURN '[]'::jsonb;END IF;
 SELECT coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(q)) ORDER BY q."postId"),'[]'::jsonb) INTO result FROM (
 SELECT w.post_id AS "postId",w.asset_id AS "assetId",w.playback_id AS "playbackId",w.moderation_id AS "moderationJobId",true AS reviewed, r.cover_ms AS "coverMs"
 FROM hoopcheck_reel_submission_private.work w JOIN hoopcheck_reel_submission_private.reviews d ON d.post_id=w.post_id
 JOIN hoopcheck_reel_submission_private.requests r ON r.post_id=w.post_id
 WHERE d.decision='approved' AND d.revoked_at IS NULL AND d.reviewer_id IS NOT NULL
 AND d.fence=w.fence AND d.source_sha256=w.approved_sha256 AND d.asset_id=w.asset_id AND d.playback_id=w.playback_id AND d.moderation_id=w.moderation_id
 AND hoopcheck_reel_submission_private.reviewable(w.post_id)
 ORDER BY w.post_id LIMIT 11) q;
 IF jsonb_array_length(result)>10 THEN RAISE EXCEPTION 'Catalog bound exceeded';END IF;
 RETURN result;
END $f$;

REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.catalog_with_covers() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.catalog_with_covers() TO service_role;
CREATE FUNCTION public.read_durable_reel_catalog_with_covers() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.catalog_with_covers()
$f$;
REVOKE ALL ON FUNCTION public.read_durable_reel_catalog_with_covers() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_durable_reel_catalog_with_covers() TO service_role;
-- Rollback only after disabling cover flags: drop public wrappers, then private
-- functions, then the nullable column. Existing catalog and submit stay intact.

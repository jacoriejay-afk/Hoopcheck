-- REVIEW ONLY. Apply after durable publication on an isolated restore.
-- No live deletion or scheduled cleanup is authorized by this candidate.
DO $$ BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.reviews') IS NULL OR to_regclass('hoopcheck_reel_submission_private.cleanup') IS NOT NULL THEN RAISE EXCEPTION 'Cleanup baseline drift';END IF;
END $$;
ALTER TABLE hoopcheck_reel_submission_private.config ADD COLUMN cleanup_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE hoopcheck_reel_submission_private.cleanup(
 post_id uuid PRIMARY KEY REFERENCES hoopcheck_reel_submission_private.work(post_id) ON DELETE RESTRICT,
 fence uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 reason text NOT NULL CHECK(reason IN ('withdrawn','source_removed','rejected','revoked','flagged')),
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN ('claimed','confirmed')),
 claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 confirmed_at timestamptz,
 CHECK((state='confirmed')=(confirmed_at IS NOT NULL))
);
ALTER TABLE hoopcheck_reel_submission_private.cleanup ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.cleanup FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_reel_submission_private.cleanup FROM PUBLIC,anon,authenticated,service_role;
-- Permanent withdrawal/rejection/revocation, deleted request, or provider
-- flag only. Lapsed membership, temporary freeze and disabled intake are
-- not independent authorization to destroy media.
CREATE FUNCTION hoopcheck_reel_submission_private.cleanup_reel(p_action text,p_post uuid,p_fence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE job hoopcheck_reel_submission_private.work%ROWTYPE; req hoopcheck_reel_submission_private.requests%ROWTYPE;
DECLARE decision hoopcheck_reel_submission_private.reviews%ROWTYPE; reason_code text; cleanup_fence uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Cleanup denied' USING ERRCODE='42501';END IF;
 IF p_post IS NULL OR p_action IS NULL OR p_action NOT IN ('claim','confirm') THEN RETURN NULL;END IF;
 IF p_action='confirm' THEN
  UPDATE hoopcheck_reel_submission_private.cleanup SET state='confirmed',confirmed_at=clock_timestamp()
   WHERE post_id=p_post AND fence=p_fence AND state='claimed';
  RETURN to_jsonb(FOUND);
 END IF;
 IF p_fence IS NOT NULL THEN RETURN NULL;END IF;
 SELECT * INTO req FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post;
 IF FOUND THEN PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(req.owner_id::text,17001));END IF;
 PERFORM 1 FROM hoopcheck_reel_submission_private.config WHERE singleton AND cleanup_enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO job FROM hoopcheck_reel_submission_private.work WHERE post_id=p_post FOR UPDATE;
 IF NOT FOUND OR job.upload_id IS NULL OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.cleanup WHERE post_id=p_post) THEN RETURN NULL;END IF;
 -- No guessing an asset ID after an ambiguous POST, PUT or moderation call.
 IF NOT ((job.state='issued' AND job.asset_id IS NULL) OR
 (job.state IN ('human_review','flagged','moderation_submitted') AND job.asset_id IS NOT NULL)) THEN RETURN NULL;END IF;
 SELECT * INTO req FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post;
 SELECT * INTO decision FROM hoopcheck_reel_submission_private.reviews WHERE post_id=p_post;
 reason_code:=CASE WHEN req.post_id IS NULL THEN 'source_removed' WHEN req.state='withdrawn' THEN 'withdrawn'
 WHEN decision.revoked_at IS NOT NULL THEN 'revoked' WHEN decision.decision='rejected' THEN 'rejected'
 WHEN job.state='flagged' THEN 'flagged' END;
 IF reason_code IS NULL THEN RETURN NULL;END IF;
 INSERT INTO hoopcheck_reel_submission_private.cleanup(post_id,reason) VALUES(p_post,reason_code) RETURNING fence INTO cleanup_fence;
 RETURN jsonb_build_object('post_id',p_post,'fence',cleanup_fence,'upload_id',job.upload_id,'asset_id',job.asset_id,'reason',reason_code);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.cleanup_reel(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.cleanup_reel(text,uuid,uuid) TO service_role;
CREATE FUNCTION public.claim_reel_provider_cleanup(p_post uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.cleanup_reel('claim',p_post,NULL)
$f$;
CREATE FUNCTION public.confirm_reel_provider_cleanup(p_post uuid,p_fence uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce((hoopcheck_reel_submission_private.cleanup_reel('confirm',p_post,p_fence)#>>'{}')::boolean,false)
$f$;
REVOKE ALL ON FUNCTION public.claim_reel_provider_cleanup(uuid),public.confirm_reel_provider_cleanup(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_reel_provider_cleanup(uuid),public.confirm_reel_provider_cleanup(uuid,uuid) TO service_role;
-- Retain exact reconciliation receipts, including uncertain claims. No
-- automatic tombstone deletion: legal retention and erasure integration
-- require independent acceptance; cleanup must not reopen lifetime budget.

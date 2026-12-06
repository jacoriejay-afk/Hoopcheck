-- REVIEW ONLY: existing deletion worker + Reel provider cleanup candidates.
-- No retention duration, hosted delete, or complete account erasure claim.
DO $$ BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.cleanup') IS NULL
 OR to_regclass('hoopcheck_deletion_private.worker_state') IS NULL
 OR to_regclass('hoopcheck_deletion_private.worker_receipts') IS NULL
 OR to_regprocedure('public.assert_account_deletion_worker(uuid,uuid,uuid)') IS NULL
 OR to_regclass('hoopcheck_deletion_private.reel_erasure_approvals') IS NOT NULL
 THEN RAISE EXCEPTION 'Reel erasure baseline drift';END IF;
END $$;
CREATE TABLE hoopcheck_deletion_private.reel_erasure_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 legal_hold_cleared boolean NOT NULL DEFAULT false,
 provider_retention_cleared boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_deletion_private.reel_erasure_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 removed_jobs integer NOT NULL CHECK(removed_jobs>=0)
);
ALTER TABLE hoopcheck_deletion_private.reel_erasure_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.reel_erasure_approvals FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.reel_erasure_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.reel_erasure_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.reel_erasure_approvals,hoopcheck_deletion_private.reel_erasure_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
-- A claimed but not yet creating job has performed no provider side effect.
-- Any later state, including lost provider acknowledgements, requires an
-- independently confirmed cleanup receipt; unknown operations block erasure.
CREATE FUNCTION hoopcheck_deletion_private.reel_media_unresolved(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work w
 WHERE w.owner_id=p_owner AND NOT (w.state='claimed' AND w.upload_id IS NULL AND w.asset_id IS NULL AND w.moderation_id IS NULL)
 AND NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.cleanup c WHERE c.post_id=w.post_id AND c.state='confirmed' AND c.confirmed_at IS NOT NULL))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.reel_media_unresolved(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.reel_erasure(p_request uuid,p_owner uuid,p_fence uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE version text; pos integer; n integer; old hoopcheck_deletion_private.reel_erasure_receipts%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_action IS NULL OR p_action NOT IN ('prepare','scrub') THEN RAISE EXCEPTION 'Reel erasure denied' USING ERRCODE='42501';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version,w.next_step INTO version,pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id=p_request AND owner_id=p_owner)
 OR pos IS DISTINCT FROM (CASE WHEN p_action='prepare' THEN 7 ELSE 8 END)
 THEN RAISE EXCEPTION 'Frozen deletion lease required' USING ERRCODE='42501';END IF;
 IF p_action='scrub' THEN
  SELECT * INTO old FROM hoopcheck_deletion_private.reel_erasure_receipts WHERE request_id=p_request;
  IF FOUND THEN
   IF old.policy_version IS DISTINCT FROM version OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
   OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
   OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=p_owner OR revoked_by=p_owner)
   OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources a JOIN public.feed_posts p ON p.id=a.post_id WHERE p.author_id=p_owner)
   THEN RAISE EXCEPTION 'Reel erasure receipt inconsistent';END IF;
   RETURN jsonb_build_object('ok',true,'removed_jobs',old.removed_jobs);
  END IF;
 END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.reel_erasure_approvals WHERE request_id=p_request AND policy_version=version AND legal_hold_cleared
  AND (p_action='prepare' OR provider_retention_cleared) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel erasure scope not approved' USING ERRCODE='42501';END IF;
 IF p_action='prepare' THEN
  -- Irreversible withdrawal only after approved, frozen deletion reaches
  -- media removal. The provider cleanup runner remains a separate effect.
  UPDATE hoopcheck_reel_submission_private.requests SET state='withdrawn',withdrawn_at=clock_timestamp()
  WHERE owner_id=p_owner AND state='pending_review';
  RETURN jsonb_build_object('ok',true,'provider_cleanup_required',hoopcheck_deletion_private.reel_media_unresolved(p_owner));
 END IF;
 IF hoopcheck_deletion_private.reel_media_unresolved(p_owner)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner AND state<>'withdrawn')
 THEN RAISE EXCEPTION 'Reel media erasure not confirmed' USING ERRCODE='42501';END IF;
 -- Do not retain owner identifiers, media IDs, digests or provider receipts
 -- after approved erasure. The anonymous aggregate lifetime budget is fixed.
 DELETE FROM hoopcheck_reel_submission_private.reviews d USING hoopcheck_reel_submission_private.work w WHERE d.post_id=w.post_id AND w.owner_id=p_owner;
 DELETE FROM hoopcheck_reel_submission_private.cleanup c USING hoopcheck_reel_submission_private.work w WHERE c.post_id=w.post_id AND w.owner_id=p_owner;
 DELETE FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT;
 DELETE FROM hoopcheck_reel_submission_private.approved_sources a USING public.feed_posts p WHERE a.post_id=p.id AND p.author_id=p_owner;
 DELETE FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner;
 UPDATE hoopcheck_reel_submission_private.reviews SET reviewer_id=NULL WHERE reviewer_id=p_owner;
 UPDATE hoopcheck_reel_submission_private.reviews SET revoked_by=NULL WHERE revoked_by=p_owner;
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false) THEN RAISE EXCEPTION 'Deletion lease expired' USING ERRCODE='42501';END IF;
 INSERT INTO hoopcheck_deletion_private.reel_erasure_receipts VALUES(p_request,version,n);
 DELETE FROM hoopcheck_deletion_private.reel_erasure_approvals WHERE request_id=p_request;
 RETURN jsonb_build_object('ok',true,'removed_jobs',n);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.reel_erasure(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.reel_erasure(uuid,uuid,uuid,text) TO service_role;
CREATE FUNCTION public.prepare_approved_deletion_reels(p_request uuid,p_owner uuid,p_fence uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.reel_erasure(p_request,p_owner,p_fence,'prepare')
$f$;
CREATE FUNCTION public.scrub_approved_deletion_reels(p_request uuid,p_owner uuid,p_fence uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.reel_erasure(p_request,p_owner,p_fence,'scrub')
$f$;
REVOKE ALL ON FUNCTION public.prepare_approved_deletion_reels(uuid,uuid,uuid),public.scrub_approved_deletion_reels(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.prepare_approved_deletion_reels(uuid,uuid,uuid),public.scrub_approved_deletion_reels(uuid,uuid,uuid) TO service_role;
-- Guard the existing durable checkpoint, including when callers forget the
-- optional sub-operation. No other steps or original media are modified.
CREATE FUNCTION hoopcheck_deletion_private.guard_reel_erasure_checkpoint()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE owner uuid;
BEGIN
 IF NEW.step_number NOT IN (7,8) THEN RETURN NEW;END IF;
 SELECT user_id INTO owner FROM public.account_deletion_requests WHERE id=NEW.request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Deletion owner missing';END IF;
 IF NEW.step_number=7 AND (hoopcheck_deletion_private.reel_media_unresolved(owner)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=owner AND state<>'withdrawn'))
 THEN RAISE EXCEPTION 'Reel media cleanup not confirmed' USING ERRCODE='42501';END IF;
 IF NEW.step_number=8 AND (EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=owner)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=owner)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources a JOIN public.feed_posts p ON p.id=a.post_id WHERE p.author_id=owner)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=owner OR revoked_by=owner))
 THEN RAISE EXCEPTION 'Reel relational erasure not confirmed' USING ERRCODE='42501';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_reel_erasure_checkpoint() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_reel_erasure_checkpoint BEFORE INSERT ON hoopcheck_deletion_private.worker_receipts FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_reel_erasure_checkpoint();
-- Step-specific sub-operations, NOT full step 7/8 receipts. Original source
-- media, external moderation retention, legal policy, and the complete
-- account deletion scheduler require separate acceptance.

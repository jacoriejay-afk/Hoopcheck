-- REVIEW ONLY. Install after #1690 subject registry and stopped legacy worker.
-- Service-only direct Reel CAS, not a queue runner, provider call, or publication.
BEGIN;
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.direct_subject_receipts') IS NULL
 OR to_regprocedure('hoopcheck_reel_submission_private.direct_subject_source(uuid,uuid)') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND NOT worker_enabled)
 THEN RAISE EXCEPTION 'Direct Reel worker requires the stopped inspected-source baseline'; END IF;
END $guard$;
ALTER TABLE hoopcheck_reel_submission_private.config ADD COLUMN direct_worker_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE hoopcheck_reel_submission_private.direct_work (
 reel_id uuid PRIMARY KEY REFERENCES hoopcheck_reel_submission_private.direct_subject_receipts(reel_id) ON DELETE RESTRICT,
 owner_id uuid NOT NULL,
 draft_id uuid NOT NULL,
 source_id uuid NOT NULL,
 source_version text NOT NULL,
 source_updated_at timestamptz NOT NULL,
 source_bytes integer NOT NULL CHECK(source_bytes BETWEEN 1 AND 52428800),
 approved_sha256 text NOT NULL CHECK(approved_sha256 ~ '^[0-9a-f]{64}$'),
 fence uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 state text NOT NULL CHECK(state IN ('claimed','creating','issued','transferring','transferred','moderation_creating','moderation_submitted','human_review','flagged')),
 upload_id text UNIQUE CHECK(upload_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 asset_id text UNIQUE CHECK(asset_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 playback_id text UNIQUE CHECK(playback_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 moderation_id text UNIQUE CHECK(moderation_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hoopcheck_reel_submission_private.direct_work ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.direct_work FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.direct_work FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_reel_submission_private TO service_role;

CREATE FUNCTION hoopcheck_reel_submission_private.direct_worker(p_action text,p_reel uuid,p_fence uuid,p_expected text,p_next text,p_value text,p_extra text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_reel_submission_private.config%ROWTYPE;
DECLARE w hoopcheck_reel_submission_private.direct_work%ROWTYPE;
DECLARE r hoopcheck_reel_submission_private.direct_subject_receipts%ROWTYPE;
DECLARE d hoopcheck_reel_submission_private.direct_drafts%ROWTYPE;
DECLARE external_op boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Direct Reel worker denied' USING ERRCODE='42501';END IF;
 IF p_reel IS NULL OR p_action IS NULL OR p_action NOT IN ('claim','read','advance') THEN RETURN NULL;END IF;
 -- Same shared budget lock as legacy; #1690 intake orders config before draft.
 SELECT * INTO cfg FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO w FROM hoopcheck_reel_submission_private.direct_work WHERE reel_id=p_reel FOR UPDATE;
 IF p_action='advance' AND (w.reel_id IS NULL OR p_fence IS DISTINCT FROM w.fence OR p_expected IS DISTINCT FROM w.state OR p_next IS NULL) THEN RETURN 'false'::jsonb;END IF;
 IF p_action='read' AND w.reel_id IS NULL THEN RETURN NULL;END IF;
 IF p_action='claim' AND (w.reel_id IS NOT NULL OR cfg.lifetime_used>=cfg.lifetime_budget) THEN RETURN NULL;END IF;
 -- An acknowledgement is bookkeeping; it must survive consent withdrawal
 -- after a real operation so we retain the exact cleanup IDs.
 external_op:=p_action<>'advance' OR p_next IN ('creating','transferring','moderation_creating');
 IF external_op THEN
   IF NOT cfg.enabled OR NOT cfg.worker_enabled OR NOT cfg.direct_worker_enabled THEN
     RETURN CASE WHEN p_action='advance' THEN 'false'::jsonb ELSE NULL END;
   END IF;
   SELECT * INTO r FROM hoopcheck_reel_submission_private.direct_subject_receipts WHERE reel_id=p_reel;
   IF r.owner_id IS NOT NULL THEN
     SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_subject_source(r.owner_id,r.draft_id);
   END IF;
   IF d.owner_id IS NULL OR r.consent_version IS DISTINCT FROM 'reel-direct-processing-v1'
   OR (r.storage_id,r.storage_version,r.storage_updated_at) IS DISTINCT FROM (d.storage_id,d.storage_version,d.storage_updated_at)
   OR r.source_sha256 IS NULL OR r.inspected_at IS NULL OR r.inspected_at<r.consent_at
   OR (w.reel_id IS NOT NULL AND (w.owner_id,w.draft_id,w.source_id,w.source_version,w.source_updated_at,w.source_bytes,w.approved_sha256)
      IS DISTINCT FROM (d.owner_id,d.draft_id,d.storage_id,d.storage_version,d.storage_updated_at,d.raw_bytes,r.source_sha256))
   OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton AND enabled AND direct_draft_enabled AND owner_id=d.owner_id)
   OR NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=d.owner_id AND p.account_type='player' AND p.is_adult IS TRUE AND p.moderation_status='normal')
   OR NOT EXISTS(SELECT FROM public.membership_authorizations m WHERE m.user_id=d.owner_id AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing')
     AND coalesce(m.access_status,'active') IN ('active','trialing','pro','premium') AND (m.current_period_end IS NULL OR m.current_period_end>now()))
   OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=d.owner_id AND status IN ('pending','processing','failed','completed'))
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=d.owner_id)
   THEN RETURN CASE WHEN p_action='advance' THEN 'false'::jsonb ELSE NULL END; END IF;
 END IF;
 IF p_action='claim' THEN
   INSERT INTO hoopcheck_reel_submission_private.direct_work(reel_id,owner_id,draft_id,source_id,source_version,source_updated_at,source_bytes,approved_sha256,state)
    VALUES(p_reel,d.owner_id,d.draft_id,d.storage_id,d.storage_version,d.storage_updated_at,d.raw_bytes,r.source_sha256,'claimed') RETURNING * INTO w;
   UPDATE hoopcheck_reel_submission_private.config SET lifetime_used=lifetime_used+1 WHERE singleton;
 END IF;
 IF p_action IN ('claim','read') THEN
   IF w.state='claimed' THEN
     RETURN jsonb_build_object('source_kind','direct_draft','post_id',p_reel,'owner_id',w.owner_id,'fence',w.fence,'state','claimed',
       'draft_id',w.draft_id,'source_id',w.source_id,'source_reference','hoopreels-private-drafts/'||d.object_name,
       'storage_version',w.source_version,'storage_updated_at',w.source_updated_at,'source_bytes',w.source_bytes,'approved_sha256',w.approved_sha256);
   END IF;
   RETURN jsonb_build_object('source_kind','direct_draft','post_id',p_reel,'fence',w.fence,'state',w.state,
     'upload_id',w.upload_id,'asset_id',w.asset_id,'playback_id',w.playback_id,'moderation_id',w.moderation_id);
 END IF;

 IF w.state='claimed' AND p_next='creating' THEN
  IF p_value IS DISTINCT FROM w.approved_sha256 OR p_extra IS NOT NULL THEN RETURN 'false'::jsonb;END IF;
 ELSIF w.state='creating' AND p_next='issued' THEN
  IF p_value IS NULL OR p_value !~ '^[A-Za-z0-9_-]{8,120}$' OR p_extra IS NOT NULL THEN RETURN 'false'::jsonb;END IF;
  w.upload_id:=p_value;
 ELSIF (w.state='issued' AND p_next='transferring') OR (w.state='transferring' AND p_next='transferred') THEN
  IF p_value IS NOT NULL OR p_extra IS NOT NULL THEN RETURN 'false'::jsonb;END IF;
 ELSIF w.state='transferred' AND p_next='moderation_creating' THEN
  IF p_value IS NULL OR p_extra IS NULL OR p_value !~ '^[A-Za-z0-9_-]{8,120}$' OR p_extra !~ '^[A-Za-z0-9_-]{8,120}$' THEN RETURN 'false'::jsonb;END IF;
  w.asset_id:=p_value;w.playback_id:=p_extra;
 ELSIF w.state='moderation_creating' AND p_next='moderation_submitted' THEN
  IF p_value IS NULL OR p_value !~ '^[A-Za-z0-9_-]{8,120}$' OR p_extra IS NOT NULL THEN RETURN 'false'::jsonb;END IF;
  w.moderation_id:=p_value;
 ELSIF w.state='moderation_submitted' AND p_next IN ('human_review','flagged') THEN
  IF p_value IS NOT NULL OR p_extra IS NOT NULL THEN RETURN 'false'::jsonb;END IF;
 ELSE RETURN 'false'::jsonb;END IF;
 UPDATE hoopcheck_reel_submission_private.direct_work SET state=p_next,upload_id=w.upload_id,asset_id=w.asset_id,playback_id=w.playback_id,moderation_id=w.moderation_id,updated_at=clock_timestamp() WHERE reel_id=p_reel;
 RETURN 'true'::jsonb;
END $f$;

REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_worker(text,uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.direct_worker(text,uuid,uuid,text,text,text,text) TO service_role;
CREATE FUNCTION public.claim_reviewed_direct_reel_work(p_reel uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.direct_worker('claim',p_reel,NULL,NULL,NULL,NULL,NULL)
$f$;
CREATE FUNCTION public.read_reviewed_direct_reel_work(p_reel uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.direct_worker('read',p_reel,NULL,NULL,NULL,NULL,NULL)
$f$;
CREATE FUNCTION public.advance_reviewed_direct_reel_work(p_reel uuid,p_fence uuid,p_expected text,p_next text,p_value text,p_extra text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce((hoopcheck_reel_submission_private.direct_worker('advance',p_reel,p_fence,p_expected,p_next,p_value,p_extra)#>>'{}')::boolean,false)
$f$;
REVOKE ALL ON FUNCTION public.claim_reviewed_direct_reel_work(uuid),public.read_reviewed_direct_reel_work(uuid),public.advance_reviewed_direct_reel_work(uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_reviewed_direct_reel_work(uuid),public.read_reviewed_direct_reel_work(uuid),public.advance_reviewed_direct_reel_work(uuid,uuid,text,text,text,text) TO service_role;
COMMIT;

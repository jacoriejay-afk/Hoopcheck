-- REVIEW ONLY. Apply after hoopreels_user_submission_review_only.sql only
-- on a disposable current-schema restore. Provider processing defaults OFF.
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.requests') IS NULL
 OR to_regclass('public.membership_authorizations') IS NULL
 OR to_regclass('hoopcheck_reel_submission_private.work') IS NOT NULL
 THEN RAISE EXCEPTION 'Reel worker baseline drift';END IF;
END $guard$;
ALTER TABLE hoopcheck_reel_submission_private.config ADD COLUMN worker_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN lifetime_budget integer NOT NULL DEFAULT 0 CHECK(lifetime_budget BETWEEN 0 AND 10),
 ADD COLUMN lifetime_used integer NOT NULL DEFAULT 0 CHECK(lifetime_used BETWEEN 0 AND 10);
CREATE TABLE hoopcheck_reel_submission_private.approved_sources(
 post_id uuid PRIMARY KEY REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 approved_sha256 text NOT NULL CHECK(approved_sha256 ~ '^[0-9a-f]{64}$')
);
-- Keep reconciliation IDs even after a post is withdrawn/deleted. An
-- independent retention/erasure integration is required before hosted apply.
CREATE TABLE hoopcheck_reel_submission_private.work(
 post_id uuid PRIMARY KEY,
 owner_id uuid NOT NULL,
 fence uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 approved_sha256 text NOT NULL CHECK(approved_sha256 ~ '^[0-9a-f]{64}$'),
 state text NOT NULL CHECK(state IN ('claimed','creating','issued','transferring','transferred','moderation_creating','moderation_submitted','human_review','flagged')),
 upload_id text UNIQUE CHECK(upload_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 asset_id text UNIQUE CHECK(asset_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 playback_id text UNIQUE CHECK(playback_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 moderation_id text UNIQUE CHECK(moderation_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hoopcheck_reel_submission_private.approved_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.approved_sources FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.work ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.work FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_reel_submission_private.approved_sources,hoopcheck_reel_submission_private.work FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_reel_submission_private TO service_role;
CREATE FUNCTION hoopcheck_reel_submission_private.current_source(p_post uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(
 SELECT FROM hoopcheck_reel_submission_private.requests r
 JOIN public.profiles p ON p.id=r.owner_id
 JOIN hoopcheck_reel_submission_private.approved_sources a ON a.post_id=r.post_id
 CROSS JOIN LATERAL hoopcheck_reel_submission_private.source(r.owner_id,r.post_id) s
 WHERE r.post_id=p_post AND r.state='pending_review' AND p.account_type='player' AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND s.source_id=r.source_id AND s.source_reference=r.source_reference AND s.source_version IS NOT DISTINCT FROM r.source_version
 AND s.source_updated_at=r.source_updated_at AND s.source_bytes=r.source_bytes
 AND EXISTS(SELECT FROM public.membership_authorizations m WHERE m.user_id=r.owner_id AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing')
  AND coalesce(m.access_status,'active') IN ('active','trialing','pro','premium') AND (m.current_period_end IS NULL OR m.current_period_end>now()))
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=r.owner_id AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=r.owner_id))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.current_source(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_reel_submission_private.worker(p_action text,p_post uuid,p_fence uuid,p_expected text,p_next text,p_value text,p_extra text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_reel_submission_private.config%ROWTYPE; w hoopcheck_reel_submission_private.work%ROWTYPE;
DECLARE r hoopcheck_reel_submission_private.requests%ROWTYPE; approved text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker denied' USING ERRCODE='42501';END IF;
 IF p_post IS NULL OR p_action IS NULL OR p_action NOT IN ('claim','read','advance') THEN RETURN NULL;END IF;
 -- Same lock order as owner consent operations (owner, then configuration).
 -- Serialize budget and transitions without any provider network operation.
 SELECT * INTO r FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post;
 IF FOUND THEN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(r.owner_id::text,17001));
  SELECT * INTO r FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post;
 END IF;
 SELECT * INTO cfg FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 IF p_action='claim' THEN
  IF NOT cfg.worker_enabled OR NOT cfg.enabled OR cfg.lifetime_used>=cfg.lifetime_budget
  OR NOT hoopcheck_reel_submission_private.current_source(p_post)
  OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE post_id=p_post) THEN RETURN NULL;END IF;
  SELECT approved_sha256 INTO approved FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=p_post;
  INSERT INTO hoopcheck_reel_submission_private.work(post_id,owner_id,state,approved_sha256) VALUES(p_post,r.owner_id,'claimed',approved) RETURNING * INTO w;
  UPDATE hoopcheck_reel_submission_private.config SET lifetime_used=lifetime_used+1 WHERE singleton;
  RETURN jsonb_build_object('state','claimed','post_id',p_post,'owner_id',r.owner_id,'fence',w.fence,'source_id',r.source_id,'source_reference',r.source_reference,'source_bytes',r.source_bytes,'approved_sha256',approved);
 END IF;
 SELECT * INTO w FROM hoopcheck_reel_submission_private.work WHERE post_id=p_post FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 IF p_action='read' THEN
  IF r.owner_id IS DISTINCT FROM w.owner_id OR NOT cfg.worker_enabled OR NOT cfg.enabled OR NOT hoopcheck_reel_submission_private.current_source(p_post) OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=p_post AND approved_sha256=w.approved_sha256) THEN RETURN NULL;END IF;
  -- Existing pre-provider claim: no new budget or fence.
  IF w.state='claimed' THEN
   RETURN jsonb_build_object('state','claimed','post_id',p_post,'owner_id',r.owner_id,'fence',w.fence,'source_id',r.source_id,'source_reference',r.source_reference,'source_bytes',r.source_bytes,'approved_sha256',w.approved_sha256);
  END IF;
  RETURN jsonb_build_object('post_id',p_post,'fence',w.fence,'state',w.state,'upload_id',w.upload_id,'asset_id',w.asset_id,'moderation_id',w.moderation_id);
 END IF;
 IF p_fence IS DISTINCT FROM w.fence OR p_expected IS DISTINCT FROM w.state OR p_next IS NULL THEN RETURN 'false'::jsonb;END IF;
 -- Only transitions that reserve a new external operation need fresh consent.
 -- Receipts are recorded even after consent is revoked, for exact cleanup.
 IF p_next IN ('creating','transferring','moderation_creating') AND
 (r.owner_id IS DISTINCT FROM w.owner_id OR NOT cfg.worker_enabled OR NOT cfg.enabled OR NOT hoopcheck_reel_submission_private.current_source(p_post) OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=p_post AND approved_sha256=w.approved_sha256)) THEN RETURN 'false'::jsonb;END IF;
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
 UPDATE hoopcheck_reel_submission_private.work SET state=p_next,upload_id=w.upload_id,asset_id=w.asset_id,playback_id=w.playback_id,moderation_id=w.moderation_id,updated_at=clock_timestamp() WHERE post_id=p_post;
 RETURN 'true'::jsonb;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.worker(text,uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.worker(text,uuid,uuid,text,text,text,text) TO service_role;
CREATE FUNCTION public.claim_reviewed_reel_work(p_post uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.worker('claim',p_post,NULL,NULL,NULL,NULL,NULL)
$f$;
CREATE FUNCTION public.read_reviewed_reel_work(p_post uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.worker('read',p_post,NULL,NULL,NULL,NULL,NULL)
$f$;
CREATE FUNCTION public.advance_reviewed_reel_work(p_post uuid,p_fence uuid,p_expected text,p_next text,p_value text,p_extra text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce((hoopcheck_reel_submission_private.worker('advance',p_post,p_fence,p_expected,p_next,p_value,p_extra)#>>'{}')::boolean,false)
$f$;
REVOKE ALL ON FUNCTION public.claim_reviewed_reel_work(uuid),public.read_reviewed_reel_work(uuid),public.advance_reviewed_reel_work(uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_reviewed_reel_work(uuid),public.read_reviewed_reel_work(uuid),public.advance_reviewed_reel_work(uuid,uuid,text,text,text,text) TO service_role;
-- No catalog insertion or approval. Human visual/audio review and durable
-- withdrawal/deletion reconciliation still required before publication.

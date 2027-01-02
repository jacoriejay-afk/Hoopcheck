-- Review only. This transaction always rolls back. Installation, a trusted
-- allowance attestation, a version-bound storage adapter and route cutover each
-- require separate review. No allowance is issued by this candidate.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = pg_catalog, public;
DO $guard$
BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.storage_work') IS NULL
 OR to_regclass('hoopcheck_reel_submission_private.config') IS NULL
 OR to_regprocedure('hoopcheck_reel_submission_private.storage_outputs_current(uuid)') IS NULL
 OR to_regprocedure('hoopcheck_reel_submission_private.storage_source_current(uuid)') IS NULL
 OR to_regprocedure('public.reserve_bounded_reel_delivery(uuid,uuid,uuid,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Bounded Reel baseline unavailable or already present'; END IF;
END $guard$;

CREATE TABLE hoopcheck_reel_submission_private.bounded_delivery_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 enabled boolean NOT NULL DEFAULT false,
 evidence_sha256 text CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz,
 byte_budget bigint NOT NULL DEFAULT 0 CHECK (byte_budget >= 0),
 bytes_reserved bigint NOT NULL DEFAULT 0 CHECK (bytes_reserved >= 0 AND bytes_reserved <= byte_budget),
 CHECK (NOT enabled OR (evidence_sha256 IS NOT NULL AND expires_at IS NOT NULL AND byte_budget > 0))
);
INSERT INTO hoopcheck_reel_submission_private.bounded_delivery_config(singleton) VALUES (true);
CREATE TABLE hoopcheck_reel_submission_private.bounded_delivery_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 post_id uuid NOT NULL, fence uuid NOT NULL, viewer_id uuid NOT NULL,
 asset_kind text NOT NULL CHECK (asset_kind IN ('video','poster')),
 object_version text NOT NULL, object_bytes bigint NOT NULL CHECK (object_bytes > 0),
 reserved_bytes bigint NOT NULL CHECK (reserved_bytes = 2 * object_bytes),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hoopcheck_reel_submission_private.bounded_delivery_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.bounded_delivery_config FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.bounded_delivery_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.bounded_delivery_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.bounded_delivery_config,
 hoopcheck_reel_submission_private.bounded_delivery_receipts FROM PUBLIC,anon,authenticated,service_role;

-- Server-only reservation. The caller verifies the short-lived viewer-bound
-- capability and authorization before invoking this function. Every attempted
-- read reserves a full upstream object plus a full downstream object, including
-- range requests and failures. No refund or automatic cycle reset is provided.
CREATE FUNCTION public.reserve_bounded_reel_delivery(p_post uuid,p_fence uuid,p_viewer uuid,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE cfg hoopcheck_reel_submission_private.bounded_delivery_config%ROWTYPE;
 base hoopcheck_reel_submission_private.config%ROWTYPE;
 w hoopcheck_reel_submission_private.storage_work%ROWTYPE;
 v_owner uuid; n bigint; sha text; ver text; receipt uuid; cost bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_post IS NULL OR p_fence IS NULL
 OR p_viewer IS NULL OR p_kind IS NULL OR p_kind NOT IN ('video','poster') THEN RETURN NULL; END IF;
 SELECT s.owner_id INTO v_owner FROM hoopcheck_reel_submission_private.storage_work s
 WHERE s.post_id=p_post AND s.fence=p_fence;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text,17001));
 SELECT * INTO base FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT base.enabled OR NOT base.publication_enabled OR base.worker_enabled
 OR NOT base.storage_delivery_enabled OR NOT base.storage_cleanup_qualified
 OR base.storage_allowance_evidence IS NULL OR base.storage_allowance_until IS NULL
 OR base.storage_allowance_until<=clock_timestamp() THEN RETURN NULL; END IF;
 SELECT * INTO cfg FROM hoopcheck_reel_submission_private.bounded_delivery_config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg.evidence_sha256 IS NULL OR cfg.expires_at IS NULL
 OR cfg.expires_at<=clock_timestamp() OR cfg.expires_at>base.storage_allowance_until THEN RETURN NULL; END IF;
 SELECT * INTO w FROM hoopcheck_reel_submission_private.storage_work
 WHERE post_id=p_post AND fence=p_fence AND storage_work.owner_id=v_owner FOR UPDATE;
 IF NOT FOUND OR w.state<>'approved'
 OR hoopcheck_reel_submission_private.storage_source_current(p_post) IS NOT TRUE
 OR hoopcheck_reel_submission_private.storage_outputs_current(p_post) IS NOT TRUE THEN RETURN NULL; END IF;
 IF p_kind='video' THEN n:=w.video_bytes; sha:=w.video_sha256; ver:=w.video_version;
 ELSE n:=w.thumbnail_bytes; sha:=w.thumbnail_sha256; ver:=w.thumbnail_version; END IF;
 IF n IS NULL OR n<1 OR n>(CASE WHEN p_kind='video' THEN 52428800 ELSE 750000 END)
 OR sha IS NULL OR sha !~ '^[0-9a-f]{64}$' OR ver IS NULL OR length(ver) NOT BETWEEN 1 AND 1024
 THEN RETURN NULL; END IF;
 cost:=2*n;
 IF cfg.bytes_reserved>cfg.byte_budget-cost THEN RETURN NULL; END IF;
 UPDATE hoopcheck_reel_submission_private.bounded_delivery_config SET bytes_reserved=bytes_reserved+cost WHERE singleton;
 INSERT INTO hoopcheck_reel_submission_private.bounded_delivery_receipts(post_id,fence,viewer_id,asset_kind,object_version,object_bytes,reserved_bytes)
 VALUES(p_post,p_fence,p_viewer,p_kind,ver,n,cost) RETURNING id INTO receipt;
 RETURN jsonb_build_object('reservation',receipt,'owner',v_owner,'bytes',n,'sha256',sha,'version',ver,
  'path','reel-processed/'||v_owner||'/'||p_post||'/'||p_fence||'/'||CASE WHEN p_kind='video' THEN 'video.mp4' ELSE 'thumbnail.jpg' END);
END $f$;
REVOKE ALL ON FUNCTION public.reserve_bounded_reel_delivery(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_bounded_reel_delivery(uuid,uuid,uuid,text) TO service_role;
ROLLBACK;

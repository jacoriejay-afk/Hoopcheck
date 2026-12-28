-- Review-only, not a migration. Install only in an independently approved
-- project after exact schema/allowance/cleanup qualification. All gates OFF.
BEGIN;
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.work') IS NULL
 OR to_regprocedure('hoopcheck_reel_submission_private.current_source(uuid)') IS NULL
 OR to_regclass('hoopcheck_reel_submission_private.storage_work') IS NOT NULL
 THEN RAISE EXCEPTION 'Reel Storage baseline drift'; END IF;
END $guard$;
ALTER TABLE hoopcheck_reel_submission_private.config
 ADD COLUMN storage_worker_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN storage_delivery_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN storage_allowance_until timestamptz,
 ADD COLUMN storage_allowance_evidence text CHECK(storage_allowance_evidence ~ '^[0-9a-f]{64}$'),
 ADD COLUMN storage_cleanup_qualified boolean NOT NULL DEFAULT false,
 ADD COLUMN storage_lifetime_budget integer NOT NULL DEFAULT 0 CHECK(storage_lifetime_budget BETWEEN 0 AND 10),
 ADD COLUMN storage_lifetime_used integer NOT NULL DEFAULT 0 CHECK(storage_lifetime_used BETWEEN 0 AND 10),
 ADD COLUMN storage_delivery_budget integer NOT NULL DEFAULT 0 CHECK(storage_delivery_budget BETWEEN 0 AND 1000),
 ADD COLUMN storage_delivery_used integer NOT NULL DEFAULT 0 CHECK(storage_delivery_used BETWEEN 0 AND 1000),
 ADD CONSTRAINT reel_storage_mux_exclusive CHECK(NOT(storage_worker_enabled AND worker_enabled));
CREATE TABLE hoopcheck_reel_submission_private.storage_work(
 post_id uuid PRIMARY KEY, owner_id uuid NOT NULL, fence uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 source_id uuid NOT NULL, source_reference text NOT NULL, source_version text, source_updated_at timestamptz NOT NULL,
 source_bytes bigint NOT NULL CHECK(source_bytes BETWEEN 1 AND 52428800),
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN ('claimed','storing','stored','scanning','approved','held','flagged')),
 transcode_evidence_sha256 text CHECK(transcode_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 video_sha256 text CHECK(video_sha256 ~ '^[0-9a-f]{64}$'), thumbnail_sha256 text CHECK(thumbnail_sha256 ~ '^[0-9a-f]{64}$'),
 video_bytes bigint CHECK(video_bytes BETWEEN 1 AND 52428800), thumbnail_bytes bigint CHECK(thumbnail_bytes BETWEEN 4 AND 750000),
 duration_ms integer CHECK(duration_ms BETWEEN 1 AND 60000), width integer CHECK(width BETWEEN 1 AND 1920), height integer CHECK(height BETWEEN 1 AND 1920),
 audio boolean, video_id uuid UNIQUE, thumbnail_id uuid UNIQUE, video_version text, thumbnail_version text,
 scan_id uuid UNIQUE, scan_expires_at timestamptz, moderation_evidence_sha256 text CHECK(moderation_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(video_id IS NULL OR video_id IS DISTINCT FROM thumbnail_id)
);
CREATE TABLE hoopcheck_reel_submission_private.storage_scan_inputs(
 post_id uuid NOT NULL REFERENCES hoopcheck_reel_submission_private.storage_work(post_id),
 scan_id uuid NOT NULL, sequence integer NOT NULL CHECK(sequence BETWEEN 1 AND 241),
 input_sha256 text NOT NULL CHECK(input_sha256 ~ '^[0-9a-f]{64}$'),
 scope_sha256 text NOT NULL CHECK(scope_sha256 ~ '^[0-9a-f]{64}$'),
 state text NOT NULL CHECK(state IN ('burned','no_signal','review')),
 receipt_sha256 text UNIQUE CHECK(receipt_sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(post_id,sequence)
);
ALTER TABLE hoopcheck_reel_submission_private.storage_work ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.storage_work FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.storage_scan_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.storage_scan_inputs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.storage_work,hoopcheck_reel_submission_private.storage_scan_inputs FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY reel_processed_no_client_objects ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING(NOT(bucket_id='hoopfeed-private-videos' AND name LIKE 'reel-processed/%'))
 WITH CHECK(NOT(bucket_id='hoopfeed-private-videos' AND name LIKE 'reel-processed/%'));
CREATE FUNCTION hoopcheck_reel_submission_private.storage_source_current(p_post uuid) RETURNS boolean
 LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_reel_submission_private.storage_work w
 JOIN hoopcheck_reel_submission_private.requests r ON r.post_id=w.post_id AND r.owner_id=w.owner_id
 JOIN hoopcheck_reel_submission_private.approved_sources a ON a.post_id=w.post_id AND a.approved_sha256=w.source_sha256
 WHERE w.post_id=p_post AND r.source_id=w.source_id AND r.source_reference=w.source_reference
 AND r.source_version IS NOT DISTINCT FROM w.source_version AND r.source_updated_at=w.source_updated_at AND r.source_bytes=w.source_bytes
 AND hoopcheck_reel_submission_private.current_source(w.post_id))
$f$;
CREATE FUNCTION hoopcheck_reel_submission_private.storage_outputs_current(p_post uuid) RETURNS boolean
 LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_reel_submission_private.storage_work w
 JOIN storage.objects v ON v.id=w.video_id AND v.version=w.video_version AND v.bucket_id='hoopfeed-private-videos'
 JOIN storage.objects t ON t.id=w.thumbnail_id AND t.version=w.thumbnail_version AND t.bucket_id=v.bucket_id
 JOIN storage.buckets b ON b.id=v.bucket_id AND b.public=false
 WHERE w.post_id=p_post AND v.name='reel-processed/'||w.owner_id||'/'||w.post_id||'/'||w.fence||'/video.mp4'
 AND t.name='reel-processed/'||w.owner_id||'/'||w.post_id||'/'||w.fence||'/thumbnail.jpg'
 AND v.archived_at IS NULL AND t.archived_at IS NULL AND NOT v.is_delete_marker AND NOT t.is_delete_marker
 AND NOT v.is_versioned AND NOT t.is_versioned AND v.metadata->>'size'=w.video_bytes::text AND t.metadata->>'size'=w.thumbnail_bytes::text
 AND v.metadata->>'mimetype'='video/mp4' AND t.metadata->>'mimetype'='image/jpeg')
$f$;
-- A single coordinator, owner lock then config lock, per-post fenced effects.
CREATE FUNCTION hoopcheck_reel_submission_private.storage_worker(p_action text,p_post uuid,p_fence uuid,p_data jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_reel_submission_private.config%ROWTYPE;
DECLARE r hoopcheck_reel_submission_private.requests%ROWTYPE;
DECLARE w hoopcheck_reel_submission_private.storage_work%ROWTYPE;
DECLARE v storage.objects%ROWTYPE; t storage.objects%ROWTYPE; prefix text; n integer; expected integer; decision text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Reel Storage denied' USING ERRCODE='42501'; END IF;
 IF p_post IS NULL OR p_action IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
 SELECT * INTO r FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(r.owner_id::text,17001));
 SELECT * INTO cfg FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.storage_worker_enabled OR cfg.worker_enabled OR NOT cfg.storage_cleanup_qualified
 OR cfg.storage_allowance_evidence IS NULL OR cfg.storage_allowance_until IS NULL OR cfg.storage_allowance_until<=clock_timestamp() THEN RETURN NULL; END IF;
 SELECT * INTO w FROM hoopcheck_reel_submission_private.storage_work WHERE post_id=p_post FOR UPDATE;
 IF p_action='claim' THEN
  IF FOUND OR cfg.storage_lifetime_used>=cfg.storage_lifetime_budget OR NOT hoopcheck_reel_submission_private.current_source(p_post)
  OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE post_id=p_post) THEN RETURN NULL; END IF;
  INSERT INTO hoopcheck_reel_submission_private.storage_work(post_id,owner_id,source_id,source_reference,source_version,source_updated_at,source_bytes,source_sha256)
  SELECT r.post_id,r.owner_id,r.source_id,r.source_reference,r.source_version,r.source_updated_at,r.source_bytes,a.approved_sha256
  FROM hoopcheck_reel_submission_private.approved_sources a WHERE a.post_id=p_post RETURNING * INTO w;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE hoopcheck_reel_submission_private.config SET storage_lifetime_used=storage_lifetime_used+1 WHERE singleton;
  RETURN jsonb_build_object('state','claimed','post_id',w.post_id,'owner_id',w.owner_id,'fence',w.fence,
   'source_id',w.source_id,'source_reference',w.source_reference,'source_bytes',w.source_bytes,'approved_sha256',w.source_sha256);
 END IF;
 IF NOT FOUND OR w.fence IS DISTINCT FROM p_fence OR NOT hoopcheck_reel_submission_private.storage_source_current(p_post)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE post_id=p_post) THEN RETURN NULL; END IF;
 prefix:='reel-processed/'||w.owner_id||'/'||w.post_id||'/'||w.fence||'/';
 IF p_action='current' THEN
  IF w.state IN ('stored','scanning','approved') AND NOT hoopcheck_reel_submission_private.storage_outputs_current(p_post) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('state',w.state,'post_id',w.post_id,'owner_id',w.owner_id,'fence',w.fence,'source_sha256',w.source_sha256,
   'source_id',w.source_id,'video_id',w.video_id,'video_version',w.video_version,'thumbnail_id',w.thumbnail_id,'thumbnail_version',w.thumbnail_version);
 ELSIF p_action='begin_store' AND w.state='claimed' THEN
  IF p_data->>'source_sha256' IS DISTINCT FROM w.source_sha256 OR coalesce(p_data->>'evidence_sha256','') !~ '^[0-9a-f]{64}$'
  OR coalesce(p_data->>'video_sha256','') !~ '^[0-9a-f]{64}$' OR coalesce(p_data->>'thumbnail_sha256','') !~ '^[0-9a-f]{64}$'
  OR jsonb_typeof(p_data->'audio') IS DISTINCT FROM 'boolean'
  OR coalesce(p_data->>'video_bytes','') !~ '^[0-9]{1,8}$' OR coalesce(p_data->>'thumbnail_bytes','') !~ '^[0-9]{1,6}$'
  OR coalesce(p_data->>'duration_ms','') !~ '^[0-9]{1,5}$' OR coalesce(p_data->>'video_width','') !~ '^[0-9]{1,4}$'
  OR coalesce(p_data->>'video_height','') !~ '^[0-9]{1,4}$' THEN RETURN NULL; END IF;
  IF (p_data->>'video_bytes')::bigint NOT BETWEEN 1 AND 52428800 OR (p_data->>'thumbnail_bytes')::bigint NOT BETWEEN 4 AND 750000
  OR (p_data->>'duration_ms')::integer NOT BETWEEN 1 AND 60000 OR least((p_data->>'video_width')::integer,(p_data->>'video_height')::integer) NOT BETWEEN 1 AND 1080
  OR greatest((p_data->>'video_width')::integer,(p_data->>'video_height')::integer)>1920 THEN RETURN NULL; END IF;
  UPDATE hoopcheck_reel_submission_private.storage_work SET state='storing',transcode_evidence_sha256=p_data->>'evidence_sha256',
   video_sha256=p_data->>'video_sha256',thumbnail_sha256=p_data->>'thumbnail_sha256',video_bytes=(p_data->>'video_bytes')::bigint,
   thumbnail_bytes=(p_data->>'thumbnail_bytes')::bigint,duration_ms=(p_data->>'duration_ms')::integer,width=(p_data->>'video_width')::integer,
   height=(p_data->>'video_height')::integer,audio=(p_data->>'audio')::boolean,updated_at=clock_timestamp() WHERE post_id=p_post;
  RETURN 'true'::jsonb;
 ELSIF p_action='stored' AND w.state='storing' THEN
  IF p_data->>'video_sha256' IS DISTINCT FROM w.video_sha256 OR p_data->>'thumbnail_sha256' IS DISTINCT FROM w.thumbnail_sha256 THEN RETURN NULL; END IF;
  SELECT * INTO v FROM storage.objects WHERE bucket_id='hoopfeed-private-videos' AND name=prefix||'video.mp4'
    AND archived_at IS NULL AND NOT is_delete_marker AND NOT is_versioned AND version IS NOT NULL
    AND metadata->>'size'=w.video_bytes::text AND metadata->>'mimetype'='video/mp4';
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO t FROM storage.objects WHERE bucket_id='hoopfeed-private-videos' AND name=prefix||'thumbnail.jpg'
    AND archived_at IS NULL AND NOT is_delete_marker AND NOT is_versioned AND version IS NOT NULL
    AND metadata->>'size'=w.thumbnail_bytes::text AND metadata->>'mimetype'='image/jpeg';
  IF NOT FOUND OR v.id=t.id THEN RETURN NULL; END IF;
  UPDATE hoopcheck_reel_submission_private.storage_work SET state='stored',video_id=v.id,video_version=v.version,
    thumbnail_id=t.id,thumbnail_version=t.version,updated_at=clock_timestamp() WHERE post_id=p_post;
  RETURN 'true'::jsonb;
 ELSIF p_action='claim_scan' AND w.state='stored' AND hoopcheck_reel_submission_private.storage_outputs_current(p_post) THEN
  UPDATE hoopcheck_reel_submission_private.storage_work SET state='scanning',scan_id=gen_random_uuid(),
   scan_expires_at=least(clock_timestamp()+interval '5 minutes',cfg.storage_allowance_until),updated_at=clock_timestamp()
   WHERE post_id=p_post RETURNING * INTO w;
  RETURN jsonb_build_object('state','claimed','kind','reel-storage-scan/1','post_id',w.post_id,'owner_id',w.owner_id,'fence',w.fence,
   'source_id',w.source_id,'source_sha256',w.source_sha256,'scan_id',w.scan_id,'video_id',w.video_id,'video_version',w.video_version,
   'video_sha256',w.video_sha256,'thumbnail_id',w.thumbnail_id,'thumbnail_version',w.thumbnail_version,'thumbnail_sha256',w.thumbnail_sha256,
   'video_bytes',w.video_bytes,'thumbnail_bytes',w.thumbnail_bytes,'transcode_evidence_sha256',w.transcode_evidence_sha256,
   'duration_ms',w.duration_ms,'audio',w.audio,'expires_at',w.scan_expires_at);
 ELSIF w.state='scanning' AND p_data->>'scan_id'=w.scan_id::text AND w.scan_expires_at>clock_timestamp()
 AND hoopcheck_reel_submission_private.storage_outputs_current(p_post) THEN
  expected:=ceil(w.duration_ms*4.0/1000)::integer+1;
  IF p_action='burn' THEN
   SELECT count(*) INTO n FROM hoopcheck_reel_submission_private.storage_scan_inputs WHERE post_id=p_post;
   IF (p_data->>'sequence')::integer IS DISTINCT FROM n+1 OR n>=expected
   OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.storage_scan_inputs WHERE post_id=p_post AND state IN ('burned','review')) THEN RETURN NULL; END IF;
   INSERT INTO hoopcheck_reel_submission_private.storage_scan_inputs VALUES(p_post,w.scan_id,n+1,p_data->>'input_sha256',p_data->>'scope_sha256','burned',NULL);
   RETURN 'true'::jsonb;
  ELSIF p_action='settle' AND p_data->>'state' IN ('no_signal','review') THEN
   UPDATE hoopcheck_reel_submission_private.storage_scan_inputs SET state=p_data->>'state',receipt_sha256=p_data->>'receipt_sha256'
   WHERE post_id=p_post AND scan_id=w.scan_id AND sequence=(p_data->>'sequence')::integer AND state='burned'
     AND input_sha256=p_data->>'input_sha256' AND scope_sha256=p_data->>'scope_sha256';
   RETURN to_jsonb(FOUND);
  ELSIF p_action='finish' THEN
   IF p_data->>'evidence_sha256' IS NULL OR coalesce(p_data->>'evidence_sha256','') !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
   SELECT count(*) INTO n FROM hoopcheck_reel_submission_private.storage_scan_inputs WHERE post_id=p_post AND state='no_signal';
   decision:=CASE WHEN EXISTS(SELECT FROM hoopcheck_reel_submission_private.storage_scan_inputs WHERE post_id=p_post AND state='review') THEN 'flagged'
    WHEN p_data->>'state'='clear_candidate' AND w.audio IS FALSE AND n=expected AND cfg.auto_publish_enabled AND cfg.review_enabled AND cfg.publication_enabled THEN 'approved' ELSE 'held' END;
   UPDATE hoopcheck_reel_submission_private.storage_work SET state=decision,moderation_evidence_sha256=p_data->>'evidence_sha256',updated_at=clock_timestamp() WHERE post_id=p_post;
   RETURN to_jsonb(decision);
  END IF;
 END IF;
 RETURN NULL;
END $f$;
CREATE FUNCTION public.storage_reel_worker(p_action text,p_post uuid,p_fence uuid,p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.storage_worker(p_action,p_post,p_fence,p_data)
$f$;
CREATE FUNCTION hoopcheck_reel_submission_private.storage_catalog() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE result jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Reel Storage catalog denied' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND enabled AND publication_enabled AND storage_delivery_enabled
 AND storage_cleanup_qualified AND storage_allowance_evidence IS NOT NULL AND storage_allowance_until>clock_timestamp()) THEN RETURN '[]'::jsonb; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('postId',w.post_id,'ownerId',w.owner_id,'fence',w.fence,'videoId',w.video_id,'thumbnailId',w.thumbnail_id,
 'videoVersion',w.video_version,'thumbnailVersion',w.thumbnail_version,'durationMs',w.duration_ms,'width',w.width,'height',w.height) ORDER BY w.post_id),'[]'::jsonb) INTO result
 FROM hoopcheck_reel_submission_private.storage_work w WHERE w.state='approved' AND w.audio IS FALSE AND w.moderation_evidence_sha256 IS NOT NULL
 AND hoopcheck_reel_submission_private.storage_source_current(w.post_id) AND hoopcheck_reel_submission_private.storage_outputs_current(w.post_id);
 IF jsonb_array_length(result)>10 THEN RAISE EXCEPTION 'Reel Storage catalog bound'; END IF;
 RETURN result;
END $f$;
CREATE FUNCTION public.read_durable_storage_reel_catalog() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.storage_catalog()
$f$;
CREATE FUNCTION hoopcheck_reel_submission_private.storage_delivery(p_post uuid,p_fence uuid,p_viewer uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_reel_submission_private.config%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_viewer IS NULL THEN RETURN false;END IF;
 SELECT * INTO cfg FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.publication_enabled OR NOT cfg.storage_delivery_enabled OR NOT cfg.storage_cleanup_qualified
 OR cfg.storage_allowance_evidence IS NULL OR cfg.storage_allowance_until IS NULL OR cfg.storage_allowance_until<=clock_timestamp()
 OR cfg.storage_delivery_used>=cfg.storage_delivery_budget THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.storage_work WHERE post_id=p_post AND fence=p_fence AND state='approved')
 OR NOT hoopcheck_reel_submission_private.storage_source_current(p_post) OR NOT hoopcheck_reel_submission_private.storage_outputs_current(p_post) THEN RETURN false;END IF;
 UPDATE hoopcheck_reel_submission_private.config SET storage_delivery_used=storage_delivery_used+1 WHERE singleton;
 RETURN true;
END $f$;
CREATE FUNCTION public.reserve_storage_reel_delivery(p_post uuid,p_fence uuid,p_viewer uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.storage_delivery(p_post,p_fence,p_viewer)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.storage_source_current(uuid),hoopcheck_reel_submission_private.storage_outputs_current(uuid),
 hoopcheck_reel_submission_private.storage_worker(text,uuid,uuid,jsonb),hoopcheck_reel_submission_private.storage_catalog(),
 hoopcheck_reel_submission_private.storage_delivery(uuid,uuid,uuid),public.storage_reel_worker(text,uuid,uuid,jsonb),
 public.read_durable_storage_reel_catalog(),public.reserve_storage_reel_delivery(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.storage_worker(text,uuid,uuid,jsonb),hoopcheck_reel_submission_private.storage_catalog(),
 hoopcheck_reel_submission_private.storage_delivery(uuid,uuid,uuid),public.storage_reel_worker(text,uuid,uuid,jsonb),
 public.read_durable_storage_reel_catalog(),public.reserve_storage_reel_delivery(uuid,uuid,uuid) TO service_role;
-- Do not install until isolated qualification, shared provider allowance and
-- exact cleanup/deletion integration are approved. No automatic migration.
ROLLBACK;

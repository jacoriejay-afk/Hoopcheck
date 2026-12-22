-- REVIEW ONLY / isolated Story synthetic cleanup. LIVE-SHAPE
-- RECONCILIATION Dec 22, 2026 (second correction; supersedes the Part A
-- table model of the earlier Dec 22 correction).
--
-- Authenticated dashboard reads of the isolated project
-- (HoopCheck-Isolated-Acceptance, oibsppyngtbfaitlxlvl) on Dec 22, 2026
-- established the LIVE reservation surface, and it differs from the
-- earlier Part A representation in this file:
--
--   * The live table hoopcheck_story_inspection
--     .exact_storage_cleanup_reservation has exactly these columns:
--     singleton, manifest (jsonb), manifest_sha256, worker_blob, state,
--     approved_run, approved_revision, armed_at, expires_at,
--     claimed_at, claim_id, created_at — one row, state 'prepared'.
--     It has NO disposition / published / upload_expires_at /
--     latest_upload_issued_at / writers_fenced / provenance /
--     eligible_no_earlier_than / objects / burned_at / receipt columns:
--     the identity and object evidence lives in the manifest jsonb.
--     (Exact types/constraints for singleton and worker_blob were not
--     part of the verified read; the DDL below represents them and the
--     live definitions govern.)
--   * The ONLY installed contract function is
--     claim_exact_storage_cleanup_reservation(p_run text,
--     p_revision text, p_manifest text, p_claim uuid) RETURNS boolean
--     (OID-verified; no overloads). Its live body is unknown; the Part A
--     representation below implements the owner-verified semantics
--     against the live columns (armed -> claimed exactly once when the
--     presented run/revision match the armed binding in approved_run /
--     approved_revision, the arming has not expired, and the manifest
--     eligibility instant has passed; records p_claim + claimed_at).
--   * arm / read / complete companions are NOT INSTALLED. Part A below
--     carries them as authored against the live shape (rehearsed on
--     disposable PostgreSQL 17.5; install deliverable:
--     story-cleanup-companion-install-2026-12-22.sql in the workspace).
--
-- KNOWN GAP, unchanged by this reconciliation: the worker binding
-- (lib/server/story-video-cleanup-repository.ts) validates seven
-- readback fields that cannot be sourced from the live table shape —
-- disposition, published, upload_expires_at, latest_upload_issued_at,
-- writers_fenced, provenance, burned_at — and the live table has no
-- receipt column for complete_* to persist into. The readback below
-- omits those fields rather than fabricating them, so the binding
-- fails closed on the readback until their live source is established.
-- Do NOT dispatch against this surface until that gap is resolved:
-- arm + claim would succeed and strand the reservation in 'claimed'.
--
-- PART B (further below) is unchanged from the earlier draft: auxiliary
-- functions that are NOT INSTALLED and NOT part of the contract. Do
-- not install Part B. Part A must never be installed on production.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE SCHEMA IF NOT EXISTS hoopcheck_story_inspection;
-- Source representation of the live table (installed by migrations
-- 20261222055811 / 20261222055830, per the earlier correction record;
-- column set as read live Dec 22, 2026 — see header).
CREATE TABLE hoopcheck_story_inspection.exact_storage_cleanup_reservation(
 singleton boolean,
 manifest jsonb NOT NULL,
 manifest_sha256 text NOT NULL,
 worker_blob text,
 state text NOT NULL DEFAULT 'prepared',
 approved_run text,
 approved_revision text,
 armed_at timestamptz,
 expires_at timestamptz,
 claimed_at timestamptz,
 claim_id uuid,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hoopcheck_story_inspection.exact_storage_cleanup_reservation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.exact_storage_cleanup_reservation FROM PUBLIC,anon,authenticated,service_role;
-- The CLAIM (representation of the installed function; the live body
-- governs). The one-use burn: armed -> claimed exactly once, boolean
-- only; it authorizes nothing by itself.
CREATE OR REPLACE FUNCTION hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(p_run text,p_revision text,p_manifest text,p_claim uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;moment timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN false;END IF;
 IF p_claim IS NULL OR p_run IS NULL OR length(p_run) NOT BETWEEN 1 AND 128
 OR p_revision IS NULL OR p_revision !~ '^[0-9a-f]{40}$' THEN RETURN false;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE manifest_sha256=p_manifest FOR UPDATE;
 moment:=clock_timestamp();
 IF NOT FOUND OR r.state<>'armed' THEN RETURN false;END IF;
 IF r.approved_run IS DISTINCT FROM p_run OR r.approved_revision IS DISTINCT FROM p_revision THEN RETURN false;END IF;
 IF r.expires_at<=moment OR (r.manifest->>'eligible_no_earlier_than')::timestamptz>moment THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
  SET state='claimed',claim_id=p_claim,claimed_at=moment
  WHERE manifest_sha256=p_manifest;
 RETURN true;
END $f$;

-- ARM: prepared -> armed, binding run + revision + manifest + expiry.
CREATE OR REPLACE FUNCTION hoopcheck_story_inspection.arm_exact_storage_cleanup_reservation(p_run text,p_revision text,p_manifest text,p_expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;moment timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN false;END IF;
 IF p_run IS NULL OR length(p_run) NOT BETWEEN 1 AND 128
 OR p_revision IS NULL OR p_revision !~ '^[0-9a-f]{40}$'
 OR p_manifest IS NULL OR p_manifest !~ '^[a-f0-9]{64}$'
 OR p_expires_at IS NULL THEN RETURN false;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE manifest_sha256=p_manifest FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 moment:=clock_timestamp();
 IF p_expires_at<=moment OR p_expires_at>moment+interval '24 hours' THEN RETURN false;END IF;
 IF r.state='prepared' THEN
  UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
   SET state='armed',approved_run=p_run,approved_revision=p_revision,armed_at=moment,
       expires_at=p_expires_at
   WHERE manifest_sha256=p_manifest;
  RETURN true;
 END IF;
 IF r.state='armed' AND r.approved_run IS NOT DISTINCT FROM p_run
 AND r.approved_revision IS NOT DISTINCT FROM p_revision THEN
  UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
   SET armed_at=moment,expires_at=p_expires_at
   WHERE manifest_sha256=p_manifest;
  RETURN true;
 END IF;
 RETURN false;
END $f$;

-- READBACK: the authenticated read of the claimed reservation. Returns
-- every binding-validated field that is sourceable from the live row +
-- its manifest jsonb. It deliberately does NOT fabricate the prerequisite
-- evidence fields that have no source in the live table shape
-- (disposition, published, upload_expires_at, latest_upload_issued_at,
-- writers_fenced, provenance, burned_at): those keys are absent, and the
-- worker binding fails closed on their absence.
CREATE OR REPLACE FUNCTION hoopcheck_story_inspection.read_exact_storage_cleanup_reservation(p_manifest text,p_claim uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN NULL;END IF;
 IF p_claim IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE manifest_sha256=p_manifest AND claim_id=p_claim FOR SHARE;
 IF NOT FOUND OR r.state<>'claimed' THEN RETURN NULL;END IF;
 RETURN jsonb_build_object(
  'job_id',r.manifest->>'job',
  'owner_id',r.manifest->>'owner',
  'fence',r.manifest->>'fence',
  'bucket',r.manifest->>'bucket',
  'manifest_sha256',r.manifest_sha256,
  'state',r.state,
  'ownerless_job_provenance_required',r.manifest->'ownerless_job_provenance_required',
  'eligible_no_earlier_than',r.manifest->>'eligible_no_earlier_than',
  'objects',r.manifest->'objects',
  'armed_run',r.approved_run,
  'armed_revision',r.approved_revision,
  'armed_at',r.armed_at,
  'armed_expires_at',r.expires_at,
  'claim_id',r.claim_id,
  'claimed_at',r.claimed_at);
END $f$;

-- COMPLETE: claimed -> completed, one-use (the state predicate makes a
-- second completion update no row). The receipt's identity fields are
-- validated against the manifest + claim before recording. NOTE: the
-- live table has no receipt column, so the receipt itself cannot be
-- persisted server-side; only the state transition is recorded (gap
-- reported with this deliverable).
CREATE OR REPLACE FUNCTION hoopcheck_story_inspection.complete_exact_storage_cleanup_reservation(p_manifest text,p_claim uuid,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE n int;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN false;END IF;
 IF p_claim IS NULL OR p_receipt IS NULL OR jsonb_typeof(p_receipt)<>'object'
 OR p_receipt->>'receipt' IS DISTINCT FROM 'media_verified'
 OR p_receipt->>'manifest_sha256' IS DISTINCT FROM p_manifest
 OR p_receipt->>'claim_id' IS DISTINCT FROM p_claim::text THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
  SET state='completed'
  WHERE manifest_sha256=p_manifest AND claim_id=p_claim AND state='claimed';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n=1;
END $f$;

REVOKE ALL ON FUNCTION hoopcheck_story_inspection.arm_exact_storage_cleanup_reservation(text,text,text,timestamptz),
 hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(text,text,text,uuid),
 hoopcheck_story_inspection.read_exact_storage_cleanup_reservation(text,uuid),
 hoopcheck_story_inspection.complete_exact_storage_cleanup_reservation(text,uuid,jsonb)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.arm_exact_storage_cleanup_reservation(text,text,text,timestamptz),
 hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(text,text,text,uuid),
 hoopcheck_story_inspection.read_exact_storage_cleanup_reservation(text,uuid),
 hoopcheck_story_inspection.complete_exact_storage_cleanup_reservation(text,uuid,jsonb)
 TO service_role;

-- =====================================================================
-- PART B — REVIEW ONLY / NOT INSTALLED / NOT CALLED. The functions below
-- are from an earlier draft (public schema, record-shaped reads). They
-- are NOT part of the live contract and the worker binding does NOT call
-- them; the contract surface is Part A above (schema-scoped arm / boolean
-- claim / authenticated readback / completion). Kept only so the earlier
-- draft remains reviewable. Do not install Part B.
-- =====================================================================
-- Bound state read for lease and closed-for-writes assertions. Only a
-- claimed reservation is readable, and only by the exact job/fence/
-- manifest identity that claimed it.
CREATE FUNCTION public.read_exact_story_storage_cleanup(p_job uuid,p_fence uuid,p_manifest_sha256 text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE job_id=p_job AND fence=p_fence AND manifest_sha256=p_manifest_sha256 FOR SHARE;
 IF NOT FOUND OR r.state<>'claimed' THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('job_id',r.job_id,'owner_id',r.owner_id,'fence',r.fence,'bucket',r.bucket,
  'manifest_sha256',r.manifest_sha256,'state',r.state,'disposition',r.disposition,'published',r.published,
  'upload_expires_at',r.upload_expires_at,'writers_fenced',r.writers_fenced,
  'ownerless_job_provenance_required',r.ownerless_job_provenance_required,'provenance',r.provenance,
  'eligible_no_earlier_than',r.eligible_no_earlier_than,'objects',r.objects,
  'claim_id',r.claim_id,
  'claimed_at',r.claimed_at,'burned_at',r.burned_at);
END $f$;
-- Exact catalog read for one reserved object. The path must belong to the
-- reservation's own object set; arbitrary paths are never readable through
-- this function. Ownerless synthetic objects carry no catalog owner, so
-- the reservation's owner_id is returned as the accountable owner (the
-- recorded job provenance is the ownership proof) alongside the raw
-- catalog owner.
CREATE FUNCTION public.read_exact_story_storage_cleanup_object(p_job uuid,p_fence uuid,p_bucket text,p_path text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;o storage.objects%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE job_id=p_job AND fence=p_fence FOR SHARE;
 IF NOT FOUND OR r.state<>'claimed' OR r.bucket IS DISTINCT FROM p_bucket
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.objects) e WHERE e->>'path'=p_path) THEN RETURN NULL;END IF;
 SELECT * INTO o FROM storage.objects WHERE bucket_id=p_bucket AND name=p_path;
 IF NOT FOUND THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('id',o.id,'bucket',p_bucket,'path',p_path,'ownerId',r.owner_id,
  'catalogOwner',o.owner,'version',o.version);
END $f$;
-- Independent absence proof: re-reads the catalog for exactly the
-- reserved object set and reports per-object absence. absent is true only
-- when every reserved object is gone.
CREATE FUNCTION public.verify_exact_story_storage_cleanup_absence(p_job uuid,p_fence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;evidence jsonb;all_absent boolean;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE job_id=p_job AND fence=p_fence FOR SHARE;
 IF NOT FOUND OR r.state<>'claimed' THEN RETURN NULL;END IF;
 SELECT jsonb_agg(jsonb_build_object('id',e->>'id','path',e->>'path','version',e->>'version',
   'absent',NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id=r.bucket AND name=e->>'path')) ORDER BY e->>'path'),
  bool_and(NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id=r.bucket AND name=e->>'path'))
 INTO evidence,all_absent FROM jsonb_array_elements(r.objects) e;
 RETURN jsonb_build_object('job_id',r.job_id,'fence',r.fence,'absent',COALESCE(all_absent,false),'objects',evidence);
END $f$;
-- Records the verified-absence receipt and completes the reservation. The
-- state predicate makes completion one-use: a second finish updates no
-- row.
CREATE FUNCTION public.finish_exact_story_storage_cleanup(p_job uuid,p_fence uuid,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE n int;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN false;END IF;
 IF p_receipt IS NULL OR jsonb_typeof(p_receipt)<>'object' OR p_receipt->>'receipt' IS DISTINCT FROM 'media_verified' THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
  SET state='completed',receipt=p_receipt,updated_at=clock_timestamp()
  WHERE job_id=p_job AND fence=p_fence AND state='claimed';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n=1;
END $f$;
REVOKE ALL ON FUNCTION public.read_exact_story_storage_cleanup(uuid,uuid,text),
 public.read_exact_story_storage_cleanup_object(uuid,uuid,text,text),
 public.verify_exact_story_storage_cleanup_absence(uuid,uuid),
 public.finish_exact_story_storage_cleanup(uuid,uuid,jsonb)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_exact_story_storage_cleanup(uuid,uuid,text),
 public.read_exact_story_storage_cleanup_object(uuid,uuid,text,text),
 public.verify_exact_story_storage_cleanup_absence(uuid,uuid),
 public.finish_exact_story_storage_cleanup(uuid,uuid,jsonb)
 TO service_role;
COMMIT;

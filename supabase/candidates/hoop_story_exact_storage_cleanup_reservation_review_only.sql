-- REVIEW ONLY / isolated Story synthetic cleanup. FINAL CORRECTION
-- Dec 22, 2026 to the owner-verified live contract.
--
-- PART A (below) is the source representation of the contract INSTALLED
-- in the isolated project (oibsppyngtbfaitlxlvl) by migrations
--   20261222055811 exact_synthetic_story_storage_cleanup_reservation_prepared_only
--   20261222055830 lock_story_storage_cleanup_reservation_until_worker_review
-- as corrected by the owner's live-database verification on Dec 22, 2026:
--
--   * The lifecycle is prepared -> armed -> claimed (-> completed).
--   * claim_exact_storage_cleanup_reservation(p_run text, p_revision text,
--     p_manifest text, p_claim uuid) RETURNS boolean. It does NOT return
--     the reservation record; an earlier representation of this candidate
--     (and an earlier worker binding) wrongly modeled a record return and
--     a direct prepared -> claimed transition. Both are superseded.
--   * ARMING is the protected binding step: a reservation leaves
--     'prepared' only when armed with the exact GitHub run ID, the
--     reviewed revision, the immutable manifest hash and an expiration.
--     The claim succeeds only against an armed reservation whose bound
--     run/revision match the dispatch exactly and whose authorization
--     has not expired.
--   * A true claim boolean is NEVER sufficient authorization to delete.
--     Deletion requires the authenticated READBACK of the claimed
--     reservation and its prerequisite evidence (latest signed-upload
--     issuance, upload settlement, writer fencing, nonpublication,
--     ownerless provenance, exact object IDs/paths/versions).
--   * Completion is recorded by persisting the independent absence
--     receipt (complete_*, claimed -> completed). Completion is never
--     inferred from the consumed reservation alone.
--
-- The arm / readback / complete functions in Part A are the companion
-- surface of that same contract, named after the installed claim function
-- in the same schema. If the live definitions differ from Part A in name
-- or shape, the live definitions govern and this file must be reconciled
-- at worker review before any dispatch; the worker binding fails closed
-- on any divergence (an arm/claim/readback error or unexpected shape
-- stops the worker before any deletion, and the claim boolean alone can
-- never authorize one). Part A must never be installed on production.
--
-- PART B (further below) defines auxiliary functions from an earlier
-- draft that are NOT INSTALLED and NOT part of the contract: the worker
-- binding does not call them. They are kept, explicitly marked, only so
-- the earlier draft remains reviewable. Do not install Part B.
--
-- The reservation covers exactly the synthetic objects named by the
-- reviewed manifest (SHA-256 pinned in the worker). Deletion itself is
-- Storage API only (lib/server/story-video-cleanup.ts via
-- removeApprovedAccountMedia); nothing in this file deletes from
-- storage.objects.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE SCHEMA IF NOT EXISTS hoopcheck_story_inspection;
CREATE TABLE hoopcheck_story_inspection.exact_storage_cleanup_reservation(
 reservation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 job_id uuid NOT NULL UNIQUE,
 owner_id uuid NOT NULL,
 fence uuid NOT NULL,
 bucket text NOT NULL CHECK(bucket='hoopfeed-private-videos'),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256~'^[a-f0-9]{64}$'),
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN ('prepared','armed','claimed','completed','held')),
 disposition text NOT NULL CHECK(disposition IN ('rejected','abandoned')),
 published boolean NOT NULL DEFAULT false CHECK(NOT published),
 upload_expires_at timestamptz NOT NULL,
 latest_upload_issued_at timestamptz NOT NULL,
 writers_fenced boolean NOT NULL DEFAULT false,
 ownerless_job_provenance_required boolean NOT NULL DEFAULT true CHECK(ownerless_job_provenance_required),
 provenance jsonb NOT NULL CHECK(jsonb_typeof(provenance)='object'),
 eligible_no_earlier_than timestamptz NOT NULL,
 objects jsonb NOT NULL CHECK(jsonb_typeof(objects)='array' AND jsonb_array_length(objects) BETWEEN 1 AND 128),
 armed_run text,
 armed_revision text,
 armed_at timestamptz,
 armed_expires_at timestamptz,
 claim_id uuid,
 claimed_at timestamptz,
 burned_at timestamptz,
 receipt jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((state='prepared' AND armed_run IS NULL AND armed_revision IS NULL AND armed_at IS NULL AND armed_expires_at IS NULL AND claim_id IS NULL AND claimed_at IS NULL AND burned_at IS NULL AND receipt IS NULL)
    OR (state='armed' AND armed_run IS NOT NULL AND armed_revision IS NOT NULL AND armed_at IS NOT NULL AND armed_expires_at IS NOT NULL AND claim_id IS NULL AND claimed_at IS NULL AND burned_at IS NULL AND receipt IS NULL)
    OR (state='claimed' AND armed_run IS NOT NULL AND armed_revision IS NOT NULL AND armed_expires_at IS NOT NULL AND claim_id IS NOT NULL AND claimed_at IS NOT NULL AND burned_at IS NOT NULL AND receipt IS NULL)
    OR (state='completed' AND armed_run IS NOT NULL AND claim_id IS NOT NULL AND claimed_at IS NOT NULL AND burned_at IS NOT NULL AND receipt IS NOT NULL)
    OR (state='held' AND burned_at IS NOT NULL))
);
ALTER TABLE hoopcheck_story_inspection.exact_storage_cleanup_reservation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.exact_storage_cleanup_reservation FROM PUBLIC,anon,authenticated,service_role;
-- The reservation stays in 'prepared' (locked, with no armed run, no
-- armed revision and no claim) until the single authorized dispatch arms
-- it. ARMING binds the dispatch identity — the exact GitHub run ID, the
-- reviewed revision, the manifest hash (the lookup key) and an
-- expiration — and is the only transition out of 'prepared'. Re-arming is
-- possible only for the SAME binding (an idempotent retry of the same
-- dispatch, or a refresh after that binding's own window lapsed); a
-- different run or revision can never take over an armed reservation.
CREATE FUNCTION hoopcheck_story_inspection.arm_exact_storage_cleanup_reservation(p_run text,p_revision text,p_manifest text,p_expires_at timestamptz)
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
   SET state='armed',armed_run=p_run,armed_revision=p_revision,armed_at=moment,
       armed_expires_at=p_expires_at,updated_at=moment
   WHERE reservation_id=r.reservation_id;
  RETURN true;
 END IF;
 IF r.state='armed' AND r.armed_run IS NOT DISTINCT FROM p_run
 AND r.armed_revision IS NOT DISTINCT FROM p_revision THEN
  UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
   SET armed_at=moment,armed_expires_at=p_expires_at,updated_at=moment
   WHERE reservation_id=r.reservation_id;
  RETURN true;
 END IF;
 RETURN false;
END $f$;
-- The CLAIM is the one-use burn: presented with the armed run, the armed
-- revision, the pinned manifest hash and a fresh claim UUID, it
-- transitions armed -> claimed exactly once and returns a BOOLEAN. It
-- returns no record and authorizes nothing by itself; the readback below
-- is the deletion authorization.
CREATE FUNCTION hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(p_run text,p_revision text,p_manifest text,p_claim uuid)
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
 IF r.armed_run IS DISTINCT FROM p_run OR r.armed_revision IS DISTINCT FROM p_revision THEN RETURN false;END IF;
 IF r.armed_expires_at<=moment OR r.eligible_no_earlier_than>moment THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
  SET state='claimed',claim_id=p_claim,claimed_at=moment,burned_at=moment,updated_at=moment
  WHERE reservation_id=r.reservation_id;
 RETURN true;
END $f$;
-- The authenticated READBACK: the only channel through which the claimed
-- reservation and its prerequisite evidence can be read, bound to the
-- exact manifest + claim identity. Only a claimed reservation is
-- readable. The worker validates every field against the manifest and
-- the dispatch binding before any deletion; this record — never the
-- claim boolean — is the deletion authorization.
CREATE FUNCTION hoopcheck_story_inspection.read_exact_storage_cleanup_reservation(p_manifest text,p_claim uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN NULL;END IF;
 IF p_claim IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE manifest_sha256=p_manifest AND claim_id=p_claim FOR SHARE;
 IF NOT FOUND OR r.state<>'claimed' THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('job_id',r.job_id,'owner_id',r.owner_id,'fence',r.fence,'bucket',r.bucket,
  'manifest_sha256',r.manifest_sha256,'state',r.state,'disposition',r.disposition,'published',r.published,
  'upload_expires_at',r.upload_expires_at,'latest_upload_issued_at',r.latest_upload_issued_at,
  'writers_fenced',r.writers_fenced,
  'ownerless_job_provenance_required',r.ownerless_job_provenance_required,'provenance',r.provenance,
  'eligible_no_earlier_than',r.eligible_no_earlier_than,'objects',r.objects,
  'armed_run',r.armed_run,'armed_revision',r.armed_revision,'armed_at',r.armed_at,
  'armed_expires_at',r.armed_expires_at,'claim_id',r.claim_id,
  'claimed_at',r.claimed_at,'burned_at',r.burned_at);
END $f$;
-- COMPLETION: persists the durable, independent absence receipt (built
-- from post-deletion Storage API re-reads, never inferred from the
-- consumed reservation) and completes the reservation. The receipt must
-- name this exact manifest and claim. The state predicate makes
-- completion one-use: a second completion updates no row.
CREATE FUNCTION hoopcheck_story_inspection.complete_exact_storage_cleanup_reservation(p_manifest text,p_claim uuid,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE n int;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN false;END IF;
 IF p_claim IS NULL OR p_receipt IS NULL OR jsonb_typeof(p_receipt)<>'object'
 OR p_receipt->>'receipt' IS DISTINCT FROM 'media_verified'
 OR p_receipt->>'manifest_sha256' IS DISTINCT FROM p_manifest
 OR p_receipt->>'claim_id' IS DISTINCT FROM p_claim::text THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
  SET state='completed',receipt=p_receipt,updated_at=clock_timestamp()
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

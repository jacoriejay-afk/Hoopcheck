-- REVIEW ONLY / isolated Story synthetic cleanup. CORRECTED Dec 22, 2026 to
-- the owner-verified live surface.
--
-- PART A (below) is the source representation of what is INSTALLED in the
-- isolated project (oibsppyngtbfaitlxlvl) by migrations
--   20261222055811 exact_synthetic_story_storage_cleanup_reservation_prepared_only
--   20261222055830 lock_story_storage_cleanup_reservation_until_worker_review
-- The live install has exactly ONE function:
--   hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(
--     p_run text, p_revision text, p_manifest text, p_claim uuid)
-- An earlier draft of this candidate defined five public.* functions
-- (claim/read/read-object/verify-absence/finish under different names and
-- signatures); those are NOT installed and the worker binding no longer
-- references them. If the live definitions differ from Part A, the live
-- definitions govern and this file must be reconciled at worker review
-- before any dispatch. Part A must never be installed on production.
--
-- PART B (further below) defines auxiliary read/finish functions that are
-- NOT INSTALLED in the isolated project. They are review-only candidates,
-- kept for worker review in case live re-reads are ever required; the
-- worker binding does not call them. It rides on the claim's returned
-- record, Storage API list reads, and the claim's own persistence instead.
-- Do not install Part B without a separate reviewed migration.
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
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN ('prepared','claimed','completed','held')),
 disposition text NOT NULL CHECK(disposition IN ('rejected','abandoned')),
 published boolean NOT NULL DEFAULT false CHECK(NOT published),
 upload_expires_at timestamptz NOT NULL,
 writers_fenced boolean NOT NULL DEFAULT false,
 ownerless_job_provenance_required boolean NOT NULL DEFAULT true CHECK(ownerless_job_provenance_required),
 provenance jsonb NOT NULL CHECK(jsonb_typeof(provenance)='object'),
 eligible_no_earlier_than timestamptz NOT NULL,
 objects jsonb NOT NULL CHECK(jsonb_typeof(objects)='array' AND jsonb_array_length(objects) BETWEEN 1 AND 128),
 approved_run text,
 approved_revision text,
 claim_id uuid,
 claimed_at timestamptz,
 burned_at timestamptz,
 receipt jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((state='prepared' AND approved_run IS NULL AND approved_revision IS NULL AND claim_id IS NULL AND claimed_at IS NULL AND burned_at IS NULL AND receipt IS NULL)
    OR (state='claimed' AND claim_id IS NOT NULL AND claimed_at IS NOT NULL AND burned_at IS NOT NULL AND receipt IS NULL)
    OR (state='completed' AND claim_id IS NOT NULL AND claimed_at IS NOT NULL AND burned_at IS NOT NULL AND receipt IS NOT NULL)
    OR (state='held' AND burned_at IS NOT NULL))
);
ALTER TABLE hoopcheck_story_inspection.exact_storage_cleanup_reservation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.exact_storage_cleanup_reservation FROM PUBLIC,anon,authenticated,service_role;
-- The reservation stays in 'prepared' (locked, with no approved run, no
-- approved revision and no claim) until the single authorized dispatch.
-- The claim below is the only transition out of 'prepared' and it burns
-- the reservation: claim_id/claimed_at/burned_at are set atomically with
-- the state change, so a second claim can never observe 'prepared' again.
-- Approval binding: if the reservation already records an approved run and
-- revision, the claim must present them exactly; if none are recorded yet,
-- the claim binds the presented run and revision (the dispatch itself is
-- the owner's approval act) — either way the binding is recorded on the
-- row and echoed in the returned record for the worker to validate.
CREATE FUNCTION hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(p_run text,p_revision text,p_manifest text,p_claim uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;moment timestamptz;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN NULL;END IF;
 IF p_claim IS NULL OR p_run IS NULL OR length(p_run) NOT BETWEEN 1 AND 128
 OR p_revision IS NULL OR p_revision !~ '^[0-9a-f]{40}$' THEN RETURN NULL;END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE manifest_sha256=p_manifest FOR UPDATE;
 moment:=clock_timestamp();
 IF NOT FOUND OR r.state<>'prepared' OR r.eligible_no_earlier_than>moment THEN RETURN NULL;END IF;
 IF r.approved_run IS NOT NULL AND (r.approved_run IS DISTINCT FROM p_run OR r.approved_revision IS DISTINCT FROM p_revision) THEN RETURN NULL;END IF;
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation
  SET state='claimed',approved_run=COALESCE(approved_run,p_run),approved_revision=COALESCE(approved_revision,p_revision),
      claim_id=p_claim,claimed_at=moment,burned_at=moment,updated_at=moment
  WHERE reservation_id=r.reservation_id;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation WHERE reservation_id=r.reservation_id;
 RETURN jsonb_build_object('job_id',r.job_id,'owner_id',r.owner_id,'fence',r.fence,'bucket',r.bucket,
  'manifest_sha256',r.manifest_sha256,'state',r.state,'disposition',r.disposition,'published',r.published,
  'upload_expires_at',r.upload_expires_at,'writers_fenced',r.writers_fenced,
  'ownerless_job_provenance_required',r.ownerless_job_provenance_required,'provenance',r.provenance,
  'eligible_no_earlier_than',r.eligible_no_earlier_than,'objects',r.objects,
  'approved_run',r.approved_run,'approved_revision',r.approved_revision,'claim_id',r.claim_id,
  'claimed_at',r.claimed_at,'burned_at',r.burned_at);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(text,text,text,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(text,text,text,uuid)
 TO service_role;

-- =====================================================================
-- PART B — REVIEW ONLY / NOT INSTALLED. The functions below are NOT part
-- of the live isolated install and the worker binding does NOT call them.
-- They are candidates only, kept in case worker review ever requires live
-- re-reads (reservation state, per-object catalog version, absence,
-- server-side completion). Install only via a separate reviewed
-- migration; until then they do not exist and nothing may rely on them.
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
  'approved_run',r.approved_run,'approved_revision',r.approved_revision,'claim_id',r.claim_id,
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

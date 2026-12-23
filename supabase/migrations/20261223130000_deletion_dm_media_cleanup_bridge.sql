-- Account deletion: register the DM media cleanup provider inside step 7.
--
-- DECISION (registration shape): the deletion orchestrator dispatches twelve
-- numbered steps (hoopcheck_deletion_private.step_names(); worker_state
-- next_step 1..13; completion requires next_step=13 AND exactly 12 receipts).
-- The DM media provider shipped by 20261223120000_dm_media_transport.sql
-- (hoop_dm_private.deletion_media_cleanup(uuid), DECISION #8 of that file)
-- deliberately claimed no step number: the orchestrator has no registry a
-- migration can append to without rewriting applied deletion migrations, and
-- renumbering or adding a thirteenth step would invalidate every in-flight
-- worker_state row, the step-3 freeze proof's position checks and the
-- approved 12-checkpoint acceptance sequence. This migration therefore
-- follows the exact precedent of the Reel cleanup bridge
-- (supabase/candidates/appstore_deletion_reel_cleanup_bridge_review_only.sql,
-- installed in production per the Dec 14, 2026 schema export): a lease-bound
-- bridge in hoopcheck_deletion_private, gated on worker_state.next_step = 7
-- (step_names()[7] = 'remove_user_media'), which the worker's composed
-- step-7 effect consumes as one provider sub-effect among the Reel bridge,
-- the provider-catalog proof and the Storage plan. Step 7 cannot checkpoint
-- until this bridge confirms, so the unchanged completion gate (next_step=13
-- + 12 receipts) still refuses completion without the DM media receipt.
--
-- Exactly-once / idempotency: 'purge' calls the provider at most once per
-- request. The provider deletes the attachment rows and returns the exact
-- authored storage paths in the same transaction; the bridge verifies the
-- returned set equals the pre-purge attachment set and records it in the
-- durable ledger (dm_media_cleanup_paths) in that same transaction, so a
-- mismatch aborts everything, provider deletions included. A retried 'purge'
-- returns the ledger set without calling the provider again. 'confirm'
-- succeeds only when no attachment rows remain for the owner AND no ledger
-- path still exists as an object in the private 'hoop-dm-media' bucket; any
-- other outcome raises and the worker holds the run (no checkpoint, no
-- completion). An owner with no DM media confirms with an empty path set.
--
-- This migration enables nothing: it changes no worker_config row, no DM
-- config flag and no scheduler. The worker remains disabled by its existing
-- switches; isolated installation follows the deletion installation sequence.
BEGIN;
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_deletion_private.worker_state') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regclass('hoop_dm_private.message_attachments') IS NULL
 OR to_regprocedure('hoop_dm_private.deletion_media_cleanup(uuid)') IS NULL
 OR to_regprocedure('public.assert_account_deletion_worker(uuid,uuid,uuid)') IS NULL
 OR to_regclass('storage.objects') IS NULL
 THEN RAISE EXCEPTION 'DM media cleanup bridge prerequisites missing: deletion worker state, frozen accounts, the DM media transport (20261223120000) and storage.objects are required'; END IF;
END $guard$;

-- Durable per-request record of the exact paths the provider purged. The
-- worker deletes the storage objects from this set; 'confirm' proves them
-- gone. Without this ledger a crash between the provider's row deletion and
-- the worker's storage deletion would lose the exact path list.
CREATE TABLE hoopcheck_deletion_private.dm_media_cleanup_paths(
 request_id uuid NOT NULL REFERENCES hoopcheck_deletion_private.worker_state(request_id) ON DELETE RESTRICT,
 owner_id uuid NOT NULL,
 storage_path text NOT NULL CHECK(length(storage_path) BETWEEN 1 AND 1024),
 purged_at timestamptz NOT NULL DEFAULT now(),
 confirmed_at timestamptz,
 PRIMARY KEY(request_id,storage_path)
);
ALTER TABLE hoopcheck_deletion_private.dm_media_cleanup_paths ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.dm_media_cleanup_paths FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.dm_media_cleanup_bridge(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_action text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE version text; expected text[]; purged text[]; result jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 OR p_action IS NULL OR p_action NOT IN ('list','purge','confirm')
 THEN RAISE EXCEPTION 'Deletion DM media cleanup scope unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17002));
 SELECT w.policy_version INTO version FROM public.account_deletion_requests r
 JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=7 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RAISE EXCEPTION 'Deletion DM media cleanup scope unavailable' USING ERRCODE='42501'; END IF;

 IF p_action='list' THEN
  -- Read-only scope: the durable ledger (paths already purged for this
  -- request) unioned with the owner's currently authored attachment paths.
  SELECT coalesce(jsonb_agg(x.storage_path ORDER BY x.storage_path),'[]'::jsonb) INTO result
  FROM (
   SELECT l.storage_path FROM hoopcheck_deletion_private.dm_media_cleanup_paths l WHERE l.request_id=p_request
   UNION
   SELECT a.storage_path FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner
   UNION
   SELECT a.rendition_path FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner AND a.rendition_path IS NOT NULL
  ) x;
  RETURN result;
 END IF;

 IF p_action='purge' THEN
  IF EXISTS(SELECT FROM hoopcheck_deletion_private.dm_media_cleanup_paths l WHERE l.request_id=p_request) THEN
   -- Re-entry: the provider already ran for this request. Return the exact
   -- ledger set; never call the provider twice for one request.
   SELECT coalesce(jsonb_agg(x.storage_path ORDER BY x.storage_path),'[]'::jsonb) INTO result
   FROM (SELECT l.storage_path FROM hoopcheck_deletion_private.dm_media_cleanup_paths l WHERE l.request_id=p_request) x;
   RETURN result;
  END IF;
  SELECT coalesce(array_agg(x.storage_path ORDER BY x.storage_path),array[]::text[]) INTO expected
  FROM (
   SELECT a.storage_path FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner
   UNION
   SELECT a.rendition_path FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner AND a.rendition_path IS NOT NULL
  ) x;
  SELECT coalesce(array_agg(p.storage_path ORDER BY p.storage_path),array[]::text[]) INTO purged
  FROM hoop_dm_private.deletion_media_cleanup(p_owner) AS p(storage_path);
  IF purged IS DISTINCT FROM expected
  THEN RAISE EXCEPTION 'Deletion DM media cleanup receipt mismatch' USING ERRCODE='42501'; END IF;
  INSERT INTO hoopcheck_deletion_private.dm_media_cleanup_paths(request_id,owner_id,storage_path)
  SELECT p_request,p_owner,unnest(purged);
  IF EXISTS(SELECT FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner)
  THEN RAISE EXCEPTION 'Deletion DM media rows remain' USING ERRCODE='42501'; END IF;
  IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
  THEN RAISE EXCEPTION 'Deletion DM media cleanup scope expired' USING ERRCODE='42501'; END IF;
  RETURN to_jsonb(purged);
 END IF;

 -- confirm: rows gone (provider) AND objects gone (worker's storage pass).
 IF EXISTS(SELECT FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner)
 THEN RAISE EXCEPTION 'Deletion DM media rows remain' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id='hoop-dm-media'
   AND o.name IN (SELECT l.storage_path FROM hoopcheck_deletion_private.dm_media_cleanup_paths l WHERE l.request_id=p_request))
 THEN RAISE EXCEPTION 'Deletion DM media objects remain' USING ERRCODE='42501'; END IF;
 UPDATE hoopcheck_deletion_private.dm_media_cleanup_paths l
 SET confirmed_at=coalesce(l.confirmed_at,pg_catalog.clock_timestamp())
 WHERE l.request_id=p_request;
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Deletion DM media cleanup scope expired' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('confirmed',true,'paths',coalesce(jsonb_agg(x.storage_path ORDER BY x.storage_path),'[]'::jsonb))
 INTO result
 FROM (SELECT l.storage_path FROM hoopcheck_deletion_private.dm_media_cleanup_paths l WHERE l.request_id=p_request) x;
 RETURN result;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.dm_media_cleanup_bridge(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.dm_media_cleanup_bridge(uuid,uuid,uuid,text,text) TO service_role;
CREATE FUNCTION public.deletion_dm_media_cleanup_bridge(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_action text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.dm_media_cleanup_bridge(p_request,p_owner,p_fence,p_policy,p_action)
$f$;
REVOKE ALL ON FUNCTION public.deletion_dm_media_cleanup_bridge(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_dm_media_cleanup_bridge(uuid,uuid,uuid,text,text) TO service_role;
COMMIT;

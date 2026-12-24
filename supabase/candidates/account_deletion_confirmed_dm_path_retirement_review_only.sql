-- REVIEW ONLY. Never apply to live data. This candidate always ROLLBACKs.
-- Preserve the exact installed finalizer, existing D5 holds, receipt writer,
-- and all provider/retention boundaries. Retire ONLY the confirmed operational
-- DM path ledger at final completion. No storage/provider deletion here.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
   WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)')
     AND pg_catalog.md5(p.prosrc)='4725af30d08d827727eaa92aecaddd82'
     AND p.prosecdef AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
     AND p.proconfig=ARRAY['search_path=""']
     AND p.proacl=ARRAY['postgres=X/postgres'::aclitem,'service_role=X/postgres'::aclitem])
 OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
   WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_deletion_private.dm_media_cleanup_bridge(uuid,uuid,uuid,text,text)')
     AND pg_catalog.md5(p.prosrc)='f29658b3781fd40b56d1b1eebcc784c1'
     AND p.prosecdef AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
     AND p.proconfig=ARRAY['search_path=""']
     AND p.proacl=ARRAY['postgres=X/postgres'::aclitem,'service_role=X/postgres'::aclitem])
 OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint c
   WHERE c.conrelid=pg_catalog.to_regclass('hoopcheck_deletion_private.dm_media_cleanup_paths')
     AND c.confrelid=pg_catalog.to_regclass('hoopcheck_deletion_private.worker_state')
     AND c.conname='dm_media_cleanup_paths_request_id_fkey'
     AND pg_catalog.pg_get_constraintdef(c.oid)='FOREIGN KEY (request_id) REFERENCES hoopcheck_deletion_private.worker_state(request_id) ON DELETE RESTRICT'
     AND c.convalidated AND NOT c.condeferrable AND NOT c.condeferred)
 OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c
   WHERE c.oid=pg_catalog.to_regclass('hoopcheck_deletion_private.dm_media_cleanup_paths')
     AND pg_catalog.pg_get_userbyid(c.relowner)='postgres'
     AND c.relrowsecurity AND c.relacl=ARRAY['postgres=arwdDxtm/postgres'::aclitem])
 OR pg_catalog.to_regclass('hoop_dm_private.message_attachments') IS NULL
 OR pg_catalog.to_regclass('storage.objects') IS NULL
 THEN RAISE EXCEPTION 'Exact reviewed DM cleanup and deletion finalizer prerequisites unavailable' USING ERRCODE='55000'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $candidate$
DECLARE
  pos integer;
  v_policy text;        -- WRITER: policy version the deletion ran under
  v_completed_at timestamptz;  -- WRITER: one captured completion instant
BEGIN
  -- Match the owner → request/state → delivery lock order of the delivery RPC.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 17001));
  -- DM bridge takes 17002 before its request/state locks; acquire in the
  -- same order before touching those rows, not after them.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 17002));
  SELECT w.next_step, w.policy_version INTO pos, v_policy  -- WRITER: also read policy_version
  FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id = w.request_id
    WHERE w.request_id = p_request AND r.user_id = p_owner AND r.status = 'processing' AND w.fence = p_fence AND w.lease_until > pg_catalog.clock_timestamp()
    FOR UPDATE OF r, w;
  IF NOT FOUND OR pos <> 13 OR NOT public.assert_account_deletion_worker(p_request, p_owner, p_fence) THEN RETURN false; END IF;
  IF (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id = p_request) <> 12 THEN RETURN false; END IF;
  -- Checkpoint labels are not proof of these side effects. Deny completion
  -- if either the Auth catalogue or the independently written scrub record
  -- disagrees, even when all twelve service checkpoints exist.
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_owner)
    OR EXISTS (SELECT 1 FROM auth.sessions s WHERE s.user_id = p_owner)
    OR EXISTS (SELECT 1 FROM auth.refresh_tokens t WHERE t.user_id = p_owner::text)
  THEN RETURN false; END IF;
  PERFORM 1 FROM hoopcheck_deletion_private.completion_delivery d
    WHERE d.request_id = p_request AND d.envelope IS NULL AND d.provider_id IS NULL
      AND d.first_attempt_at IS NULL AND d.delivered_at IS NOT NULL AND d.scrubbed_at >= d.delivered_at
    FOR UPDATE;
  IF NOT FOUND OR NOT public.assert_account_deletion_worker(p_request, p_owner, p_fence) THEN RETURN false; END IF;
  -- Step 7 must carry the exact approved composed receipt. A ledger with
  -- no paths is valid only when the independent attachment/Storage checks
  -- below agree; the receipt alone cannot stand in for absence.
  IF NOT EXISTS (SELECT 1 FROM hoopcheck_deletion_private.worker_receipts v
    WHERE v.request_id = p_request AND v.step_number = 7
      AND v.receipt = 'approved_storage_and_provider_media_absent')
  THEN RETURN false; END IF;
  -- Freeze remains durable and the exact lease has been checked. The
  -- request/worker locks exclude any eligible concurrent bridge call.
  -- There is no immutable Storage insertion fence in the installed media
  -- version yet. Acquire short non-waiting read locks to keep independent
  -- attachment and object absence stable until this transaction ends.
  -- Busy Storage/attachment writers produce a retry, never success.
  LOCK TABLE hoop_dm_private.message_attachments, storage.objects IN SHARE MODE NOWAIT;
  PERFORM 1 FROM hoopcheck_deletion_private.dm_media_cleanup_paths l
    WHERE l.request_id = p_request FOR UPDATE;
  IF EXISTS (SELECT 1 FROM hoopcheck_deletion_private.dm_media_cleanup_paths l
    WHERE l.request_id = p_request AND
      (l.owner_id IS DISTINCT FROM p_owner OR l.confirmed_at IS NULL
       OR NOT pg_catalog.isfinite(l.confirmed_at) OR NOT pg_catalog.isfinite(l.purged_at)
       OR l.confirmed_at < l.purged_at))
    OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.dm_media_cleanup_paths l
      WHERE l.owner_id = p_owner AND l.request_id <> p_request)
    OR EXISTS (SELECT 1 FROM hoop_dm_private.message_attachments a WHERE a.sender_id = p_owner)
    OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.dm_media_cleanup_paths l
      JOIN hoop_dm_private.message_attachments a
        ON a.storage_path = l.storage_path OR a.rendition_path = l.storage_path
      WHERE l.request_id = p_request)
    OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.dm_media_cleanup_paths l
      JOIN storage.objects o ON o.bucket_id = 'hoop-dm-media' AND o.name = l.storage_path
      WHERE l.request_id = p_request)
    OR NOT EXISTS (SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f
      WHERE f.request_id = p_request AND f.owner_id = p_owner)
    OR NOT coalesce(public.assert_account_deletion_worker(p_request, p_owner, p_fence), false)
  THEN RETURN false; END IF;
  -- Only the exact confirmed operational path ledger for this completed
  -- owner is erased. No storage or attachment/provider rows are modified;
  -- this does not dispose of financial, moderation or retention records.
  DELETE FROM hoopcheck_deletion_private.dm_media_cleanup_paths l
    WHERE l.request_id = p_request AND l.owner_id = p_owner;
  -- Any failure after the first write MUST abort the transaction: the
  -- existing minimized receipt and completed state are atomic with scrub.
  IF EXISTS (SELECT 1 FROM hoopcheck_deletion_private.dm_media_cleanup_paths l
    WHERE l.request_id = p_request OR l.owner_id = p_owner)
    OR NOT coalesce(public.assert_account_deletion_worker(p_request, p_owner, p_fence), false)
  THEN RAISE EXCEPTION 'Deletion DM path retirement unavailable' USING ERRCODE='42501'; END IF;
  -- WRITER: every completion proof above has passed. Record the minimized
  -- completion receipt in this same transaction, then flip the request.
  v_completed_at := pg_catalog.clock_timestamp();
  PERFORM hoopcheck_deletion_private.write_minimized_completion_receipt(v_completed_at, v_policy);
  UPDATE public.account_deletion_requests r SET status = 'completed', completed_at = v_completed_at, updated_at = v_completed_at WHERE r.id = p_request;
  UPDATE hoopcheck_deletion_private.worker_state w SET fence = NULL, lease_until = NULL WHERE w.request_id = p_request;
  RETURN true;
END $candidate$;
-- No new grants; CREATE OR REPLACE retains the exact owner and ACL.
ROLLBACK;

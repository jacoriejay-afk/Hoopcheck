-- REVIEW ONLY: apply after verification staging, finalization and jobs candidates
-- in a disposable actual-schema restore. No deletion or retry is authorized.
-- Service-only reconciliation of durable receipts after reservation expiry.
CREATE FUNCTION public.reconcile_native2_verification_processing(p_reservation uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_state text; v_receipt boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_reservation IS NULL THEN RETURN 'unavailable'; END IF;
 SELECT j.state INTO v_state FROM public.native2_verification_processing_jobs j
 JOIN public.native2_verification_staging_reservations s ON s.id=j.reservation_id
 WHERE j.reservation_id=p_reservation AND s.reserved_until<pg_catalog.clock_timestamp()-interval '15 minutes'
 AND j.claimed_at<pg_catalog.clock_timestamp()-interval '15 minutes'
 FOR UPDATE OF j;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 SELECT EXISTS(SELECT 1 FROM public.native2_verification_video_assets a
 JOIN public.native2_verification_processing_receipts q ON q.asset_id=a.id
 JOIN public.native2_verification_staging_reservations s ON s.id=a.id AND s.owner_id=a.owner_id
 AND s.request_id=a.request_id AND s.object_path=a.private_storage_path
 WHERE s.id=p_reservation AND q.byte_size=s.declared_size) INTO v_receipt;
 IF NOT v_receipt THEN RETURN 'requires_manual_reconciliation'; END IF;
 IF v_state<>'pending_review' THEN
  UPDATE public.native2_verification_processing_jobs SET state='pending_review',finished_at=pg_catalog.clock_timestamp()
  WHERE reservation_id=p_reservation;
 END IF;
 RETURN 'receipt_reconciled';
END $f$;
REVOKE ALL ON FUNCTION public.reconcile_native2_verification_processing(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_native2_verification_processing(uuid) TO service_role;

-- Report-only inventory for cleanup review. Never delete storage metadata
-- directly. Expiry grace is provisional; legal/retention and provider token
-- expiry acceptance remain required. Active/ambiguous claims are excluded.
CREATE FUNCTION public.native2_verification_staging_cleanup_inventory(p_limit integer DEFAULT 50)
RETURNS TABLE(reservation_id uuid, object_path text, disposition text)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RETURN; END IF;
 RETURN QUERY
 SELECT s.id,s.object_path,CASE WHEN j.state='pending_review' THEN 'finalized_stage'::text ELSE 'unclaimed_stage'::text END
 FROM public.native2_verification_staging_reservations s
 LEFT JOIN public.native2_verification_processing_jobs j ON j.reservation_id=s.id
 WHERE s.reserved_until<pg_catalog.clock_timestamp()-interval '1 hour'
 AND (j.reservation_id IS NULL OR j.state='pending_review')
 AND EXISTS(SELECT 1 FROM storage.buckets b WHERE b.id='native2-verification-staging' AND b.public=false)
 AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='native2-verification-staging' AND o.name=s.object_path)
 ORDER BY s.reserved_until,s.id LIMIT p_limit;
END $f$;
REVOKE ALL ON FUNCTION public.native2_verification_staging_cleanup_inventory(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.native2_verification_staging_cleanup_inventory(integer) TO service_role;
-- No DELETE, no provider call, no failed job recycling. Reconcile missing
-- reservation rows/orphan paths separately before enabling real cleanup.

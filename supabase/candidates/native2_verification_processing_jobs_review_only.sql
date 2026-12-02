-- REVIEW ONLY. Apply after staging and finalization candidates in disposable restore.
-- No hosted changes, grants to clients, scheduler activation or auto-approval.
CREATE TABLE public.native2_verification_processing_jobs (
 reservation_id uuid PRIMARY KEY REFERENCES public.native2_verification_staging_reservations(id) ON DELETE CASCADE,
 claim_id uuid NOT NULL UNIQUE,
 state text NOT NULL CHECK(state IN ('processing','pending_review','failed')),
 claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 CHECK ((state='processing' AND finished_at IS NULL) OR (state<>'processing' AND finished_at IS NOT NULL))
);
ALTER TABLE public.native2_verification_processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_verification_processing_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.native2_verification_processing_jobs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.native2_verification_processing_jobs TO service_role;
-- Atomic claim. Only actual private staged objects with a live, consented
-- reservation are candidates. One claim per reservation, no blind retries.
CREATE FUNCTION public.claim_native2_verification_processing(p_claim uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_id uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_claim IS NULL THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='native2-verification-staging' AND public=false) THEN RETURN NULL; END IF;
 SELECT s.id INTO v_id FROM public.native2_verification_staging_reservations s
 WHERE s.reserved_until>pg_catalog.clock_timestamp()+interval '5 minutes'
 AND NOT EXISTS(SELECT 1 FROM public.native2_verification_processing_jobs j WHERE j.reservation_id=s.id)
 AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='native2-verification-staging' AND o.name=s.object_path
   AND o.metadata->>'size'=s.declared_size::text AND o.metadata->>'mimetype'=s.content_type)
 AND public.native2_verification_processing_allowed(s.id)
 ORDER BY s.created_at,s.id LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 -- The reservation is intentionally read-only to this worker. Unique job
 -- insertion is the atomic claim; a racing worker loses and returns idle.
 INSERT INTO public.native2_verification_processing_jobs(reservation_id,claim_id,state) VALUES(v_id,p_claim,'processing')
 ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN v_id;
END $f$;
REVOKE ALL ON FUNCTION public.claim_native2_verification_processing(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_native2_verification_processing(uuid) TO service_role;

CREATE FUNCTION public.finish_native2_verification_processing(p_reservation uuid,p_claim uuid,p_success boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_completed boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_success IS NULL OR p_claim IS NULL OR p_reservation IS NULL THEN RETURN false; END IF;
 -- Never record success on the worker's assertion alone. The durable receipt
 -- is authoritative, including after an ambiguous finalization response.
 SELECT EXISTS(SELECT 1 FROM public.native2_verification_video_assets a
 JOIN public.native2_verification_processing_receipts q ON q.asset_id=a.id
 JOIN public.native2_verification_staging_reservations s ON s.id=a.id AND s.owner_id=a.owner_id
 AND s.request_id=a.request_id AND s.object_path=a.private_storage_path WHERE s.id=p_reservation)
 INTO v_completed;
 IF p_success AND NOT v_completed THEN RETURN false; END IF;
 UPDATE public.native2_verification_processing_jobs
 SET state=CASE WHEN v_completed THEN 'pending_review' ELSE 'failed' END,finished_at=pg_catalog.clock_timestamp()
 WHERE reservation_id=p_reservation AND claim_id=p_claim AND state='processing';
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION public.finish_native2_verification_processing(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finish_native2_verification_processing(uuid,uuid,boolean) TO service_role;
-- Stale claims are intentionally not auto-reassigned. A crash-recovery
-- operator must reconcile final assets/receipts and prove old worker stopped
-- before any retry. Cleanup must account for outstanding signed tokens.

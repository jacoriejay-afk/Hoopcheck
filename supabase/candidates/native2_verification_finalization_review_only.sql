-- REVIEW ONLY. Apply after staging candidate on disposable actual-schema restore.
-- No public grant, no user approval mutation, no hosted activation.
CREATE TABLE public.native2_verification_processing_receipts (
 asset_id uuid PRIMARY KEY REFERENCES public.native2_verification_video_assets(id) ON DELETE CASCADE,
 sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
 byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 52428800),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.native2_verification_processing_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_verification_processing_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.native2_verification_processing_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.native2_verification_processing_receipts TO service_role;

CREATE FUNCTION public.native2_verification_processing_allowed(p_reservation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 RETURN EXISTS(
 SELECT 1 FROM public.native2_verification_staging_reservations s
 JOIN public.profiles p ON p.id=s.owner_id
 JOIN public.player_verification_requests r ON r.id=s.request_id AND r.user_id=s.owner_id
 WHERE s.id=p_reservation AND s.reserved_until>pg_catalog.clock_timestamp()
 AND p.account_type='player' AND p.moderation_status='normal' AND r.status='pending'
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=s.owner_id AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT 1 FROM public.native2_verification_video_assets a WHERE a.request_id=s.request_id AND (a.id<>s.id OR a.owner_id<>s.owner_id OR a.private_storage_path<>s.object_path))
 );
END $f$;
REVOKE ALL ON FUNCTION public.native2_verification_processing_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.native2_verification_processing_allowed(uuid) TO service_role;

-- Trusted worker attests the actual byte hash and screening after a no-upsert
-- upload and read-back. SQL checks storage catalog and live request again.
CREATE FUNCTION public.finalize_native2_verification_staging(p_reservation uuid,p_sha256 text,p_size bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE s public.native2_verification_staging_reservations%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$' OR p_size IS NULL OR p_size NOT BETWEEN 1 AND 52428800 THEN RETURN NULL; END IF;
 SELECT * INTO s FROM public.native2_verification_staging_reservations WHERE id=p_reservation;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(s.owner_id::text,17001));
 -- Lock live identity and request, in the owner lock namespace.
 PERFORM 1 FROM public.profiles WHERE id=s.owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.player_verification_requests WHERE id=s.request_id AND user_id=s.owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF NOT public.native2_verification_processing_allowed(p_reservation) OR p_size<>s.declared_size THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='native2-verification-videos' AND public=false)
 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='native2-verification-videos' AND name=s.object_path AND metadata->>'size'=p_size::text AND metadata->>'mimetype'=s.content_type) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.native2_verification_video_assets WHERE request_id=s.request_id) THEN
  IF EXISTS(SELECT 1 FROM public.native2_verification_video_assets a JOIN public.native2_verification_processing_receipts q ON q.asset_id=a.id
  WHERE a.id=s.id AND a.request_id=s.request_id AND a.owner_id=s.owner_id AND a.private_storage_path=s.object_path AND q.sha256=p_sha256 AND q.byte_size=p_size) THEN RETURN s.id; END IF;
  RETURN NULL;
 END IF;
 INSERT INTO public.native2_verification_video_assets(id,owner_id,request_id,private_storage_path) VALUES(s.id,s.owner_id,s.request_id,s.object_path);
 INSERT INTO public.native2_verification_processing_receipts(asset_id,sha256,byte_size) VALUES(s.id,p_sha256,p_size);
 RETURN s.id;
END $f$;
REVOKE ALL ON FUNCTION public.finalize_native2_verification_staging(uuid,text,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finalize_native2_verification_staging(uuid,text,bigint) TO service_role;
-- Verify existing service ACLs and storage metadata shape, lock ordering,
-- deletion races, retention, and compensation of orphan objects before activation.

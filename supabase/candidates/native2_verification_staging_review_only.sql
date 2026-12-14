-- REVIEW ONLY: stage on an isolated verified restore; never apply to hosted DB.
-- Separate private upload staging; not the existing final verification bucket.
CREATE TABLE public.native2_verification_staging_reservations (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 request_id uuid NOT NULL REFERENCES public.player_verification_requests(id) ON DELETE CASCADE,
 object_path text NOT NULL UNIQUE,
 content_type text NOT NULL CHECK (content_type IN ('video/mp4','video/quicktime')),
 declared_size bigint NOT NULL CHECK(declared_size BETWEEN 1 AND 52428800),
 created_at timestamptz NOT NULL DEFAULT now(),
 reserved_until timestamptz NOT NULL DEFAULT (now()+interval '2 hours 10 minutes'),
 CHECK(object_path=owner_id::text||'/'||id::text||CASE content_type WHEN 'video/mp4' THEN '.mp4' ELSE '.mov' END)
);
CREATE INDEX native2_verification_staging_owner_time_idx ON public.native2_verification_staging_reservations(owner_id,created_at DESC);
ALTER TABLE public.native2_verification_staging_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_verification_staging_reservations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.native2_verification_staging_reservations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.native2_verification_staging_reservations TO service_role;
-- No client policies. Conflict is intentional on pre-existing bucket/catalog drift.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('native2-verification-staging','native2-verification-staging',false,52428800,ARRAY['video/mp4','video/quicktime']);

CREATE FUNCTION public.reserve_native2_verification_staging(p_owner uuid,p_request uuid,p_reservation uuid,p_type text,p_size bigint)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_path text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service required' USING ERRCODE='42501'; END IF;
 IF p_owner IS NULL OR p_request IS NULL OR p_reservation IS NULL OR p_type IS NULL OR p_type NOT IN ('video/mp4','video/quicktime') OR p_size IS NULL OR p_size NOT BETWEEN 1 AND 52428800 THEN RETURN NULL; END IF;
 -- Serialize per owner; reuse the deletion worker's owner lock namespace.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT FROM public.profiles WHERE id=p_owner AND account_type='player' AND moderation_status='normal')
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=p_owner AND status IN ('pending','processing','failed','completed'))
 OR NOT EXISTS(SELECT FROM public.player_verification_requests WHERE id=p_request AND user_id=p_owner AND status='pending')
 OR EXISTS(SELECT FROM public.native2_verification_video_assets WHERE request_id=p_request)
 OR EXISTS(SELECT FROM public.native2_verification_staging_reservations WHERE owner_id=p_owner AND reserved_until>now())
 OR (SELECT count(*) FROM public.native2_verification_staging_reservations WHERE owner_id=p_owner AND created_at>now()-interval '24 hours')>=3
 THEN RETURN NULL; END IF;
 v_path:=p_owner::text||'/'||p_reservation::text||CASE p_type WHEN 'video/mp4' THEN '.mp4' ELSE '.mov' END;
 INSERT INTO public.native2_verification_staging_reservations(id,owner_id,request_id,object_path,content_type,declared_size) VALUES(p_reservation,p_owner,p_request,v_path,p_type,p_size);
 RETURN v_path;
END $f$;
REVOKE ALL ON FUNCTION public.reserve_native2_verification_staging(uuid,uuid,uuid,text,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_native2_verification_staging(uuid,uuid,uuid,text,bigint) TO service_role;
-- Actual helper/ACL checks, concurrent deletion and status-change tests,
-- storage policy audit, orphan cleanup after token expiry, finalization,
-- export/erasure and retention review required. No release flag changes.

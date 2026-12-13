-- REVIEW ONLY. A Reel submission starts from the creator's own existing
-- approved, permanent private HoopFeed video. No public uploads, media
-- transfer to Mux, provider billing, or publication is performed here.
DO $guard$ BEGIN
 IF to_regnamespace('hoopcheck_reel_submission_private') IS NOT NULL
 OR to_regprocedure('public.can_use_unified_hoopfeed()') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR to_regclass('public.feed_posts') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopfeed-private-videos' AND public IS FALSE)
 THEN RAISE EXCEPTION 'Reel submission baseline drift';END IF;
END $guard$;
CREATE SCHEMA hoopcheck_reel_submission_private;
REVOKE ALL ON SCHEMA hoopcheck_reel_submission_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_reel_submission_private TO authenticated;
CREATE TABLE hoopcheck_reel_submission_private.config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_reel_submission_private.config DEFAULT VALUES;
CREATE TABLE hoopcheck_reel_submission_private.requests(
 post_id uuid PRIMARY KEY REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 source_id uuid NOT NULL,
 source_reference text NOT NULL,
 source_version text,
 source_updated_at timestamptz NOT NULL,
 source_bytes bigint NOT NULL CHECK(source_bytes BETWEEN 1 AND 52428800),
 consent_version text NOT NULL CHECK(consent_version='reel-processing-v1'),
 state text NOT NULL DEFAULT 'pending_review' CHECK(state IN ('pending_review','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 withdrawn_at timestamptz,
 CHECK((state='withdrawn')=(withdrawn_at IS NOT NULL))
);
ALTER TABLE hoopcheck_reel_submission_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.config FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_reel_submission_private FROM PUBLIC,anon,authenticated,service_role;
-- Inspect only an exact owner-bound private object. Storage metadata is a
-- preliminary size check, not an inspection receipt or cryptographic proof.
CREATE FUNCTION hoopcheck_reel_submission_private.source(p_owner uuid,p_post uuid)
RETURNS TABLE(source_id uuid,source_reference text,source_version text,source_updated_at timestamptz,source_bytes bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT o.id,p.video_url,o.version,o.updated_at,
 CASE WHEN o.metadata->>'size' ~ '^[0-9]{1,8}$' THEN (o.metadata->>'size')::bigint END
 FROM public.feed_posts p JOIN storage.objects o ON o.bucket_id='hoopfeed-private-videos'
 AND 'hoopfeed-private-videos/'||o.name=p.video_url
 JOIN storage.buckets b ON b.id=o.bucket_id AND b.public IS FALSE
 WHERE p.id=p_post AND p.author_id=p_owner AND p.status='approved' AND p.expires_at IS NULL
 AND p.shared_post_id IS NULL AND p.post_kind IS DISTINCT FROM 'story'
 AND p.video_url ~ ('^hoopfeed-private-videos/'||p_owner::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](mp4|mov|webm)$')
 AND o.updated_at IS NOT NULL AND o.archived_at IS NULL AND o.is_delete_marker IS NOT TRUE
 AND CASE WHEN o.metadata->>'size' ~ '^[0-9]{1,8}$' THEN (o.metadata->>'size')::bigint BETWEEN 1 AND 52428800 ELSE false END
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.source(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_reel_submission_private.execute(p_action text,p_post uuid,p_consent boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE caller uuid:=auth.uid(); src record; result jsonb; intake_enabled boolean;
BEGIN
 IF caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=caller AND account_type='player' AND is_adult IS TRUE AND moderation_status='normal')
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=caller AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=caller)
 THEN RAISE EXCEPTION 'Reel submission unavailable' USING ERRCODE='42501';END IF;
 IF p_action IS NULL OR p_action NOT IN ('list','get','submit','withdraw') OR ((p_action='list') IS DISTINCT FROM (p_post IS NULL))
 OR ((p_action='submit') IS DISTINCT FROM (p_consent IS TRUE))
 THEN RAISE EXCEPTION 'Invalid Reel request' USING ERRCODE='22023';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text,17001));
 -- Withdrawal never requires a paid subscription or an enabled intake flag.
 IF p_action='withdraw' THEN
  UPDATE hoopcheck_reel_submission_private.requests SET state='withdrawn',withdrawn_at=clock_timestamp()
  WHERE post_id=p_post AND owner_id=caller AND state='pending_review';
  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal unavailable' USING ERRCODE='42501';END IF;
  RETURN jsonb_build_object('post_id',p_post,'state','withdrawn');
 END IF;
 SELECT enabled INTO intake_enabled FROM hoopcheck_reel_submission_private.config WHERE singleton FOR SHARE;
 intake_enabled:=coalesce(intake_enabled,false) AND public.can_use_unified_hoopfeed() IS TRUE;
 IF p_action IN ('list','get') THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
   SELECT p.id AS post_id,left(coalesce(p.body,''),160) AS caption,p.created_at,
    coalesce(r.state,'eligible') AS state
   FROM public.feed_posts p LEFT JOIN hoopcheck_reel_submission_private.requests r ON r.post_id=p.id AND r.owner_id=caller
   WHERE p.author_id=caller AND (p_action='list' OR p.id=p_post) AND (r.post_id IS NOT NULL OR (intake_enabled AND EXISTS(SELECT FROM hoopcheck_reel_submission_private.source(caller,p.id))))
   ORDER BY p.created_at DESC,p.id LIMIT 51
  ) q;
  IF jsonb_array_length(result)>50 THEN RAISE EXCEPTION 'Reel list exceeds bound';END IF;
  RETURN result;
 END IF;
 IF NOT intake_enabled THEN RAISE EXCEPTION 'Reel intake held' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post)
 OR (SELECT count(*) FROM hoopcheck_reel_submission_private.requests WHERE owner_id=caller AND state='pending_review')>=3
 OR (SELECT count(*) FROM hoopcheck_reel_submission_private.requests WHERE owner_id=caller AND created_at>clock_timestamp()-interval '24 hours')>=3
 THEN RAISE EXCEPTION 'Reel submission unavailable' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.feed_posts WHERE id=p_post AND author_id=caller FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel submission unavailable' USING ERRCODE='42501';END IF;
 SELECT * INTO src FROM hoopcheck_reel_submission_private.source(caller,p_post);
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel source unavailable' USING ERRCODE='42501';END IF;
 INSERT INTO hoopcheck_reel_submission_private.requests(post_id,owner_id,source_id,source_reference,source_version,source_updated_at,source_bytes,consent_version)
 VALUES(p_post,caller,src.source_id,src.source_reference,src.source_version,src.source_updated_at,src.source_bytes,'reel-processing-v1');
 RETURN jsonb_build_object('post_id',p_post,'state','pending_review');
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.execute(text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.execute(text,uuid,boolean) TO authenticated;
CREATE FUNCTION public.reel_submission_execute(p_action text,p_post uuid DEFAULT NULL,p_consent boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.execute(p_action,p_post,p_consent)
$f$;
REVOKE ALL ON FUNCTION public.reel_submission_execute(text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reel_submission_execute(text,uuid,boolean) TO authenticated;
-- No processing role or provider transfer yet. Future worker must revalidate
-- current consent, source object version, digest, eligibility and independent
-- audio/visual moderation before any provider write. A withdrawn request may
-- not be replayed. Review actual-schema locks, erasure and export before apply.

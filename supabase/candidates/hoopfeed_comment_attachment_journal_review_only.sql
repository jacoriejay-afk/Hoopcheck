-- REVIEW ONLY. No bucket, object data, URL, comment, projection, or live endpoint.
-- This isolated journaling slice is deliberately OFF until media lifecycle
-- adapters, exact read, export and erasure have been independently accepted.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$ BEGIN
 IF to_regprocedure('public.hoopfeed_comment_attachment_target(uuid,uuid)') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regclass('auth.sessions') IS NULL OR to_regclass('auth.users') IS NULL
 THEN RAISE EXCEPTION 'Comment attachment access/erasure baseline missing'; END IF;
END $guard$;

CREATE SCHEMA hoopcheck_comment_attachment_private;
REVOKE ALL ON SCHEMA hoopcheck_comment_attachment_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_comment_attachment_private.policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_comment_attachment_private.policy DEFAULT VALUES;
ALTER TABLE hoopcheck_comment_attachment_private.policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_comment_attachment_private.policy FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE hoopcheck_comment_attachment_private.journal (
 owner uuid NOT NULL, session_id uuid NOT NULL,
 request_id uuid NOT NULL, post_id uuid NOT NULL, parent_id uuid,
 submitted_sha text NOT NULL CHECK(submitted_sha ~ '^[0-9a-f]{64}$'),
 admission_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 object_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 stage text NOT NULL DEFAULT 'admitted' CHECK(stage IN ('admitted','claimed','stored','sealed','abandoned','removed')),
 canonical_sha text CHECK(canonical_sha ~ '^[0-9a-f]{64}$'),
 media_type text CHECK(media_type IN ('image/jpeg','image/png','image/gif')),
 storage_version text CHECK(storage_version ~ '^[A-Za-z0-9._:-]{1,128}$'),
 review_proof uuid UNIQUE, storage_fence uuid UNIQUE, cleanup_lease uuid UNIQUE,
 cleanup_proof uuid UNIQUE,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT statement_timestamp()+interval '20 minutes',
 PRIMARY KEY(owner,request_id)
);
CREATE INDEX comment_attachment_work_idx ON hoopcheck_comment_attachment_private.journal(stage,expires_at);
ALTER TABLE hoopcheck_comment_attachment_private.journal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_comment_attachment_private.journal FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_comment_attachment_private.enabled()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce((SELECT p.enabled FROM hoopcheck_comment_attachment_private.policy p WHERE p.singleton FOR SHARE),false)
$f$;
CREATE FUNCTION hoopcheck_comment_attachment_private.live(p_owner uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p_owner IS NOT NULL AND p_session IS NOT NULL
  AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
  AND EXISTS(SELECT FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
    WHERE s.id=p_session AND s.user_id=p_owner AND (s.not_after IS NULL OR s.not_after>statement_timestamp())
    AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=statement_timestamp()))
  AND EXISTS(SELECT FROM public.profiles p WHERE p.id=p_owner AND p.is_adult AND p.moderation_status='normal')
$f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.enabled(),hoopcheck_comment_attachment_private.live(uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;

-- A caller can request admission only for an exact currently authorized post
-- and parent. Replay never renews expiry or consumes a second moderation slot.
CREATE FUNCTION public.hoopfeed_comment_attachment_admit(p_request uuid,p_post uuid,p_parent uuid,p_sha text)
RETURNS TABLE(outcome text, admission_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); raw_session text:=auth.jwt()->>'session_id'; sid uuid; j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF actor IS NULL OR raw_session IS NULL OR raw_session !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 OR p_request IS NULL OR p_post IS NULL OR p_sha IS NULL OR p_sha !~ '^[0-9a-f]{64}$' THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid; RETURN; END IF;
 sid:=raw_session::uuid;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 IF NOT hoopcheck_comment_attachment_private.enabled()
 OR NOT hoopcheck_comment_attachment_private.live(actor,sid)
 OR public.hoopfeed_comment_attachment_target(p_post,p_parent) IS DISTINCT FROM true THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid; RETURN; END IF;
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=actor AND w.request_id=p_request FOR UPDATE;
 IF FOUND THEN
  IF j.session_id<>sid OR j.post_id<>p_post OR j.parent_id IS DISTINCT FROM p_parent OR j.submitted_sha<>p_sha
  THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid;
  ELSE RETURN QUERY SELECT 'existing'::text,j.admission_id; END IF;
  RETURN;
 END IF;
 IF (SELECT count(*) FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=actor
    AND w.created_at>statement_timestamp()-interval '1 hour')>=8 THEN RETURN QUERY SELECT 'limited'::text,NULL::uuid; RETURN; END IF;
 INSERT INTO hoopcheck_comment_attachment_private.journal(owner,session_id,request_id,post_id,parent_id,submitted_sha)
 VALUES(actor,sid,p_request,p_post,p_parent,p_sha) RETURNING * INTO j;
 RETURN QUERY SELECT 'admitted'::text,j.admission_id;
END $f$;

-- The caller cannot attest to moderation or storage. Only a future verified
-- worker can supply a unique proof bound to this original and canonical hash.
-- This still does NOT grant byte upload rights or permit any public publish.
CREATE FUNCTION public.hoopfeed_comment_attachment_claim_review(p_owner uuid,p_admission uuid,p_submitted_sha text,p_canonical_sha text,p_media_type text,p_proof uuid)
RETURNS TABLE(outcome text, object_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF p_owner IS NULL OR p_admission IS NULL OR p_proof IS NULL OR p_submitted_sha IS NULL OR p_canonical_sha IS NULL
 OR p_media_type IS NULL OR p_canonical_sha !~ '^[0-9a-f]{64}$' OR p_media_type NOT IN ('image/jpeg','image/png','image/gif')
 THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid;RETURN;END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_comment_attachment_private.enabled() OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR j.expires_at<=statement_timestamp() OR j.stage NOT IN ('admitted','claimed') THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid;RETURN;END IF;
 IF j.submitted_sha<>p_submitted_sha OR (j.stage='claimed' AND (j.review_proof<>p_proof OR j.canonical_sha<>p_canonical_sha OR j.media_type<>p_media_type))
 THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid;RETURN;END IF;
 IF j.stage='claimed' THEN RETURN QUERY SELECT 'existing'::text,j.object_id;RETURN;END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='claimed', canonical_sha=p_canonical_sha,media_type=p_media_type,review_proof=p_proof
 WHERE w.admission_id=j.admission_id;
 RETURN QUERY SELECT 'claimed'::text,j.object_id;
EXCEPTION WHEN unique_violation THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid;
END $f$;

CREATE FUNCTION public.hoopfeed_comment_attachment_record_storage(p_owner uuid,p_admission uuid,p_object uuid,p_canonical_sha text,p_version text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF p_owner IS NULL OR p_object IS NULL OR p_canonical_sha IS NULL OR p_version IS NULL OR p_version !~ '^[A-Za-z0-9._:-]{1,128}$' THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_comment_attachment_private.enabled() OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR j.expires_at<=statement_timestamp() OR j.stage NOT IN ('claimed','stored') OR j.object_id<>p_object
 OR j.canonical_sha IS DISTINCT FROM p_canonical_sha OR j.review_proof IS NULL THEN RETURN false; END IF;
 IF j.stage='stored' THEN RETURN j.storage_version=p_version; END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='stored',storage_version=p_version WHERE w.admission_id=j.admission_id;
 RETURN true;
END $f$;

-- Close the private receipt only. The caller must be from the same live
-- session and still have exact post/parent access. A separately reviewed
-- atomic publication, read, and privacy lifecycle rollout is still required.
CREATE FUNCTION public.hoopfeed_comment_attachment_seal_receipt(p_admission uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF actor IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=actor AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_comment_attachment_private.enabled() OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR (auth.jwt()->>'session_id') IS DISTINCT FROM j.session_id::text
 OR j.expires_at<=statement_timestamp() OR j.stage NOT IN ('stored','sealed')
 OR public.hoopfeed_comment_attachment_target(j.post_id,j.parent_id) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF j.stage='stored' THEN UPDATE hoopcheck_comment_attachment_private.journal w SET stage='sealed' WHERE w.admission_id=j.admission_id; END IF;
 RETURN true;
END $f$;

-- Cleanup recovery stays possible even when admission is disabled or the
-- owner is frozen. Provide a verified provider-settlement proof; a timeout is
-- never a fence. Neither claiming nor settling removes a storage object.
CREATE FUNCTION public.hoopfeed_comment_attachment_abandon(p_owner uuid,p_admission uuid,p_object uuid,p_canonical_sha text,p_version text,p_fence uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal; lease uuid;
BEGIN
 IF p_owner IS NULL OR p_object IS NULL OR p_fence IS NULL OR p_version IS NULL
 OR p_canonical_sha IS NULL OR p_version !~ '^[A-Za-z0-9._:-]{1,128}$' THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR j.object_id<>p_object OR j.canonical_sha IS DISTINCT FROM p_canonical_sha OR j.review_proof IS NULL
 OR (j.storage_version IS NOT NULL AND j.storage_version<>p_version) THEN RETURN NULL; END IF;
 IF j.stage='abandoned' AND j.storage_fence=p_fence THEN RETURN j.cleanup_lease; END IF;
 -- A sealed receipt is never cleaned by a generic abandonment path; erasure
 -- must integrate a distinct authorized teardown before rollout.
 IF j.stage NOT IN ('claimed','stored') OR (j.expires_at>statement_timestamp()
  AND hoopcheck_comment_attachment_private.live(j.owner,j.session_id)) THEN RETURN NULL; END IF;
 lease:=gen_random_uuid();
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='abandoned',storage_version=p_version,storage_fence=p_fence,cleanup_lease=lease
 WHERE w.admission_id=j.admission_id;
 RETURN lease;
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END $f$;

CREATE FUNCTION public.hoopfeed_comment_attachment_settle_cleanup(p_owner uuid,p_admission uuid,p_lease uuid,p_version text,p_provider_proof uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF p_owner IS NULL OR p_lease IS NULL OR p_version IS NULL OR p_provider_proof IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR j.stage NOT IN ('abandoned','removed') OR j.cleanup_lease IS DISTINCT FROM p_lease
 OR j.storage_version IS DISTINCT FROM p_version OR j.storage_fence IS NULL THEN RETURN false; END IF;
 IF j.stage='removed' THEN RETURN j.cleanup_proof=p_provider_proof; END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='removed',cleanup_proof=p_provider_proof WHERE w.admission_id=j.admission_id;
 RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $f$;

REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_admit(uuid,uuid,uuid,text),public.hoopfeed_comment_attachment_seal_receipt(uuid),
 public.hoopfeed_comment_attachment_claim_review(uuid,uuid,text,text,text,uuid),public.hoopfeed_comment_attachment_record_storage(uuid,uuid,uuid,text,text),
 public.hoopfeed_comment_attachment_abandon(uuid,uuid,uuid,text,text,uuid),public.hoopfeed_comment_attachment_settle_cleanup(uuid,uuid,uuid,text,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_admit(uuid,uuid,uuid,text),public.hoopfeed_comment_attachment_seal_receipt(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_claim_review(uuid,uuid,text,text,text,uuid),public.hoopfeed_comment_attachment_record_storage(uuid,uuid,uuid,text,text),
 public.hoopfeed_comment_attachment_abandon(uuid,uuid,uuid,text,text,uuid),public.hoopfeed_comment_attachment_settle_cleanup(uuid,uuid,uuid,text,uuid) TO service_role;
COMMIT;

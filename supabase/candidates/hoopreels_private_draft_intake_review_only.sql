-- Review only. This stages owner-pilot media; it cannot enqueue, process,
-- moderate or publish a Reel. Do not install until erasure/cleanup is wired.
BEGIN;
ALTER TABLE hoopcheck_reel_submission_private.owner_pilot_intake
 ADD COLUMN direct_draft_enabled boolean NOT NULL DEFAULT false;

-- Do not upsert an existing bucket or trust its settings.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('hoopreels-private-drafts','hoopreels-private-drafts',false,52428800,ARRAY['video/mp4']);

CREATE TABLE hoopcheck_reel_submission_private.direct_drafts (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 draft_id uuid NOT NULL,
 object_name text GENERATED ALWAYS AS (owner_id::text||'/'||draft_id::text||'.mp4') STORED,
 raw_bytes integer NOT NULL CHECK(raw_bytes BETWEEN 1 AND 52428800),
 declared_ms integer NOT NULL CHECK(declared_ms BETWEEN 1 AND 60000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '15 minutes'),
 consent_version text NOT NULL DEFAULT 'reel-direct-v1' CHECK(consent_version='reel-direct-v1'),
 storage_id uuid,
 storage_version text,
 storage_updated_at timestamptz,
 staged_at timestamptz,
 PRIMARY KEY(owner_id,draft_id),
 UNIQUE(object_name),
 CHECK((staged_at IS NULL AND storage_id IS NULL AND storage_version IS NULL AND storage_updated_at IS NULL)
       OR (staged_at IS NOT NULL AND storage_id IS NOT NULL AND storage_version IS NOT NULL AND storage_updated_at IS NOT NULL))
);
ALTER TABLE hoopcheck_reel_submission_private.direct_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.direct_drafts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.direct_drafts FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE hoopcheck_reel_submission_private.direct_drafts
 ADD COLUMN withdrawn_at timestamptz, ADD COLUMN cleanup_fence uuid,
 ADD COLUMN cleanup_storage_id uuid, ADD COLUMN cleanup_storage_version text,
 ADD COLUMN cleanup_storage_updated_at timestamptz, ADD COLUMN cleaned_at timestamptz,
 ADD CHECK ((cleanup_storage_id IS NULL AND cleanup_storage_version IS NULL AND cleanup_storage_updated_at IS NULL)
         OR (cleanup_storage_id IS NOT NULL AND cleanup_storage_version IS NOT NULL AND cleanup_storage_updated_at IS NOT NULL));

CREATE FUNCTION hoopcheck_reel_submission_private.direct_caller()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE caller uuid:=auth.uid();
BEGIN
 IF caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR public.can_use_unified_hoopfeed() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=caller AND account_type='player' AND is_adult IS TRUE AND moderation_status='normal')
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=caller AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=caller)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton AND enabled AND direct_draft_enabled AND owner_id=caller)
 THEN RETURN NULL; END IF;
 RETURN caller;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_caller() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_reel_submission_private.direct_intake(p_action text,p_draft uuid,p_bytes integer,p_ms integer,p_rights boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE caller uuid:=hoopcheck_reel_submission_private.direct_caller();
 d hoopcheck_reel_submission_private.direct_drafts%ROWTYPE; o record;
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'Direct Reel intake unavailable' USING ERRCODE='42501'; END IF;
 IF p_draft IS NULL OR p_action IS NULL OR p_action NOT IN ('reserve','confirm')
 OR (p_action='reserve' AND (p_rights IS DISTINCT FROM true OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 52428800 OR p_ms IS NULL OR p_ms NOT BETWEEN 1 AND 60000))
 OR (p_action='confirm' AND (p_rights IS DISTINCT FROM false OR p_bytes IS NOT NULL OR p_ms IS NOT NULL))
 THEN RAISE EXCEPTION 'Invalid direct Reel request' USING ERRCODE='22023'; END IF;

 -- Same lock order as existing intake: config, then its global pilot counter.
 -- The old request trigger and this function serialize on the same row.
 PERFORM 1 FROM hoopcheck_reel_submission_private.config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Direct Reel intake unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_reel_submission_private.owner_pilot_intake
  WHERE singleton AND enabled AND direct_draft_enabled AND owner_id=caller FOR UPDATE;
 IF NOT FOUND OR hoopcheck_reel_submission_private.direct_caller() IS DISTINCT FROM caller
 THEN RAISE EXCEPTION 'Direct Reel intake unavailable' USING ERRCODE='42501'; END IF;

 SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_drafts
 WHERE owner_id=caller AND draft_id=p_draft FOR UPDATE;
 IF NOT FOUND AND p_action='reserve' THEN
  IF (SELECT count(*) FROM hoopcheck_reel_submission_private.direct_drafts WHERE owner_id=caller AND created_at>clock_timestamp()-interval '24 hours')
    +(SELECT count(*) FROM hoopcheck_reel_submission_private.requests WHERE owner_id=caller AND created_at>clock_timestamp()-interval '24 hours')>=3
  THEN RAISE EXCEPTION 'Direct Reel intake unavailable' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake
    WHERE singleton AND accepted_count<10) THEN RAISE EXCEPTION 'Direct Reel intake unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO hoopcheck_reel_submission_private.direct_drafts(owner_id,draft_id,raw_bytes,declared_ms)
   VALUES(caller,p_draft,p_bytes,p_ms) RETURNING * INTO d;
 END IF;
 IF d.owner_id IS NULL OR d.withdrawn_at IS NOT NULL OR d.cleanup_fence IS NOT NULL
 OR coalesce(d.staged_at+interval '24 hours',d.expires_at)<=clock_timestamp()
 OR (p_action='reserve' AND (d.raw_bytes IS DISTINCT FROM p_bytes OR d.declared_ms IS DISTINCT FROM p_ms))
 THEN RAISE EXCEPTION 'Direct Reel draft unavailable' USING ERRCODE='42501'; END IF;

 IF p_action='confirm' OR d.staged_at IS NOT NULL THEN
  SELECT ob.id,ob.version,ob.updated_at INTO o FROM storage.objects ob
  JOIN storage.buckets b ON b.id=ob.bucket_id AND b.public IS FALSE
  WHERE ob.bucket_id='hoopreels-private-drafts' AND ob.name=d.object_name
   AND ob.owner_id=caller::text AND ob.updated_at IS NOT NULL AND ob.version IS NOT NULL
   AND ob.metadata->>'size'=d.raw_bytes::text AND ob.metadata->>'mimetype'='video/mp4'
   AND ob.archived_at IS NULL AND ob.is_delete_marker IS NOT TRUE;
  IF NOT FOUND OR (d.staged_at IS NOT NULL AND
   (d.storage_id,d.storage_version,d.storage_updated_at) IS DISTINCT FROM (o.id,o.version,o.updated_at))
  THEN RAISE EXCEPTION 'Private Reel upload not confirmed' USING ERRCODE='42501'; END IF;
  IF d.staged_at IS NULL THEN
   UPDATE hoopcheck_reel_submission_private.owner_pilot_intake
    SET accepted_count=accepted_count+1 WHERE singleton AND enabled AND direct_draft_enabled AND owner_id=caller AND accepted_count<10;
   IF NOT FOUND THEN RAISE EXCEPTION 'Direct Reel intake unavailable' USING ERRCODE='42501'; END IF;
   UPDATE hoopcheck_reel_submission_private.direct_drafts SET storage_id=o.id,storage_version=o.version,
    storage_updated_at=o.updated_at,staged_at=clock_timestamp()
   WHERE owner_id=caller AND draft_id=p_draft;
  END IF;
  -- Metadata is not trusted for actual duration, file validity, or safety.
  RETURN jsonb_build_object('id',p_draft,'state','staged_private');
 END IF;
 RETURN jsonb_build_object('id',p_draft,'state','awaiting_upload');
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_intake(text,uuid,integer,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.direct_intake(text,uuid,integer,integer,boolean) TO authenticated;

CREATE FUNCTION public.my_direct_reel_draft(p_action text,p_draft uuid,p_bytes integer DEFAULT NULL,p_ms integer DEFAULT NULL,p_rights boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.direct_intake(p_action,p_draft,p_bytes,p_ms,p_rights)
$f$;
REVOKE ALL ON FUNCTION public.my_direct_reel_draft(text,uuid,integer,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_direct_reel_draft(text,uuid,integer,integer,boolean) TO authenticated;

CREATE FUNCTION hoopcheck_reel_submission_private.direct_draft_upload_allowed(p_name text)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 -- Block the marker transaction until the Storage metadata INSERT commits.
 SELECT EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_drafts
  WHERE owner_id=hoopcheck_reel_submission_private.direct_caller()
  AND object_name=p_name AND expires_at>clock_timestamp() AND staged_at IS NULL
  AND withdrawn_at IS NULL AND cleanup_fence IS NULL
  AND EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton AND accepted_count<10) FOR SHARE)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_draft_upload_allowed(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.direct_draft_upload_allowed(text) TO anon,authenticated;

-- Match exact owner/path at insert; never allow client read, overwrite, or
-- delete on this bucket even if a permissive legacy policy were to match.
CREATE POLICY direct_reel_draft_insert_allow ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='hoopreels-private-drafts'
  AND owner_id=auth.uid()::text AND hoopcheck_reel_submission_private.direct_draft_upload_allowed(name));
CREATE POLICY direct_reel_draft_insert_fence ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(bucket_id<>'hoopreels-private-drafts'
 OR (owner_id=auth.uid()::text AND hoopcheck_reel_submission_private.direct_draft_upload_allowed(name)));
CREATE POLICY direct_reel_draft_select_fence ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING(bucket_id<>'hoopreels-private-drafts');
CREATE POLICY direct_reel_draft_update_fence ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(bucket_id<>'hoopreels-private-drafts') WITH CHECK(bucket_id<>'hoopreels-private-drafts');
CREATE POLICY direct_reel_draft_delete_fence ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING(bucket_id<>'hoopreels-private-drafts');
CREATE FUNCTION hoopcheck_reel_submission_private.withdraw_direct_reel_draft(p_draft uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $w$
DECLARE caller uuid:=auth.uid();
BEGIN
 IF p_draft IS NULL OR caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 THEN RETURN false; END IF;
 -- Rights withdrawal remains available to the owner after intake is disabled.
 UPDATE hoopcheck_reel_submission_private.direct_drafts
 SET withdrawn_at=coalesce(withdrawn_at,clock_timestamp())
 WHERE owner_id=caller AND draft_id=p_draft;
 RETURN FOUND;
END $w$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.withdraw_direct_reel_draft(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.withdraw_direct_reel_draft(uuid) TO authenticated;

CREATE FUNCTION public.withdraw_my_direct_reel_draft(p_draft uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $w$
 SELECT hoopcheck_reel_submission_private.withdraw_direct_reel_draft(p_draft)
$w$;
REVOKE ALL ON FUNCTION public.withdraw_my_direct_reel_draft(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_my_direct_reel_draft(uuid) TO authenticated;

CREATE FUNCTION public.plan_direct_reel_raw_cleanup(p_owner uuid,p_draft uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $w$
DECLARE d hoopcheck_reel_submission_private.direct_drafts%ROWTYPE; o record;
BEGIN
 SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_drafts
 WHERE owner_id=p_owner AND draft_id=p_draft AND cleaned_at IS NULL
 AND least(coalesce(withdrawn_at,'infinity'),coalesce(staged_at+interval '24 hours',expires_at))
       <=clock_timestamp()-interval '15 minutes'
 FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopreels-private-drafts' AND public IS FALSE)
 THEN RETURN NULL; END IF;
 -- Never select a legacy Feed object or a Catalog/Mux asset, even on a corrupted row.
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='hoopreels-private-drafts' AND name=d.object_name)>1
 THEN RETURN NULL; END IF;
 SELECT id,version,updated_at,owner_id,archived_at,is_delete_marker INTO o
 FROM storage.objects WHERE bucket_id='hoopreels-private-drafts' AND name=d.object_name;
 IF FOUND AND (o.owner_id IS DISTINCT FROM d.owner_id::text OR o.version IS NULL OR o.updated_at IS NULL
   OR o.archived_at IS NOT NULL OR o.is_delete_marker IS TRUE
   OR (d.staged_at IS NOT NULL AND (d.storage_id,d.storage_version,d.storage_updated_at) IS DISTINCT FROM (o.id,o.version,o.updated_at))
   OR (d.cleanup_fence IS NOT NULL AND (d.cleanup_storage_id,d.cleanup_storage_version,d.cleanup_storage_updated_at) IS DISTINCT FROM (o.id,o.version,o.updated_at)))
 THEN RETURN NULL; END IF;
 IF d.cleanup_fence IS NULL THEN
  UPDATE hoopcheck_reel_submission_private.direct_drafts
  SET cleanup_fence=pg_catalog.gen_random_uuid(),
      cleanup_storage_id=coalesce(o.id,d.storage_id), cleanup_storage_version=coalesce(o.version,d.storage_version),
      cleanup_storage_updated_at=coalesce(o.updated_at,d.storage_updated_at)
  WHERE owner_id=p_owner AND draft_id=p_draft RETURNING * INTO d;
 END IF;
 RETURN jsonb_build_object('owner',d.owner_id,'draft',d.draft_id,'path',d.object_name,
      'fence',d.cleanup_fence,'storage_id',d.cleanup_storage_id,'version',d.cleanup_storage_version,'updated_at',d.cleanup_storage_updated_at);
END $w$;
REVOKE ALL ON FUNCTION public.plan_direct_reel_raw_cleanup(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plan_direct_reel_raw_cleanup(uuid,uuid) TO service_role;

CREATE FUNCTION public.confirm_direct_reel_raw_cleanup(p_owner uuid,p_draft uuid,p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $w$
DECLARE d hoopcheck_reel_submission_private.direct_drafts%ROWTYPE;
BEGIN
 SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_drafts
 WHERE owner_id=p_owner AND draft_id=p_draft AND cleanup_fence=p_fence FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopreels-private-drafts' AND public IS FALSE)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopreels-private-drafts' AND name=d.object_name)
 THEN RETURN false; END IF;
 UPDATE hoopcheck_reel_submission_private.direct_drafts SET cleaned_at=coalesce(cleaned_at,clock_timestamp())
 WHERE owner_id=p_owner AND draft_id=p_draft;
 RETURN FOUND;
END $w$;
REVOKE ALL ON FUNCTION public.confirm_direct_reel_raw_cleanup(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.confirm_direct_reel_raw_cleanup(uuid,uuid,uuid) TO service_role;

COMMIT;

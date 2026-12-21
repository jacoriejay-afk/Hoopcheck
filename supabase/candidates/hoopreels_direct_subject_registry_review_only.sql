-- REVIEW ONLY, after exact #1690. No provider work, publication, or Feed insert.
BEGIN;
CREATE TABLE hoopcheck_reel_submission_private.direct_subject_receipts (
 owner_id uuid NOT NULL,
 draft_id uuid NOT NULL,
 consent_version text NOT NULL CHECK(consent_version='reel-direct-processing-v1'),
 consent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reel_id uuid UNIQUE,
 storage_id uuid,
 storage_version text,
 storage_updated_at timestamptz,
 source_sha256 text CHECK(source_sha256 ~ '^[0-9a-f]{64}$'),
 duration_ms integer CHECK(duration_ms BETWEEN 1 AND 60000),
 width integer, height integer, has_audio boolean,
 inspected_at timestamptz,
 PRIMARY KEY(owner_id,draft_id),
 FOREIGN KEY(owner_id,draft_id) REFERENCES hoopcheck_reel_submission_private.direct_drafts(owner_id,draft_id) ON DELETE RESTRICT,
 CHECK(num_nonnulls(reel_id,storage_id,storage_version,storage_updated_at,source_sha256,duration_ms,width,height,has_audio,inspected_at) IN (0,10))
);
ALTER TABLE hoopcheck_reel_submission_private.direct_subject_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.direct_subject_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.direct_subject_receipts FROM PUBLIC,anon,authenticated,service_role;

-- A typed namespace: lookup always includes source_kind. Legacy IDs and rows stay
-- untouched. This internal view is not a worker claim or a viewer read surface.
CREATE VIEW hoopcheck_reel_submission_private.reel_subject_registry AS
 SELECT 'feed_post'::text AS source_kind,r.post_id AS subject_id,r.owner_id,r.post_id AS source_id
 FROM hoopcheck_reel_submission_private.requests r
 UNION ALL
 SELECT 'direct_draft'::text,r.reel_id,r.owner_id,r.draft_id
 FROM hoopcheck_reel_submission_private.direct_subject_receipts r
 WHERE r.reel_id IS NOT NULL;
REVOKE ALL ON hoopcheck_reel_submission_private.reel_subject_registry FROM PUBLIC,anon,authenticated,service_role;

-- Both commands lock the draft row first so #1690 withdrawal/cleanup cannot
-- race the receipt. The bucket AND the exact confirmed object version must hold.
CREATE FUNCTION hoopcheck_reel_submission_private.direct_subject_source(p_owner uuid,p_draft uuid)
RETURNS hoopcheck_reel_submission_private.direct_drafts
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT d FROM hoopcheck_reel_submission_private.direct_drafts d
 JOIN storage.objects o ON o.bucket_id='hoopreels-private-drafts' AND o.name=d.object_name AND o.owner_id=d.owner_id::text
 JOIN storage.buckets b ON b.id=o.bucket_id AND b.public IS FALSE
 WHERE d.owner_id=p_owner AND d.draft_id=p_draft AND d.staged_at IS NOT NULL
 AND d.staged_at+interval '24 hours'>clock_timestamp() AND d.withdrawn_at IS NULL AND d.cleanup_fence IS NULL AND d.cleaned_at IS NULL
 AND (o.id,o.version,o.updated_at)=(d.storage_id,d.storage_version,d.storage_updated_at)
 AND o.metadata->>'size'=d.raw_bytes::text AND o.metadata->>'mimetype'='video/mp4'
 AND o.archived_at IS NULL AND o.is_delete_marker IS NOT TRUE
 FOR UPDATE OF d
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.direct_subject_source(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.consent_my_direct_reel_processing(p_draft uuid,p_rights boolean,p_processing boolean,p_version text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE owner uuid:=hoopcheck_reel_submission_private.direct_caller(); d hoopcheck_reel_submission_private.direct_drafts%ROWTYPE;
BEGIN
 IF owner IS NULL OR p_rights IS DISTINCT FROM true OR p_processing IS DISTINCT FROM true
 OR p_version IS DISTINCT FROM 'reel-direct-processing-v1' THEN RETURN false; END IF;
 SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_subject_source(owner,p_draft);
 IF d.owner_id IS DISTINCT FROM owner OR hoopcheck_reel_submission_private.direct_caller() IS DISTINCT FROM owner THEN RETURN false; END IF;
 INSERT INTO hoopcheck_reel_submission_private.direct_subject_receipts(owner_id,draft_id,consent_version)
 VALUES(owner,p_draft,p_version) ON CONFLICT(owner_id,draft_id) DO NOTHING;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION public.consent_my_direct_reel_processing(uuid,boolean,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.consent_my_direct_reel_processing(uuid,boolean,boolean,text) TO authenticated;

-- Service-only attestation from a bounded exact-byte verifier. Not reachable by
-- a client, webhook or processing worker. A receipt is only staging evidence.
CREATE FUNCTION public.record_inspected_direct_reel_subject(p_owner uuid,p_draft uuid,p_storage uuid,p_version text,p_updated timestamptz,p_bytes integer,p_sha text,p_ms integer,p_width integer,p_height integer,p_audio boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE d hoopcheck_reel_submission_private.direct_drafts%ROWTYPE; receipt hoopcheck_reel_submission_private.direct_subject_receipts%ROWTYPE; new_id uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Reel inspection denied' USING ERRCODE='42501'; END IF;
 IF p_sha IS NULL OR p_sha !~ '^[0-9a-f]{64}$' OR p_ms IS NULL OR p_ms NOT BETWEEN 1 AND 60000
 OR p_width IS NULL OR p_height IS NULL OR least(p_width,p_height)<1
 OR greatest(p_width,p_height)>1920 OR p_width::bigint*p_height::bigint>1920*1080 OR p_audio IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO d FROM hoopcheck_reel_submission_private.direct_subject_source(p_owner,p_draft);
 IF d.owner_id IS NULL OR (d.storage_id,d.storage_version,d.storage_updated_at,d.raw_bytes) IS DISTINCT FROM (p_storage,p_version,p_updated,p_bytes)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton AND enabled AND direct_draft_enabled AND owner_id=p_owner)
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND enabled)
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=p_owner AND account_type='player' AND is_adult IS TRUE AND moderation_status='normal')
 OR NOT EXISTS(SELECT FROM public.membership_authorizations m WHERE m.user_id=p_owner AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing')
    AND coalesce(m.access_status,'active') IN ('active','trialing','pro','premium') AND (m.current_period_end IS NULL OR m.current_period_end>now()))
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=p_owner AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner) THEN RETURN NULL; END IF;
 SELECT * INTO receipt FROM hoopcheck_reel_submission_private.direct_subject_receipts WHERE owner_id=p_owner AND draft_id=p_draft FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF receipt.reel_id IS NOT NULL THEN
   RETURN CASE WHEN (receipt.storage_id,receipt.storage_version,receipt.storage_updated_at,receipt.source_sha256,receipt.duration_ms,
     receipt.width,receipt.height,receipt.has_audio)=(p_storage,p_version,p_updated,p_sha,p_ms,p_width,p_height,p_audio) THEN receipt.reel_id ELSE NULL END;
 END IF;
 new_id:=gen_random_uuid();
 UPDATE hoopcheck_reel_submission_private.direct_subject_receipts
  SET reel_id=new_id,storage_id=p_storage,storage_version=p_version,storage_updated_at=p_updated,source_sha256=p_sha,duration_ms=p_ms,
   width=p_width,height=p_height,has_audio=p_audio,inspected_at=clock_timestamp()
 WHERE owner_id=p_owner AND draft_id=p_draft;
 RETURN new_id;
END $f$;
REVOKE ALL ON FUNCTION public.record_inspected_direct_reel_subject(uuid,uuid,uuid,text,timestamptz,integer,text,integer,integer,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_inspected_direct_reel_subject(uuid,uuid,uuid,text,timestamptz,integer,text,integer,integer,integer,boolean) TO service_role;
COMMIT;

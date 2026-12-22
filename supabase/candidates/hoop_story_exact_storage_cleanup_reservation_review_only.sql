-- REVIEW ONLY — isolated exact fixture; do not run in production.
-- Requires confirmed live columns/checks/ACL, fresh protected run pin, and owner authorization.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $pre$
BEGIN
 IF current_user IN ('service_role','anon','authenticated') THEN RAISE EXCEPTION 'operator only'; END IF;
 IF (SELECT count(*) FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.exact_storage_cleanup_reservation'::regclass AND contype='c' AND convalidated)<>6
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_story_inspection.exact_storage_cleanup_reservation'::regclass AND c.conname='exact_storage_cleanup_review_only' AND c.contype='c' AND c.convalidated AND pg_get_expr(c.conbin,c.conrelid)='(state = ''prepared''::text)')
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_story_inspection.exact_storage_cleanup_reservation'::regclass AND c.conname='exact_storage_cleanup_reservation_check1' AND c.contype='c' AND c.convalidated AND pg_get_expr(c.conbin,c.conrelid)='(((state = ''prepared''::text) AND (approved_run IS NULL) AND (approved_revision IS NULL) AND (armed_at IS NULL) AND (expires_at IS NULL) AND (claimed_at IS NULL) AND (claim_id IS NULL)) OR ((state = ''armed''::text) AND (approved_run ~ ''^[1-9][0-9]{0,19}$''::text) AND (approved_revision ~ ''^[0-9a-f]{40}$''::text) AND (armed_at IS NOT NULL) AND (expires_at > armed_at) AND (expires_at <= (armed_at + ''00:10:00''::interval)) AND (claimed_at IS NULL) AND (claim_id IS NULL)) OR ((state = ANY (ARRAY[''claimed''::text, ''held''::text, ''completed''::text])) AND (approved_run ~ ''^[1-9][0-9]{0,19}$''::text) AND (approved_revision ~ ''^[0-9a-f]{40}$''::text) AND (armed_at IS NOT NULL) AND (expires_at > armed_at) AND (expires_at <= (armed_at + ''00:10:00''::interval)) AND (claimed_at >= armed_at) AND (claimed_at < expires_at) AND (claim_id IS NOT NULL)))') THEN RAISE EXCEPTION 'hold; exact validated live constraints changed'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation
  WHERE NOT singleton OR state<>'prepared' OR approved_run IS NOT NULL OR approved_revision IS NOT NULL OR armed_at IS NOT NULL OR expires_at IS NOT NULL OR claimed_at IS NOT NULL OR claim_id IS NOT NULL)
 OR (SELECT count(*) FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation WHERE singleton AND state='prepared' AND manifest_sha256='500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9' AND worker_blob='5c1768756f0ad4b6f3de13cb0d12a47671433c1e')<>1
 THEN RAISE EXCEPTION 'hold; exact unspent reservation absent'; END IF;
END $pre$;
-- Keep existing claim and table ACL unchanged. Operator-only fresh run authorization.
-- Role must not already exist; no implicit reuse of an unknown role.
CREATE ROLE hoopcheck_story_storage_cleanup_once_executor NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_storage_cleanup_once_executor;
GRANT hoopcheck_story_storage_cleanup_once_executor TO postgres WITH INHERIT FALSE, SET TRUE;
CREATE TABLE hoopcheck_story_inspection.exact_storage_cleanup_run_pin (
 singleton boolean PRIMARY KEY CHECK(singleton),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256='500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9'),
 run_id text UNIQUE NOT NULL CHECK(run_id ~ '^[0-9]+$' AND run_id NOT IN ('51060457703')),
 revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),
 log_checked_through timestamptz NOT NULL CHECK(log_checked_through>='2026-12-22T13:09:00Z'),
 review_ref text NOT NULL CHECK(length(review_ref) BETWEEN 1 AND 200),
 parked_constraint name NOT NULL CHECK(parked_constraint='exact_storage_cleanup_review_only'),
 matrix_constraint name NOT NULL CHECK(matrix_constraint='exact_storage_cleanup_reservation_check1'),
 matrix_definition text NOT NULL CHECK(length(matrix_definition)>20),
 CHECK(parked_constraint<>matrix_constraint),
 approved_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>approved_at AND expires_at<=approved_at+interval '45 minutes'),
 CHECK(log_checked_through<=approved_at AND approved_at-log_checked_through<=interval '10 minutes'),
 CONSTRAINT exact_storage_cleanup_pin_manifest CHECK(manifest_sha256='500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9')
);
ALTER TABLE hoopcheck_story_inspection.exact_storage_cleanup_run_pin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.exact_storage_cleanup_run_pin FROM PUBLIC,anon,authenticated,service_role;
-- Durable independent receipt, isolated only, never grants authority.
CREATE TABLE hoopcheck_story_inspection.exact_storage_cleanup_receipt (
 singleton boolean PRIMARY KEY CHECK(singleton), manifest_sha256 text NOT NULL,
 claim_id uuid UNIQUE NOT NULL, receipt jsonb NOT NULL CHECK(jsonb_typeof(receipt)='object'),
 completed_at timestamptz NOT NULL
);
ALTER TABLE hoopcheck_story_inspection.exact_storage_cleanup_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.exact_storage_cleanup_receipt FROM PUBLIC,anon,authenticated,service_role;
-- Re-evaluate live fence and exact provenance before every operation.
CREATE FUNCTION hoopcheck_story_inspection.guard_exact_story_cleanup(p_manifest text, p_mode text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE;
BEGIN
 IF p_manifest IS DISTINCT FROM '500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9' OR p_mode IS NULL OR p_mode NOT IN ('all','remaining','absent') THEN RETURN false; END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation WHERE singleton AND manifest_sha256=p_manifest;
 IF NOT FOUND OR r.worker_blob<>'5c1768756f0ad4b6f3de13cb0d12a47671433c1e'
 OR r.manifest->>'project' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl'
 OR r.manifest->>'job' IS DISTINCT FROM '6a2b35de-5e8a-495e-bf9f-d7c366661d24'
 OR r.manifest->>'owner' IS DISTINCT FROM 'c5a3a04d-3101-425a-beae-24c96011cdba'
 OR r.manifest->>'fence' IS DISTINCT FROM '2615d323-bd79-4bd9-9702-0b7c6564c25a'
 OR r.manifest->>'bucket' IS DISTINCT FROM 'hoopfeed-private-videos'
 OR r.manifest->>'ownerless_job_provenance_required' IS DISTINCT FROM 'true'
 OR (r.manifest->>'eligible_no_earlier_than')::timestamptz IS DISTINCT FROM '2026-12-22T05:46:20.207Z'::timestamptz
 OR clock_timestamp()<'2026-12-22T05:46:20.207Z'::timestamptz
 OR jsonb_array_length(r.manifest->'objects')<>3
 THEN RETURN false; END IF;
 -- No future writes from supported clients, inspection/processing/review/paid workers, or publication.
 IF NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopfeed-private-videos' AND NOT public)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='storage.objects'::regclass AND relrowsecurity)
 OR (SELECT count(*) FROM pg_policy p WHERE p.polrelid='storage.objects'::regclass AND NOT p.polpermissive AND p.polcmd='*' AND ARRAY['anon'::regrole::oid,'authenticated'::regrole::oid] <@ p.polroles AND pg_get_expr(p.polqual,p.polrelid) = '(NOT ((bucket_id = ''hoopfeed-private-videos''::text) AND (name ~~ ''story-quarantine/%''::text)))' AND pg_get_expr(p.polwithcheck,p.polrelid) = pg_get_expr(p.polqual,p.polrelid))<>1
 OR (SELECT count(*) FROM pg_policy p WHERE p.polrelid='storage.objects'::regclass AND NOT p.polpermissive AND p.polcmd='*' AND ARRAY['anon'::regrole::oid,'authenticated'::regrole::oid] <@ p.polroles AND pg_get_expr(p.polqual,p.polrelid) = '(NOT ((bucket_id = ''hoopfeed-private-videos''::text) AND (name ~~ ''story-processed/%''::text)))' AND pg_get_expr(p.polwithcheck,p.polrelid) = pg_get_expr(p.polqual,p.polrelid))<>1
 OR (SELECT count(*)=1 AND bool_and(enabled IS FALSE) FROM hoopcheck_story_inspection.config) IS NOT TRUE
 OR (SELECT count(*)=1 AND bool_and(enabled IS FALSE) FROM hoopcheck_story_inspection.transcode_config) IS NOT TRUE
 OR (SELECT count(*)=1 AND bool_and(enabled IS FALSE) FROM hoopcheck_story_inspection.machine_config) IS NOT TRUE
 OR (SELECT count(*)=1 AND bool_and(enabled IS FALSE) FROM hoopcheck_story_inspection.review_config) IS NOT TRUE
 OR (SELECT count(*)=1 AND bool_and(enabled IS FALSE) FROM hoopcheck_story_inspection.supplemental_config) IS NOT TRUE
 OR (SELECT count(*)=1 AND bool_and(enabled IS FALSE) FROM hoopcheck_story_inspection.mux_audio_test_config) IS NOT TRUE
 OR (SELECT count(*)=1 AND bool_and(enabled IS FALSE) FROM hoopcheck_story_inspection.mux_audio_cleanup_config) IS NOT TRUE
 OR to_regclass('hoopcheck_story_inspection.publications') IS NOT NULL
 OR to_regclass('hoopcheck_story_inspection.publication_config') IS NOT NULL
 OR to_regprocedure('public.publish_reviewed_story_video(uuid)') IS NOT NULL
 OR EXISTS(SELECT FROM public.feed_posts f WHERE to_jsonb(f)::text LIKE '%6a2b35de-5e8a-495e-bf9f-d7c366661d24%')
 THEN RETURN false; END IF;
 IF (SELECT count(*) FROM hoopcheck_story_inspection.mux_audio_cleanup_authorizations WHERE permit_id='75d0a6ab-16dc-43eb-901d-846c24cb8360' AND cleanup_run='50979241635' AND action='delete_asset' AND burned_at IS NOT NULL)<>1
 OR NOT EXISTS(SELECT FROM public.hoop_story_video_jobs j WHERE j.id='6a2b35de-5e8a-495e-bf9f-d7c366661d24' AND j.owner_id='c5a3a04d-3101-425a-beae-24c96011cdba' AND j.object_path='story-quarantine/c5a3a04d-3101-425a-beae-24c96011cdba/6a2b35de-5e8a-495e-bf9f-d7c366661d24.mp4' AND j.state='awaiting_moderation' AND j.uploaded_at='2026-12-22T03:46:20.207Z' AND j.inspection_state='verified' AND j.inspection_fence IS NULL AND j.inspection_until IS NULL AND j.inspected_object='1fa66374-fc5b-4ee4-934b-6e721b981603' AND j.inspected_version='8720ff17-c410-47dd-9842-8cbf13711b17' AND j.inspected_sha256 ~ '^[0-9a-f]{64}$')
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.transcodes t JOIN public.hoop_story_video_jobs j ON t.job_id=j.id WHERE t.job_id='6a2b35de-5e8a-495e-bf9f-d7c366661d24' AND t.fence='2615d323-bd79-4bd9-9702-0b7c6564c25a' AND t.state='ready' AND t.lease_until<clock_timestamp() AND t.source_digest=j.inspected_sha256 AND t.video_id='e7d5c453-571e-4b5d-aa3e-ad972a5de0c7' AND t.video_version='6be10a04-73b9-46ac-be35-46ffd9e704fb' AND t.thumbnail_id='c74ee918-992c-4199-8097-5bdeba079b6b' AND t.thumbnail_version='5e02fe09-47b0-4403-93c9-2855f13f4e19')
 THEN RETURN false; END IF;
 -- Manifest must exactly enumerate the 3 approved objects; all comparisons null-fail.
 IF (SELECT count(*) FROM jsonb_array_elements(r.manifest->'objects') e WHERE (e->>'id',e->>'version',e->>'path') IN (
 ('1fa66374-fc5b-4ee4-934b-6e721b981603','8720ff17-c410-47dd-9842-8cbf13711b17','story-quarantine/c5a3a04d-3101-425a-beae-24c96011cdba/6a2b35de-5e8a-495e-bf9f-d7c366661d24.mp4'),
 ('e7d5c453-571e-4b5d-aa3e-ad972a5de0c7','6be10a04-73b9-46ac-be35-46ffd9e704fb','story-processed/c5a3a04d-3101-425a-beae-24c96011cdba/6a2b35de-5e8a-495e-bf9f-d7c366661d24/2615d323-bd79-4bd9-9702-0b7c6564c25a/video.mp4'),
 ('c74ee918-992c-4199-8097-5bdeba079b6b','5e02fe09-47b0-4403-93c9-2855f13f4e19','story-processed/c5a3a04d-3101-425a-beae-24c96011cdba/6a2b35de-5e8a-495e-bf9f-d7c366661d24/2615d323-bd79-4bd9-9702-0b7c6564c25a/thumbnail.jpg')))=3
 AND (SELECT count(DISTINCT e->>'id') FROM jsonb_array_elements(r.manifest->'objects') e)=3 THEN NULL; ELSE RETURN false; END IF;
 -- If any path is present with a different ID, version, bucket, owner or history, hold.
 IF EXISTS(SELECT FROM storage.objects o JOIN jsonb_array_elements(r.manifest->'objects') e ON o.id=(e->>'id')::uuid OR (o.bucket_id='hoopfeed-private-videos' AND o.name=e->>'path') WHERE (o.id,o.version,o.bucket_id,o.name) IS DISTINCT FROM ((e->>'id')::uuid,e->>'version','hoopfeed-private-videos'::text,e->>'path') OR o.owner_id IS NOT NULL OR o.archived_at IS NOT NULL OR o.is_delete_marker IS NOT FALSE OR o.is_versioned IS NOT FALSE) THEN RETURN false; END IF;
 IF p_mode='all' THEN RETURN (SELECT count(*) FROM storage.objects o JOIN jsonb_array_elements(r.manifest->'objects') e ON o.id=(e->>'id')::uuid AND o.bucket_id='hoopfeed-private-videos')=3;
 ELSIF p_mode='absent' THEN RETURN NOT EXISTS(SELECT FROM storage.objects o JOIN jsonb_array_elements(r.manifest->'objects') e ON o.id=(e->>'id')::uuid OR (o.bucket_id='hoopfeed-private-videos' AND o.name=e->>'path'));
 ELSE RETURN true; END IF;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.guard_exact_story_cleanup(text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_story_inspection.arm_exact_storage_cleanup_reservation(p_run text,p_revision text,p_manifest text,p_expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopcheck_story_inspection.exact_storage_cleanup_run_pin%ROWTYPE; n integer; moment timestamptz:=clock_timestamp();
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_storage_cleanup_once_executor' THEN RETURN false; END IF;
 SELECT * INTO q FROM hoopcheck_story_inspection.exact_storage_cleanup_run_pin WHERE singleton AND manifest_sha256=p_manifest AND run_id=p_run AND revision=p_revision FOR SHARE;
 IF NOT FOUND OR q.approved_at>moment OR q.expires_at<=moment+interval '2 minutes' OR p_expires_at IS NULL OR p_expires_at<=moment OR p_expires_at>moment+interval '31 minutes' THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_story_inspection.exact_storage_cleanup_reservation IN ACCESS EXCLUSIVE MODE;
 PERFORM 1 FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation WHERE singleton AND manifest_sha256=p_manifest AND state='prepared' AND approved_run IS NULL AND approved_revision IS NULL AND armed_at IS NULL AND expires_at IS NULL AND claimed_at IS NULL AND claim_id IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.guard_exact_story_cleanup(p_manifest,'all') THEN RETURN false; END IF;
 -- Atomic release: proof is the operator-pinned catalog name and exact definition.
 IF (SELECT count(*) FROM pg_constraint c WHERE c.conrelid='hoopcheck_story_inspection.exact_storage_cleanup_reservation'::regclass AND c.contype='c' AND c.convalidated AND pg_get_expr(c.conbin,c.conrelid)='(state = ''prepared''::text)')<>1
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_story_inspection.exact_storage_cleanup_reservation'::regclass AND c.contype='c' AND c.convalidated AND c.conname=q.parked_constraint AND pg_get_expr(c.conbin,c.conrelid)='(state = ''prepared''::text)')
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_story_inspection.exact_storage_cleanup_reservation'::regclass AND c.contype='c' AND c.convalidated AND c.conname=q.matrix_constraint AND pg_get_constraintdef(c.oid)=q.matrix_definition AND pg_get_expr(c.conbin,c.conrelid)='(((state = ''prepared''::text) AND (approved_run IS NULL) AND (approved_revision IS NULL) AND (armed_at IS NULL) AND (expires_at IS NULL) AND (claimed_at IS NULL) AND (claim_id IS NULL)) OR ((state = ''armed''::text) AND (approved_run ~ ''^[1-9][0-9]{0,19}$''::text) AND (approved_revision ~ ''^[0-9a-f]{40}$''::text) AND (armed_at IS NOT NULL) AND (expires_at > armed_at) AND (expires_at <= (armed_at + ''00:10:00''::interval)) AND (claimed_at IS NULL) AND (claim_id IS NULL)) OR ((state = ANY (ARRAY[''claimed''::text, ''held''::text, ''completed''::text])) AND (approved_run ~ ''^[1-9][0-9]{0,19}$''::text) AND (approved_revision ~ ''^[0-9a-f]{40}$''::text) AND (armed_at IS NOT NULL) AND (expires_at > armed_at) AND (expires_at <= (armed_at + ''00:10:00''::interval)) AND (claimed_at >= armed_at) AND (claimed_at < expires_at) AND (claim_id IS NOT NULL)))') THEN RETURN false; END IF;
 EXECUTE format('ALTER TABLE hoopcheck_story_inspection.exact_storage_cleanup_reservation DROP CONSTRAINT %I',q.parked_constraint);
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation SET state='armed',approved_run=p_run,approved_revision=p_revision,armed_at=moment,expires_at=LEAST(q.expires_at,p_expires_at,moment+interval '10 minutes') WHERE singleton AND state='prepared';
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'atomic arm lost; rollback release'; END IF; RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.claim_pinned_exact_storage_cleanup_reservation(p_run text,p_revision text,p_manifest text,p_claim uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_storage_cleanup_once_executor' OR p_claim IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_story_inspection.exact_storage_cleanup_run_pin WHERE singleton AND manifest_sha256=p_manifest AND run_id=p_run AND revision=p_revision AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.guard_exact_story_cleanup(p_manifest,'all') THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation WHERE singleton AND state='armed' AND manifest_sha256=p_manifest AND approved_run=p_run AND approved_revision=p_revision AND claim_id IS NULL AND claimed_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN hoopcheck_story_inspection.claim_exact_storage_cleanup_reservation(p_run,p_revision,p_manifest,p_claim);
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.read_exact_storage_cleanup_reservation(p_manifest text,p_claim uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE; q hoopcheck_story_inspection.exact_storage_cleanup_run_pin%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_storage_cleanup_once_executor' OR p_claim IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation WHERE singleton AND manifest_sha256=p_manifest AND state='claimed' AND claim_id=p_claim FOR SHARE;
 IF NOT FOUND OR r.expires_at IS NULL OR r.expires_at<=clock_timestamp() OR r.claimed_at IS NULL OR r.armed_at IS NULL OR r.claimed_at<r.armed_at THEN RETURN NULL; END IF;
 SELECT * INTO q FROM hoopcheck_story_inspection.exact_storage_cleanup_run_pin WHERE singleton AND manifest_sha256=p_manifest AND run_id=r.approved_run AND revision=r.approved_revision FOR SHARE;
 IF NOT FOUND OR q.expires_at<r.expires_at OR NOT hoopcheck_story_inspection.guard_exact_story_cleanup(p_manifest,'remaining') THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('job_id',r.manifest->>'job','owner_id',r.manifest->>'owner','fence',r.manifest->>'fence','bucket',r.manifest->>'bucket','manifest_sha256',p_manifest,'state','claimed','disposition','abandoned','published',false,
 'upload_expires_at','2026-12-22T05:46:14.832Z','latest_upload_issued_at','2026-12-22T03:46:14.832Z','writers_fenced',true,
 'provenance',jsonb_build_object('source','isolated Storage exact-job authoritative request audit','sign_request_id','01a29bdb-5df0-7c33-996d-f87319e67478','sign_status',200,'signed_put_request_id','01a29bdb-5f4f-70a6-af0b-e2e25636e504','source_version','8720ff17-c410-47dd-9842-8cbf13711b17','signed_put_settled_at','2026-12-22T03:46:16.092Z','thumbnail_request_id','01a29bdb-a6a9-75a2-b381-31544f5794c5','thumbnail_version','5e02fe09-47b0-4403-93c9-2855f13f4e19','log_checked_through',q.log_checked_through,'review_ref',q.review_ref,'issuer_closed_deployed_version',9,'issuer_closed_bundle_sha256','2a81ee9a36814c617b0b34f9275f4c322c702fff1d4d62d9df356b0af2a64e07','mux_cleanup_run','50979241635'),
 'ownerless_job_provenance_required',true,'eligible_no_earlier_than',r.manifest->>'eligible_no_earlier_than','objects',r.manifest->'objects','armed_run',r.approved_run,'armed_revision',r.approved_revision,'armed_at',r.armed_at,'armed_expires_at',r.expires_at,'claim_id',r.claim_id,'claimed_at',r.claimed_at,'burned_at',r.claimed_at);
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.complete_exact_storage_cleanup_reservation(p_manifest text,p_claim uuid,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_story_inspection.exact_storage_cleanup_reservation%ROWTYPE; n integer;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_storage_cleanup_once_executor' OR p_claim IS NULL OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR p_receipt->>'receipt' IS DISTINCT FROM 'media_verified' OR p_receipt->>'policy_version' IS DISTINCT FROM 'exact-storage-cleanup-20261222' OR p_receipt->>'manifest_sha256' IS DISTINCT FROM p_manifest OR p_receipt->>'claim_id' IS DISTINCT FROM p_claim::text THEN RETURN false; END IF;
 SELECT * INTO r FROM hoopcheck_story_inspection.exact_storage_cleanup_reservation WHERE singleton AND state='claimed' AND manifest_sha256=p_manifest AND claim_id=p_claim FOR UPDATE;
 IF NOT FOUND OR r.expires_at IS NULL OR r.claimed_at IS NULL OR r.expires_at<=clock_timestamp() OR p_receipt->>'run' IS DISTINCT FROM r.approved_run OR p_receipt->>'revision' IS DISTINCT FROM r.approved_revision OR jsonb_typeof(p_receipt->'verified_absent') IS DISTINCT FROM 'array' OR (p_receipt->>'completed_at') IS NULL OR (p_receipt->>'completed_at')::timestamptz NOT BETWEEN r.claimed_at AND clock_timestamp()+interval '5 seconds' THEN RETURN false; END IF;
 IF jsonb_array_length(p_receipt->'verified_absent')<>3 OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_receipt->'verified_absent') x)<>3
 OR EXISTS(SELECT FROM jsonb_array_elements(p_receipt->'verified_absent') x WHERE x->'absent' IS DISTINCT FROM 'true'::jsonb OR x->>'checked_at' IS NULL OR (x->>'checked_at')::timestamptz NOT BETWEEN r.claimed_at AND (p_receipt->>'completed_at')::timestamptz OR NOT EXISTS(SELECT FROM jsonb_array_elements(r.manifest->'objects') e WHERE (x->>'id',x->>'path',x->>'version')=(e->>'id',e->>'path',e->>'version')))
 OR NOT hoopcheck_story_inspection.guard_exact_story_cleanup(p_manifest,'absent') THEN RETURN false; END IF;
 INSERT INTO hoopcheck_story_inspection.exact_storage_cleanup_receipt(singleton,manifest_sha256,claim_id,receipt,completed_at) VALUES(true,p_manifest,p_claim,p_receipt,clock_timestamp()) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RETURN false; END IF;
 -- Existing live check must positively allow completed; otherwise rollback and reconcile.
 UPDATE hoopcheck_story_inspection.exact_storage_cleanup_reservation SET state='completed' WHERE singleton AND state='claimed' AND manifest_sha256=p_manifest AND claim_id=p_claim;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'completion transition lost'; END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.arm_exact_storage_cleanup_reservation(text,text,text,timestamptz),hoopcheck_story_inspection.claim_pinned_exact_storage_cleanup_reservation(text,text,text,uuid),hoopcheck_story_inspection.read_exact_storage_cleanup_reservation(text,uuid),hoopcheck_story_inspection.complete_exact_storage_cleanup_reservation(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.arm_exact_storage_cleanup_reservation(text,text,text,timestamptz),hoopcheck_story_inspection.claim_pinned_exact_storage_cleanup_reservation(text,text,text,uuid),hoopcheck_story_inspection.read_exact_storage_cleanup_reservation(text,uuid),hoopcheck_story_inspection.complete_exact_storage_cleanup_reservation(text,uuid,jsonb) TO hoopcheck_story_storage_cleanup_once_executor;
-- no pin insertion, no arming, no claim, no cleanup in install.
COMMIT;
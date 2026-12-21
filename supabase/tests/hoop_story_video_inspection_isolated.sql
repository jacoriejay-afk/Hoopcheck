\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA storage;CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean NOT NULL);
INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text,metadata jsonb,version text,archived_at timestamptz,is_delete_marker boolean NOT NULL DEFAULT false,is_versioned boolean NOT NULL DEFAULT false);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated,anon;
GRANT SELECT,INSERT ON storage.objects TO authenticated,anon;
CREATE POLICY fixture_all ON storage.objects FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
\ir ../candidates/hoop_story_video_jobs_review_only.sql
\ir ../candidates/hoop_story_video_inspection_review_only.sql
INSERT INTO auth.users VALUES('11111111-1111-4111-8111-111111111111');
INSERT INTO public.hoop_story_video_jobs(id,owner_id,object_path,content_type,size_bytes,declared_duration_ms,state,uploaded_at)
 VALUES('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','story-quarantine/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.mp4','video/mp4',3,1000,'awaiting_moderation',now());
INSERT INTO storage.objects(bucket_id,name,metadata,version) SELECT 'hoopfeed-private-videos',object_path,jsonb_build_object('size',size_bytes,'mimetype',content_type),'v1' FROM public.hoop_story_video_jobs;
SET request.jwt.claims='{"role":"service_role"}';
DO $$ BEGIN IF public.claim_story_video_inspection()->>'state'<>'disabled' THEN RAISE EXCEPTION 'Default off bypass'; END IF; END $$;
SET ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT FROM storage.objects) THEN RAISE EXCEPTION 'Quarantine read bypass'; END IF;
 BEGIN PERFORM public.claim_story_video_inspection();RAISE EXCEPTION 'Client claimed inspection';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE hoopcheck_story_inspection.config SET enabled=true;
DO $f$ DECLARE lease jsonb; result jsonb; job uuid; fence uuid; BEGIN
 lease:=public.claim_story_video_inspection();job:=(lease->>'id')::uuid;fence:=(lease->>'fence')::uuid;
 IF lease->>'state'<>'leased' OR public.claim_story_video_inspection()->>'state'<>'idle' THEN RAISE EXCEPTION 'Duplicate lease'; END IF;
 result:=jsonb_build_object('state','verified','sha256',repeat('a',64),'duration_ms',1000,'width',160,'height',90,'audio',true);
 IF public.finish_story_video_inspection(job,gen_random_uuid(),result) THEN RAISE EXCEPTION 'Stale lease accepted'; END IF;
 UPDATE storage.objects SET version='v2';
 IF public.finish_story_video_inspection(job,fence,result) THEN RAISE EXCEPTION 'Changed object accepted'; END IF;
 UPDATE public.hoop_story_video_jobs SET inspection_until=now()-interval '1 second' WHERE id=job;
 lease:=public.claim_story_video_inspection();
 IF lease->>'version'<>'v2' OR NOT public.finish_story_video_inspection(job,(lease->>'fence')::uuid,result) THEN RAISE EXCEPTION 'Retry failed'; END IF;
 IF NOT EXISTS(SELECT FROM public.hoop_story_video_jobs WHERE id=job AND inspection_state='verified' AND state='awaiting_moderation' AND inspected_sha256=repeat('a',64)) THEN RAISE EXCEPTION 'Inspection not recorded'; END IF;
END $f$;
SELECT 'PASS synthetic private quarantine access and inspection fencing';

\ir ../candidates/hoop_story_video_transcode_review_only.sql
DO $$BEGIN IF public.claim_story_video_transcode()->>'state'<>'disabled' THEN RAISE EXCEPTION 'Default-off bypass';END IF;END$$;
UPDATE hoopcheck_story_inspection.transcode_config SET enabled=true;
DO $f$ DECLARE l jsonb; x jsonb; j uuid; f uuid; BEGIN
 l:=public.claim_story_video_transcode();j:=(l->>'id')::uuid;f:=(l->>'fence')::uuid;
 IF l->>'state'<>'leased' OR public.claim_story_video_transcode()->>'state'<>'idle' THEN RAISE EXCEPTION 'Duplicate transcode lease';END IF;
 x:=jsonb_build_object('state','ready','source_digest',repeat('a',64),'video_size',3,'video_sha256',repeat('b',64),'thumbnail_size',4,'thumbnail_sha256',repeat('c',64));
 IF public.finish_story_video_transcode(j,f,x) THEN RAISE EXCEPTION 'Missing outputs accepted';END IF;
 INSERT INTO storage.objects(bucket_id,name,metadata,version) VALUES
 ('hoopfeed-private-videos',l->>'video_path','{"size":3,"mimetype":"video/mp4"}','video-v1'),
 ('hoopfeed-private-videos',l->>'thumbnail_path','{"size":4,"mimetype":"image/jpeg"}','thumb-v1');
 IF public.finish_story_video_transcode(j,gen_random_uuid(),x) THEN RAISE EXCEPTION 'Stale fence accepted';END IF;
 IF NOT public.finish_story_video_transcode(j,f,x) THEN RAISE EXCEPTION 'Technical output not recorded';END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.transcodes WHERE job_id=j AND state='ready') OR NOT EXISTS(SELECT FROM public.hoop_story_video_jobs WHERE id=j AND state='awaiting_moderation') THEN RAISE EXCEPTION 'Transcode approved content';END IF;
END $f$;
SET ROLE authenticated;
DO $$BEGIN IF EXISTS(SELECT FROM storage.objects) THEN RAISE EXCEPTION 'Processed bytes visible';END IF;END$$;
RESET ROLE;
SELECT 'PASS private transcode lifecycle and thumbnail receipt, no moderation bypass';

CREATE TABLE public.admin_roles(user_id uuid,role text);
INSERT INTO auth.users VALUES('33333333-3333-4333-8333-333333333333'),('44444444-4444-4444-8444-444444444444');
INSERT INTO public.admin_roles VALUES('33333333-3333-4333-8333-333333333333','moderator');
\ir ../candidates/hoop_story_video_review_lifecycle_review_only.sql
DO $f$ DECLARE owner uuid:='11111111-1111-4111-8111-111111111111';job uuid:='22222222-2222-4222-8222-222222222222';actor uuid:='33333333-3333-4333-8333-333333333333';other uuid:='44444444-4444-4444-8444-444444444444';a jsonb;f uuid; BEGIN
 IF public.story_video_owner_status(owner,job)->>'phase' IS DISTINCT FROM 'awaiting_review' OR public.story_video_owner_status(other,job) IS NOT NULL THEN RAISE EXCEPTION 'Status scope';END IF;
 IF public.story_video_review_asset(actor,job) IS NOT NULL THEN RAISE EXCEPTION 'Default-off review bypass';END IF;
 UPDATE hoopcheck_story_inspection.review_config SET enabled=true;
 IF jsonb_array_length(public.story_video_owner_jobs(owner)->'jobs')<>1 OR jsonb_array_length(public.story_video_owner_jobs(other)->'jobs')<>0 OR public.story_video_owner_jobs(owner)::text LIKE '%story-processed%' THEN RAISE EXCEPTION 'Owner recovery scope';END IF;
 IF jsonb_array_length(public.story_video_review_queue(actor)->'jobs')<>1 OR public.story_video_review_queue(other) IS NOT NULL THEN RAISE EXCEPTION 'Queue scope';END IF;
 a:=public.story_video_review_asset(actor,job);f:=(a->>'fence')::uuid;
 IF f IS NULL OR public.story_video_review_asset(other,job) IS NOT NULL THEN RAISE EXCEPTION 'Reviewer scope';END IF;
 IF public.record_story_video_review(actor,job,f,repeat('b',64),repeat('c',64),'approved','no_audio') THEN RAISE EXCEPTION 'Audio bypass';END IF;
 IF public.record_story_video_review(actor,job,f,repeat('a',64),repeat('c',64),'approved','approved') THEN RAISE EXCEPTION 'Wrong digest accepted';END IF;
 IF NOT public.record_story_video_review(actor,job,f,repeat('b',64),repeat('c',64),'approved','approved') THEN RAISE EXCEPTION 'Explicit review failed';END IF;
 IF NOT public.record_story_video_review(actor,job,f,repeat('b',64),repeat('c',64),'approved','approved') THEN RAISE EXCEPTION 'Review replay not idempotent';END IF;
 IF public.record_story_video_review(actor,job,f,repeat('b',64),repeat('c',64),'rejected','approved') THEN RAISE EXCEPTION 'Review mutable';END IF;
 IF public.story_video_owner_status(owner,job)->>'phase' IS DISTINCT FROM 'review_approved' OR (public.story_video_owner_status(owner,job)->>'published')::boolean THEN RAISE EXCEPTION 'Review erroneously publishes';END IF;
 IF jsonb_array_length(public.story_video_review_queue(actor)->'jobs')<>0 THEN RAISE EXCEPTION 'Resolved review queued';END IF;
 IF public.revoke_story_video_review(other,job,f) THEN RAISE EXCEPTION 'Unauthorized revocation accepted';END IF;
 IF NOT public.revoke_story_video_review(actor,job,f) THEN RAISE EXCEPTION 'Authorized revocation failed';END IF;
 -- STABLE status functions use the calling statement snapshot; read after
 -- the mutation statement, as the status API does in a separate request.
 IF public.story_video_owner_status(owner,job)->>'phase' IS DISTINCT FROM 'rejected' THEN RAISE EXCEPTION 'Revocation status not reflected';END IF;
 UPDATE storage.objects SET version='changed' WHERE name LIKE '%/video.mp4' AND name LIKE 'story-processed/%';
 IF public.story_video_review_asset(actor,job) IS NOT NULL OR public.story_video_owner_status(owner,job)->>'phase' IS DISTINCT FROM 'retry_required' THEN RAISE EXCEPTION 'Changed output still approved';END IF;
END $f$;
SELECT 'PASS explicit asset-bound human visual/audio review, owner-only status and fail-closed publication';

-- Supplemental owner recovery, queue and revocation contract.
DO $$BEGIN
 IF has_function_privilege('authenticated','public.story_video_owner_jobs(uuid)','EXECUTE') OR has_function_privilege('authenticated','public.story_video_review_queue(uuid)','EXECUTE') OR has_function_privilege('authenticated','public.revoke_story_video_review(uuid,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Private review service function exposed';END IF;
END$$;

-- Explicit synthetic publication fixture; never sourced by actual acceptance.
CREATE SCHEMA private;CREATE SCHEMA hoopcheck_security;
GRANT USAGE ON SCHEMA auth,private,hoopcheck_security TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='yes'$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.mfa',true)='yes'$$;
CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.paid',true)='yes'$$;
CREATE FUNCTION private.hoopfeed_can_read_author(p_author uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid()=p_author OR current_setting('fixture.following',true)='yes'$$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,moderation_status text);
INSERT INTO public.profiles VALUES('11111111-1111-4111-8111-111111111111','normal'),('44444444-4444-4444-8444-444444444444','normal');
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),author_id uuid,body text,status text,post_kind text,community_visible boolean,created_at timestamptz,expires_at timestamptz,video_url text,image_url text,image_urls jsonb,shared_post_id uuid);
ALTER TABLE public.feed_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "unified hoopfeed approved posts read" ON public.feed_posts FOR SELECT TO authenticated USING(status='approved' AND expires_at>now() AND private.hoopfeed_can_read_author(author_id) AND public.can_use_unified_hoopfeed());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.feed_posts TO authenticated;
CREATE POLICY fixture_insert ON public.feed_posts FOR INSERT TO authenticated WITH CHECK(author_id=auth.uid());
CREATE POLICY fixture_update ON public.feed_posts FOR UPDATE TO authenticated USING(author_id=auth.uid()) WITH CHECK(author_id=auth.uid());
CREATE POLICY fixture_delete ON public.feed_posts FOR DELETE TO authenticated USING(author_id=auth.uid());
\ir ../candidates/hoop_story_video_publication_review_only.sql
-- Reset only synthetic asset catalog and explicit test decision before publish.
UPDATE storage.objects SET version='video-v1' WHERE name LIKE 'story-processed/%/video.mp4';
UPDATE hoopcheck_story_inspection.reviews SET revoked_at=NULL;
SET fixture.active='yes';SET fixture.mfa='yes';SET fixture.paid='yes';SET fixture.following='no';
SET ROLE authenticated;
SET request.jwt.claims='{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111"}';
DO $$BEGIN IF public.publish_reviewed_story_video('22222222-2222-4222-8222-222222222222')->>'state' IS DISTINCT FROM 'disabled' THEN RAISE EXCEPTION 'Default-off publication bypass';END IF;END$$;
RESET ROLE;
UPDATE hoopcheck_story_inspection.publication_config SET enabled=true;
UPDATE hoopcheck_story_inspection.reviews SET revoked_at=now();
SET ROLE authenticated;
DO $$BEGIN IF public.publish_reviewed_story_video('22222222-2222-4222-8222-222222222222')->>'state' IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Revoked publication accepted';END IF;END$$;
RESET ROLE;
-- Hold the visual approval and exact asset fixed; reject only the audio.
UPDATE hoopcheck_story_inspection.reviews SET revoked_at=NULL,audio_decision='rejected' WHERE job_id='22222222-2222-4222-8222-222222222222';
SET ROLE authenticated;
DO $audio$BEGIN
 IF public.publish_reviewed_story_video('22222222-2222-4222-8222-222222222222')->>'state' IS DISTINCT FROM 'unavailable'
    OR EXISTS(SELECT FROM public.feed_posts) THEN RAISE EXCEPTION 'Rejected audio passed publication';END IF;
END $audio$;
RESET ROLE;
UPDATE hoopcheck_story_inspection.reviews SET audio_decision='approved' WHERE job_id='22222222-2222-4222-8222-222222222222';
UPDATE hoopcheck_story_inspection.reviews SET revoked_at=NULL;
SET ROLE authenticated;
DO $f$ DECLARE x jsonb;y jsonb; BEGIN
 x:=public.publish_reviewed_story_video('22222222-2222-4222-8222-222222222222');
 IF x->>'state' IS DISTINCT FROM 'published' THEN RAISE EXCEPTION 'Approved publication missing';END IF;
 y:=public.publish_reviewed_story_video('22222222-2222-4222-8222-222222222222');
 IF x IS DISTINCT FROM y OR (SELECT count(*) FROM public.feed_posts)<>1 THEN RAISE EXCEPTION 'Duplicate publication';END IF;
 BEGIN UPDATE public.feed_posts SET community_visible=true;RAISE EXCEPTION 'Audience mutation accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $f$;
SET request.jwt.claims='{"role":"authenticated","sub":"44444444-4444-4444-8444-444444444444"}';
DO $$BEGIN IF EXISTS(SELECT FROM public.feed_posts) THEN RAISE EXCEPTION 'Non-follower sees Story';END IF;IF public.publish_reviewed_story_video('22222222-2222-4222-8222-222222222222')->>'state' IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Foreign job published';END IF;END$$;
SET fixture.following='yes';
DO $$BEGIN IF (SELECT count(*) FROM public.feed_posts)<>1 THEN RAISE EXCEPTION 'Follower playback scope missing';END IF;END$$;
SET fixture.mfa='no';
DO $$BEGIN IF EXISTS(SELECT FROM public.feed_posts) THEN RAISE EXCEPTION 'AAL denied viewer sees video';END IF;END$$;
RESET ROLE;
SET fixture.mfa='yes';
SET request.jwt.claims='{"role":"service_role"}';
DO $$BEGIN IF NOT EXISTS(SELECT FROM public.feed_posts f WHERE public.resolve_reviewed_story_video(f.id,f.video_url) IS NOT NULL) THEN RAISE EXCEPTION 'Approved asset not resolved';END IF;END$$;
UPDATE hoopcheck_story_inspection.reviews SET revoked_at=now();
DO $$BEGIN IF EXISTS(SELECT FROM public.feed_posts f WHERE public.resolve_reviewed_story_video(f.id,f.video_url) IS NOT NULL) THEN RAISE EXCEPTION 'Revoked asset resolved';END IF;END$$;
SELECT 'PASS reviewed video publication receipt, audience, MFA, mutation protection and revocation';

-- Synthetic automated moderation contract. No actual provider, publication or
-- user data. Existing human decision is revoked at this point.
\ir ../candidates/hoop_story_video_automated_moderation_review_only.sql
DO $$BEGIN
 IF has_function_privilege('authenticated','hoopcheck_story_inspection.claim_machine_story_scan(uuid)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_story_inspection.claim_machine_story_scan(uuid)','EXECUTE')
 OR has_table_privilege('hoopcheck_story_machine_moderator','hoopcheck_story_inspection.machine_scans','UPDATE')
 OR EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_story_machine_moderator' AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole))
 THEN RAISE EXCEPTION 'Automated scan privilege bypass';END IF;
END$$;
SET ROLE hoopcheck_story_machine_moderator;
DO $$BEGIN IF hoopcheck_story_inspection.claim_machine_story_scan('22222222-2222-4222-8222-222222222222')->>'state' IS DISTINCT FROM 'disabled' THEN RAISE EXCEPTION 'Automation not default-off';END IF;END$$;
RESET ROLE;
BEGIN;
UPDATE hoopcheck_story_inspection.machine_config SET enabled=true;
SET ROLE hoopcheck_story_machine_moderator;
DO $f$ DECLARE l jsonb; BEGIN
 l:=hoopcheck_story_inspection.claim_machine_story_scan('22222222-2222-4222-8222-222222222222');
 IF l->>'state' IS DISTINCT FROM 'claimed' OR l->>'audio' IS DISTINCT FROM 'true'
 OR l->>'video_sha256' IS DISTINCT FROM repeat('b',64) OR l->>'thumbnail_sha256' IS DISTINCT FROM repeat('c',64)
 OR hoopcheck_story_inspection.claim_machine_story_scan((l->>'job_id')::uuid)->>'state' IS DISTINCT FROM 'held'
 THEN RAISE EXCEPTION 'Exact single scan admission failed';END IF;
 PERFORM set_config('fixture.machine_claim',l::text,true);
 IF hoopcheck_story_inspection.finish_machine_story_scan((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,repeat('b',64),repeat('c',64),repeat('d',64),'clear','no_audio') THEN RAISE EXCEPTION 'Audio bypass';END IF;
 IF hoopcheck_story_inspection.finish_machine_story_scan((l->>'job_id')::uuid,(l->>'scan_id')::uuid,gen_random_uuid(),repeat('b',64),repeat('c',64),repeat('d',64),'clear','clear') THEN RAISE EXCEPTION 'Stale fence accepted';END IF;
END $f$;
RESET ROLE;
UPDATE storage.objects SET version='raced-version' WHERE name LIKE 'story-processed/%/video.mp4';
SET ROLE hoopcheck_story_machine_moderator;
DO $f$ DECLARE l jsonb:=current_setting('fixture.machine_claim')::jsonb;BEGIN
 IF hoopcheck_story_inspection.finish_machine_story_scan((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,repeat('b',64),repeat('c',64),repeat('d',64),'clear','clear') THEN RAISE EXCEPTION 'Changed object accepted';END IF;
END $f$;
RESET ROLE;
UPDATE storage.objects SET version='video-v1' WHERE name LIKE 'story-processed/%/video.mp4';
SET ROLE hoopcheck_story_machine_moderator;
DO $f$ DECLARE l jsonb:=current_setting('fixture.machine_claim')::jsonb;BEGIN
 IF NOT hoopcheck_story_inspection.finish_machine_story_scan((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,repeat('b',64),repeat('c',64),repeat('d',64),'clear','incomplete') THEN RAISE EXCEPTION 'Incomplete scan not recorded';END IF;
 IF hoopcheck_story_inspection.finish_machine_story_scan((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,repeat('b',64),repeat('c',64),repeat('d',64),'clear','clear') THEN RAISE EXCEPTION 'Scan replay accepted';END IF;
END $f$;
RESET ROLE;
DO $$BEGIN IF (SELECT decision FROM hoopcheck_story_inspection.machine_scans) IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'Incomplete audio not held';END IF;END$$;
ROLLBACK;
BEGIN;
UPDATE hoopcheck_story_inspection.machine_config SET enabled=true;
SET ROLE hoopcheck_story_machine_moderator;
DO $f$ DECLARE l jsonb;BEGIN
 l:=hoopcheck_story_inspection.claim_machine_story_scan('22222222-2222-4222-8222-222222222222');
 IF NOT hoopcheck_story_inspection.finish_machine_story_scan((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,repeat('b',64),repeat('c',64),repeat('d',64),'clear','clear') THEN RAISE EXCEPTION 'Exact clean candidate failed';END IF;
END $f$;
RESET ROLE;
DO $$BEGIN
 IF (SELECT decision FROM hoopcheck_story_inspection.machine_scans) IS DISTINCT FROM 'clean_candidate' THEN RAISE EXCEPTION 'Clean candidate missing';END IF;
 IF EXISTS(SELECT FROM public.feed_posts f WHERE public.resolve_reviewed_story_video(f.id,f.video_url) IS NOT NULL) THEN RAISE EXCEPTION 'Machine candidate bypassed existing publication gate';END IF;
END$$;
ROLLBACK;
SELECT 'PASS default-off machine scan admission, exact object binding, incomplete audio hold, replay denial and no publication bypass';

-- Disconnected Story-specific permit fixture: no live Mux request or debit.
\ir ../candidates/hoop_story_mux_test_permit_review_only.sql
\ir ../candidates/hoop_story_mux_cleanup_review_only.sql
\ir ../candidates/hoop_story_mux_cleanup_candidate_review_only.sql
\ir ../candidates/hoop_story_mux_media_read_review_only.sql
DO $$BEGIN
 IF has_function_privilege('service_role','hoopcheck_story_inspection.arm_mux_test_permit(uuid,uuid,uuid,text,text,text,text,text,integer)','EXECUTE')
 OR has_function_privilege('hoopcheck_story_mux_test_executor','hoopcheck_story_inspection.arm_mux_test_permit(uuid,uuid,uuid,text,text,text,text,text,integer)','EXECUTE')
 OR has_function_privilege('hoopcheck_story_mux_test_executor','hoopcheck_story_inspection.stop_mux_test_permit(uuid,text,text)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_story_inspection.read_mux_test_media(uuid,uuid,uuid,uuid,text,text,text,text,integer)','EXECUTE')
 OR has_function_privilege('hoopcheck_story_mux_test_admitter','hoopcheck_story_inspection.read_mux_test_media(uuid,uuid,uuid,uuid,text,text,text,text,integer)','EXECUTE')
 OR has_table_privilege('hoopcheck_story_mux_test_executor','hoopcheck_story_inspection.mux_test_permits','UPDATE')
 OR EXISTS(SELECT FROM pg_roles WHERE rolname LIKE 'hoopcheck_story_mux_test_%' AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole))
 THEN RAISE EXCEPTION 'Story Mux privilege bypass';END IF;
END$$;
BEGIN;
UPDATE hoopcheck_story_inspection.machine_config SET enabled=true;
SET ROLE hoopcheck_story_machine_moderator;
DO $$DECLARE l jsonb;BEGIN
 l:=hoopcheck_story_inspection.claim_machine_story_scan('22222222-2222-4222-8222-222222222222');
 IF l->>'state' IS DISTINCT FROM 'claimed' THEN RAISE EXCEPTION 'Fixture scan claim missing';END IF;
 PERFORM set_config('fixture.mux_scan',l::text,true);
END$$;
RESET ROLE;
SET ROLE hoopcheck_story_mux_test_admitter;
DO $$DECLARE l jsonb:=current_setting('fixture.mux_scan')::jsonb;BEGIN
 IF hoopcheck_story_inspection.arm_mux_test_permit((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,l->>'video_sha256','1234567890',repeat('e',40),'336123767','synthetic_review',100) IS NOT NULL THEN RAISE EXCEPTION 'Default-off cost gate bypass';END IF;
END$$;
RESET ROLE;
UPDATE hoopcheck_story_inspection.mux_test_config SET enabled=true,lifetime_max=1,max_us_cents=100;
SET ROLE hoopcheck_story_mux_test_admitter;
DO $$DECLARE l jsonb:=current_setting('fixture.mux_scan')::jsonb;a jsonb;BEGIN
 a:=hoopcheck_story_inspection.arm_mux_test_permit((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,l->>'video_sha256','1234567890',repeat('e',40),'336123767','synthetic_review',100);
 IF a->>'test_only' IS DISTINCT FROM 'true' OR a->>'max_assets' IS DISTINCT FROM '1' OR a->>'max_moderation_jobs' IS DISTINCT FROM '1' OR a->>'max_question_jobs' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Exact Story cost permit not created';END IF;
 PERFORM set_config('fixture.mux_permit',a::text,true);
 IF hoopcheck_story_inspection.arm_mux_test_permit((l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,l->>'video_sha256','1234567891',repeat('e',40),'336123767','second_review',100) IS NOT NULL THEN RAISE EXCEPTION 'Second budget accepted';END IF;
END$$;
RESET ROLE;
SET ROLE hoopcheck_story_mux_test_executor;
DO $$DECLARE l jsonb:=current_setting('fixture.mux_scan')::jsonb;a jsonb:=current_setting('fixture.mux_permit')::jsonb;k uuid:=(a->>'permit_id')::uuid;j uuid:=(l->>'job_id')::uuid;s uuid:=(l->>'scan_id')::uuid;f uuid:=(l->>'fence')::uuid;h text:=l->>'video_sha256';rev text:=repeat('e',40);BEGIN
 IF hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567891',rev,'336123767',100,'upload_create',NULL,NULL,NULL)
 OR hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567890',rev,'336123767',99,'upload_create',NULL,NULL,NULL)
 OR hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567890',rev,'336123767',100,'upload_transfer','synthetic_upload',NULL,NULL)
 THEN RAISE EXCEPTION 'Wrong run/cost/stage accepted';END IF;
 IF NOT hoopcheck_story_inspection.read_mux_test_media(k,j,s,f,h,'1234567890',rev,'336123767',100)
 OR hoopcheck_story_inspection.read_mux_test_media(k,j,s,f,h,'1234567891',rev,'336123767',100)
 OR hoopcheck_story_inspection.read_mux_test_media(k,j,s,f,repeat('9',64),'1234567890',rev,'336123767',100)
 OR hoopcheck_story_inspection.read_mux_test_media(k,j,s,f,h,'1234567890',rev,'336123767',99)
 THEN RAISE EXCEPTION 'Exact stage-zero media gate failed';END IF;
 IF NOT hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567890',rev,'336123767',100,'upload_create',NULL,NULL,NULL) THEN RAISE EXCEPTION 'Create burn failed';END IF;
 IF hoopcheck_story_inspection.read_mux_test_media(k,j,s,f,h,'1234567890',rev,'336123767',100) THEN RAISE EXCEPTION 'Read after provider burn accepted';END IF;
 IF hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567890',rev,'336123767',100,'upload_create',NULL,NULL,NULL) THEN RAISE EXCEPTION 'Create replay accepted';END IF;
 IF NOT hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567890',rev,'336123767',100,'upload_transfer','synthetic_upload',NULL,NULL) THEN RAISE EXCEPTION 'Transfer burn failed';END IF;
 IF hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567890',rev,'336123767',100,'moderation_create','foreign_upload','synthetic_asset',NULL) THEN RAISE EXCEPTION 'Foreign upload accepted';END IF;
 IF NOT hoopcheck_story_inspection.reserve_mux_test_mutation(k,j,s,f,h,'1234567890',rev,'336123767',100,'moderation_create','synthetic_upload','synthetic_asset',NULL) THEN RAISE EXCEPTION 'Moderation burn failed';END IF;
END$$;
RESET ROLE;
-- Prove independent stopping before the additional paid policy stage.
SET ROLE hoopcheck_story_mux_test_stopper;
DO $$DECLARE a jsonb:=current_setting('fixture.mux_permit')::jsonb;BEGIN
 IF NOT hoopcheck_story_inspection.stop_mux_test_permit((a->>'permit_id')::uuid,'1234567890',repeat('e',40)) THEN RAISE EXCEPTION 'Stop failed';END IF;
END$$;
RESET ROLE;
SET ROLE hoopcheck_story_mux_test_executor;
DO $$DECLARE l jsonb:=current_setting('fixture.mux_scan')::jsonb;a jsonb:=current_setting('fixture.mux_permit')::jsonb;BEGIN
 IF hoopcheck_story_inspection.reserve_mux_test_mutation((a->>'permit_id')::uuid,(l->>'job_id')::uuid,(l->>'scan_id')::uuid,(l->>'fence')::uuid,l->>'video_sha256','1234567890',repeat('e',40),'336123767',100,'policy_create','synthetic_upload','synthetic_asset','synthetic_moderation') THEN RAISE EXCEPTION 'Stopped permit accepted';END IF;
END$$;
RESET ROLE;
DO $$BEGIN
 IF (SELECT count(*) FROM hoopcheck_story_inspection.mux_test_burns)<>3 OR (SELECT stage FROM hoopcheck_story_inspection.mux_test_permits)<>3 OR (SELECT lifetime_used FROM hoopcheck_story_inspection.mux_test_config)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits WHERE stopped_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Stop lost burned history';END IF;
 IF EXISTS(SELECT FROM public.feed_posts f WHERE public.resolve_reviewed_story_video(f.id,f.video_url) IS NOT NULL) THEN RAISE EXCEPTION 'Permit bypassed publication';END IF;
END$$;
-- Synthetic fixture only: simulate an already-settled original runner using
-- a rollback-only clock fixture, never by changing actual Test permit times.
UPDATE hoopcheck_story_inspection.mux_test_permits SET created_at=now()-interval '4 minutes',expires_at=now()+interval '1 minute',stopped_at=now()-interval '2 minutes';
DO $$BEGIN
 IF has_function_privilege('service_role','hoopcheck_story_inspection.authorize_mux_cleanup(uuid,text,text,text,text,text,text,text,timestamptz)','EXECUTE')
 OR has_function_privilege('hoopcheck_story_mux_test_executor','hoopcheck_story_inspection.authorize_mux_cleanup(uuid,text,text,text,text,text,text,text,timestamptz)','EXECUTE')
 OR has_function_privilege('hoopcheck_story_mux_cleanup_executor','hoopcheck_story_inspection.authorize_mux_cleanup(uuid,text,text,text,text,text,text,text,timestamptz)','EXECUTE')
 OR has_table_privilege('hoopcheck_story_mux_cleanup_executor','hoopcheck_story_inspection.mux_cleanup_authorizations','UPDATE')
 OR EXISTS(SELECT FROM pg_roles WHERE rolname LIKE 'hoopcheck_story_mux_cleanup_%' AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole))
 THEN RAISE EXCEPTION 'Cleanup privilege bypass';END IF;
END$$;
SET ROLE hoopcheck_story_mux_cleanup_witness;
DO $$DECLARE a jsonb:=current_setting('fixture.mux_permit')::jsonb;BEGIN
 IF hoopcheck_story_inspection.authorize_mux_cleanup((a->>'permit_id')::uuid,'1234567890',repeat('e',40),'1234567892',repeat('f',40),'336123767','cleanup_review',repeat('a',64),now()-interval '2 minutes') IS NOT NULL
 THEN RAISE EXCEPTION 'Default-disabled cleanup bypass';END IF;
END$$;
RESET ROLE;
UPDATE hoopcheck_story_inspection.mux_cleanup_config SET enabled=true;
SET ROLE hoopcheck_story_mux_cleanup_witness;
DO $$DECLARE a jsonb:=current_setting('fixture.mux_permit')::jsonb;w uuid;k uuid:=(a->>'permit_id')::uuid;BEGIN
 IF hoopcheck_story_inspection.authorize_mux_cleanup(k,'wrong',repeat('e',40),'1234567892',repeat('f',40),'336123767','cleanup_review',repeat('a',64),now()-interval '2 minutes') IS NOT NULL
 OR hoopcheck_story_inspection.authorize_mux_cleanup(k,'1234567890',repeat('e',40),'1234567892',repeat('f',40),'336123767','cleanup_review',repeat('a',64),now()) IS NOT NULL
 OR hoopcheck_story_inspection.authorize_mux_cleanup(k,'1234567890',repeat('e',40),'1234567890',repeat('f',40),'336123767','cleanup_review',repeat('a',64),now()-interval '2 minutes') IS NOT NULL
 THEN RAISE EXCEPTION 'Incorrect or unsettled runner accepted';END IF;
 IF hoopcheck_story_inspection.read_mux_cleanup_candidate((a->>'job_id')::uuid,a->>'video_sha256','9999999999',repeat('e',40)) IS NOT NULL
 OR hoopcheck_story_inspection.read_mux_cleanup_candidate((a->>'job_id')::uuid,CASE WHEN a->>'video_sha256'=repeat('b',64) THEN repeat('c',64) ELSE repeat('b',64) END,'1234567890',repeat('e',40)) IS NOT NULL
 OR hoopcheck_story_inspection.read_mux_cleanup_candidate((a->>'job_id')::uuid,a->>'video_sha256','1234567890',repeat('e',40))->>'permit_id' IS DISTINCT FROM k::text
 THEN RAISE EXCEPTION 'Candidate identity gate';END IF;
 w:=hoopcheck_story_inspection.authorize_mux_cleanup(k,'1234567890',repeat('e',40),'1234567892',repeat('f',40),'336123767','cleanup_review',repeat('a',64),now()-interval '2 minutes');
 IF w IS NULL THEN RAISE EXCEPTION 'Exact witness denied';END IF;
 IF hoopcheck_story_inspection.read_mux_cleanup_candidate((a->>'job_id')::uuid,a->>'video_sha256','1234567890',repeat('e',40)) IS NOT NULL THEN RAISE EXCEPTION 'Already witnessed candidate exposed';END IF;
 PERFORM set_config('fixture.cleanup_witness',w::text,true);
 IF hoopcheck_story_inspection.authorize_mux_cleanup(k,'1234567890',repeat('e',40),'1234567893',repeat('f',40),'336123767','cleanup_review',repeat('a',64),now()-interval '2 minutes') IS NOT NULL THEN RAISE EXCEPTION 'Second witness accepted';END IF;
END$$;
RESET ROLE;
SET ROLE hoopcheck_story_mux_cleanup_executor;
DO $$DECLARE a jsonb:=current_setting('fixture.mux_permit')::jsonb;k uuid:=(a->>'permit_id')::uuid;w uuid:=current_setting('fixture.cleanup_witness')::uuid;l jsonb;BEGIN
 IF hoopcheck_story_inspection.read_mux_cleanup_witness(w,k,'1234567893',repeat('f',40),'336123767') IS NOT NULL THEN RAISE EXCEPTION 'Wrong run read accepted';END IF;
 l:=hoopcheck_story_inspection.read_mux_cleanup_witness(w,k,'1234567892',repeat('f',40),'336123767');
 IF l->>'inflight_settled' IS DISTINCT FROM 'true' OR l->>'asset_id' IS DISTINCT FROM 'synthetic_asset' THEN RAISE EXCEPTION 'Exact witness missing';END IF;
 IF hoopcheck_story_inspection.reserve_mux_cleanup(w,k,'1234567892',repeat('f',40),'336123767',(l->>'job_id')::uuid,(l->>'scan_id')::uuid,l->>'video_sha256','synthetic_upload','foreign_asset','delete_asset')
 OR hoopcheck_story_inspection.reserve_mux_cleanup(w,k,'1234567892',repeat('f',40),'336123767',(l->>'job_id')::uuid,(l->>'scan_id')::uuid,l->>'video_sha256','synthetic_upload','synthetic_asset','cancel_upload')
 THEN RAISE EXCEPTION 'Wrong cleanup target/action accepted';END IF;
 IF NOT hoopcheck_story_inspection.reserve_mux_cleanup(w,k,'1234567892',repeat('f',40),'336123767',(l->>'job_id')::uuid,(l->>'scan_id')::uuid,l->>'video_sha256','synthetic_upload','synthetic_asset','delete_asset') THEN RAISE EXCEPTION 'Exact cleanup reservation denied';END IF;
 IF hoopcheck_story_inspection.reserve_mux_cleanup(w,k,'1234567892',repeat('f',40),'336123767',(l->>'job_id')::uuid,(l->>'scan_id')::uuid,l->>'video_sha256','synthetic_upload','synthetic_asset','delete_asset') THEN RAISE EXCEPTION 'Cleanup replay accepted';END IF;
 IF hoopcheck_story_inspection.read_mux_cleanup_witness(w,k,'1234567892',repeat('f',40),'336123767') IS NULL THEN RAISE EXCEPTION 'Bound readback unavailable';END IF;
END$$;
RESET ROLE;
DO $$BEGIN
 IF (SELECT count(*) FROM hoopcheck_story_inspection.mux_cleanup_authorizations WHERE burned_at IS NOT NULL)<>1 OR (SELECT count(*) FROM hoopcheck_story_inspection.mux_test_burns)<>3 THEN RAISE EXCEPTION 'Cleanup history mismatch';END IF;
END$$;

ROLLBACK;
SELECT 'PASS isolated Story Mux cleanup witness, independent settlement, exact target and one-use burn';
SELECT 'PASS isolated Story Mux test permit, exact run and cost, stage replay denial, independent stop and no publication';

\ir ../candidates/hoop_story_mux_native_preflight_review_only.sql
-- The earlier fixtures deliberately turned technical/review switches on and
-- left synthetic jobs. Confirm the held proof reports that dirty test state,
-- then restore only the disposable fixture switches (not any actual DB).
BEGIN READ ONLY;
SET ROLE hoopcheck_story_mux_preflight;
DO $$DECLARE p jsonb;BEGIN
 p:=hoopcheck_story_inspection.read_story_mux_held_preflight();
 IF p->>'allOff' IS DISTINCT FROM 'false' OR p->>'noJobs' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Dirty Story fixture not held: %',p; END IF;
END$$;
RESET ROLE;
ROLLBACK;
UPDATE hoopcheck_story_inspection.config SET enabled=false;
UPDATE hoopcheck_story_inspection.transcode_config SET enabled=false;
UPDATE hoopcheck_story_inspection.review_config SET enabled=false;
BEGIN READ ONLY;
SET ROLE hoopcheck_story_mux_preflight;
DO $$DECLARE p jsonb;BEGIN
 p:=hoopcheck_story_inspection.read_story_mux_held_preflight();
 IF p->>'state' IS DISTINCT FROM 'story_mux_held_no_spend' OR p->>'noPermits' IS DISTINCT FROM 'true' OR p->>'noBurns' IS DISTINCT FROM 'true' OR p->>'noCleanupAuthorizations' IS DISTINCT FROM 'true' OR p->>'allOff' IS DISTINCT FROM 'true' OR p->>'rolesSafe' IS DISTINCT FROM 'true' OR p->>'privilegesSafe' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Read-only Story proof mismatch: %',p;END IF;
END$$;
RESET ROLE;
ROLLBACK;
BEGIN;
SET ROLE hoopcheck_story_mux_preflight;
DO $$BEGIN IF hoopcheck_story_inspection.read_story_mux_held_preflight() IS NOT NULL THEN RAISE EXCEPTION 'Read-write capability accepted'; END IF;END$$;
RESET ROLE;
ROLLBACK;
SELECT 'PASS isolated read-only Story protected capability';

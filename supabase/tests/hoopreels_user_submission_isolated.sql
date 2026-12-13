\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_reel_submission_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN RAISE EXCEPTION 'Only disposable Reel submission fixture permitted';END IF;
END $$;
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.owner',true),'')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT jsonb_build_object('role',current_setting('test.role',true))$$;
CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.paid',true)='true'$$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.active',true)='true'$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('test.mfa',true)='true'$$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,is_adult boolean,moderation_status text);
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text);
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid,request_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,next_step integer,fence uuid);
CREATE TABLE hoopcheck_deletion_private.worker_receipts(request_id uuid,step_number integer,receipt text,PRIMARY KEY(request_id,step_number));
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE r.id=p_request AND r.user_id=p_owner AND r.status='processing' AND w.fence=p_fence)
$f$;
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid,body text,created_at timestamptz,status text,expires_at timestamptz,shared_post_id uuid,post_kind text,video_url text);
CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,version text,updated_at timestamptz,metadata jsonb,archived_at timestamptz,is_delete_marker boolean);
INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
\ir ../candidates/hoopreels_user_submission_review_only.sql
\ir ../candidates/hoopreels_reviewed_media_worker_review_only.sql
\ir ../candidates/hoopreels_durable_publication_review_only.sql
\ir ../candidates/hoopreels_custom_covers_review_only.sql
\ir ../candidates/hoopreels_provider_cleanup_review_only.sql
\ir ../candidates/hoopreels_account_erasure_review_only.sql
CREATE FUNCTION public.fixture_id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
INSERT INTO public.profiles VALUES(public.fixture_id(1),'player',true,'normal'),(public.fixture_id(2),'player',true,'normal');
INSERT INTO public.feed_posts VALUES(public.fixture_id(11),public.fixture_id(1),'Fixture',now(),'approved',NULL,NULL,'post','hoopfeed-private-videos/'||public.fixture_id(1)||'/'||public.fixture_id(21)||'.mp4'),
 (public.fixture_id(12),public.fixture_id(2),'Other',now(),'approved',NULL,NULL,'post','hoopfeed-private-videos/'||public.fixture_id(2)||'/'||public.fixture_id(22)||'.mp4'),
 (public.fixture_id(13),public.fixture_id(1),'Story',now(),'approved',NULL,NULL,'story','hoopfeed-private-videos/'||public.fixture_id(1)||'/'||public.fixture_id(23)||'.mp4');
INSERT INTO storage.objects SELECT public.fixture_id(30+n),'hoopfeed-private-videos',split_part(video_url,'/',2)||'/'||split_part(video_url,'/',3),'v1',now(),'{"size":1024}',NULL,false FROM public.feed_posts CROSS JOIN LATERAL (SELECT CASE id WHEN public.fixture_id(11) THEN 1 WHEN public.fixture_id(12) THEN 2 ELSE 3 END n) q;
DO $$ BEGIN IF has_table_privilege('authenticated','hoopcheck_reel_submission_private.requests','SELECT') OR has_function_privilege('anon','public.reel_submission_execute(text,uuid,boolean)','EXECUTE') OR has_function_privilege('service_role','public.reel_submission_execute(text,uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Reel ACL regression';END IF;END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.owner',public.fixture_id(1)::text,true),set_config('test.role','authenticated',true),set_config('test.paid','true',true),set_config('test.active','true',true),set_config('test.mfa','true',true);
DO $$ BEGIN
 IF public.reel_submission_execute('list')<>'[]'::jsonb OR public.reel_submission_execute('get',public.fixture_id(11))<>'[]'::jsonb THEN RAISE EXCEPTION 'Held intake exposed eligible sources';END IF;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),true);RAISE EXCEPTION 'Hold bypassed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.submit_reel_with_cover(public.fixture_id(11),1000);RAISE EXCEPTION 'Cover submission bypassed intake hold';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.config SET enabled=true;
SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb;BEGIN
 r:=public.reel_submission_execute('list');
 IF jsonb_array_length(r)<>1 OR r->0->>'post_id'<>public.fixture_id(11)::text OR r->0->>'progress'<>'eligible' OR r::text LIKE '%hoopfeed-private-videos%' THEN RAISE EXCEPTION 'Source projection incorrect';END IF;
 IF public.reel_submission_execute('get',public.fixture_id(11)) IS DISTINCT FROM r OR public.reel_submission_execute('get',public.fixture_id(12))<>'[]'::jsonb OR public.reel_submission_execute('get',public.fixture_id(13))<>'[]'::jsonb THEN RAISE EXCEPTION 'Exact source scope mismatch';END IF;
 BEGIN PERFORM public.reel_submission_execute('get',public.fixture_id(11),true);RAISE EXCEPTION 'Consent on lookup accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(12),true);RAISE EXCEPTION 'Foreign submission allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(13),true);RAISE EXCEPTION 'Story submission allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),false);RAISE EXCEPTION 'Consent missing';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF public.reel_submission_execute('submit',public.fixture_id(11),true)->>'state'<>'pending_review' THEN RAISE EXCEPTION 'Submission failed';END IF;
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),true);RAISE EXCEPTION 'Duplicate accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.paid','false',true);
 IF public.reel_submission_execute('list')->0->>'state'<>'pending_review' OR public.reel_submission_execute('list')->0->>'progress'<>'awaiting_review' THEN RAISE EXCEPTION 'Expired member cannot find own request';END IF;
 IF public.reel_submission_execute('get',public.fixture_id(11))->0->>'state'<>'pending_review' THEN RAISE EXCEPTION 'Expired owner exact lookup lost';END IF;
 IF public.reel_submission_execute('withdraw',public.fixture_id(11))->>'state'<>'withdrawn' THEN RAISE EXCEPTION 'Withdrawal failed';END IF;
 IF public.reel_submission_execute('get',public.fixture_id(11))->0->>'state'<>'withdrawn' THEN RAISE EXCEPTION 'Exact withdrawal readback failed';END IF;
 PERFORM set_config('test.paid','true',true);
 BEGIN PERFORM public.reel_submission_execute('submit',public.fixture_id(11),true);RAISE EXCEPTION 'Withdrawn submission replayed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('test.active','false',true);
 BEGIN PERFORM public.reel_submission_execute('list');RAISE EXCEPTION 'Revoked session allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM hoopcheck_reel_submission_private.requests WHERE state='withdrawn' AND consent_version='reel-processing-v1' AND source_bytes=1024)<>1 THEN RAISE EXCEPTION 'Durable request missing';END IF;END $$;
-- Exercise the second eligible source independently, never a real provider.
INSERT INTO public.membership_authorizations VALUES(public.fixture_id(2),'pro','active','active',now()+interval '1 day');
SET LOCAL ROLE authenticated;
SELECT set_config('test.owner',public.fixture_id(2)::text,true),set_config('test.active','true',true),set_config('test.role','authenticated',true),set_config('test.paid','true',true);
DO $$ BEGIN
 BEGIN PERFORM public.submit_reel_with_cover(public.fixture_id(12),60000);RAISE EXCEPTION 'Invalid cover accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF public.submit_reel_with_cover(public.fixture_id(12),1200) IS DISTINCT FROM jsonb_build_object('post_id',public.fixture_id(12),'state','pending_review') THEN RAISE EXCEPTION 'Second source submission failed';END IF;
 BEGIN PERFORM public.submit_reel_with_cover(public.fixture_id(12),1400);RAISE EXCEPTION 'Duplicate cover submission accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT cover_ms FROM hoopcheck_reel_submission_private.requests WHERE post_id=public.fixture_id(12)) IS DISTINCT FROM 1200 OR (SELECT cover_ms FROM hoopcheck_reel_submission_private.requests WHERE post_id=public.fixture_id(11)) IS NOT NULL THEN RAISE EXCEPTION 'Cover persistence or legacy compatibility failed';END IF;
 IF has_function_privilege('anon','public.submit_reel_with_cover(uuid,integer)','EXECUTE') OR has_function_privilege('service_role','public.submit_reel_with_cover(uuid,integer)','EXECUTE') OR has_function_privilege('authenticated','public.read_durable_reel_catalog_with_covers()','EXECUTE') THEN RAISE EXCEPTION 'Cover ACL regression';END IF;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_reel_submission_private.approved_sources VALUES(public.fixture_id(12),repeat('a',64));
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.claim_reviewed_reel_work(uuid)','EXECUTE')
 OR has_function_privilege('anon','public.advance_reviewed_reel_work(uuid,uuid,text,text,text,text)','EXECUTE')
 OR has_table_privilege('service_role','hoopcheck_reel_submission_private.work','SELECT')
 THEN RAISE EXCEPTION 'Worker privilege regression';END IF;
END $$;
SET LOCAL ROLE service_role;
SELECT set_config('test.role','service_role',true);
DO $$ BEGIN IF public.claim_reviewed_reel_work(public.fixture_id(12)) IS NOT NULL THEN RAISE EXCEPTION 'Worker default hold bypassed';END IF;END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.config SET worker_enabled=true,lifetime_budget=1;
INSERT INTO public.profiles VALUES(public.fixture_id(3),'admin',true,'normal');
INSERT INTO public.admin_roles VALUES(public.fixture_id(3),'admin');
SET LOCAL ROLE service_role;
DO $$ DECLARE j jsonb; f uuid; p uuid:=public.fixture_id(12);BEGIN
 j:=public.claim_reviewed_reel_work(p);
 IF public.read_reviewed_reel_work(p) IS DISTINCT FROM j THEN RAISE EXCEPTION 'Pre-provider recovery did not preserve exact lease';END IF;
 IF j IS NULL OR j->>'approved_sha256'<>repeat('a',64) OR j->>'owner_id'<>public.fixture_id(2)::text THEN RAISE EXCEPTION 'Worker claim missing';END IF;
 f:=(j->>'fence')::uuid;
 IF public.claim_reviewed_reel_work(p) IS NOT NULL OR public.advance_reviewed_reel_work(p,gen_random_uuid(),'claimed','creating',repeat('a',64),NULL)
 OR public.advance_reviewed_reel_work(p,f,'claimed','creating',repeat('b',64),NULL)
 THEN RAISE EXCEPTION 'Duplicate or bad fence/digest accepted';END IF;
 IF NOT public.advance_reviewed_reel_work(p,f,'claimed','creating',repeat('a',64),NULL)
 OR NOT public.advance_reviewed_reel_work(p,f,'creating','issued','upload_fixture',NULL)
 THEN RAISE EXCEPTION 'Durable upload receipt failed';END IF;
 IF public.advance_reviewed_reel_work(p,f,'creating','issued','upload_other',NULL)
 THEN RAISE EXCEPTION 'Provider receipt replayed';END IF;
 IF NOT public.advance_reviewed_reel_work(p,f,'issued','transferring',NULL,NULL)
 OR NOT public.advance_reviewed_reel_work(p,f,'transferring','transferred',NULL,NULL)
 OR NOT public.advance_reviewed_reel_work(p,f,'transferred','moderation_creating','asset_fixture','playback_fixture')
 OR NOT public.advance_reviewed_reel_work(p,f,'moderation_creating','moderation_submitted','moderation_fixture',NULL)
 OR NOT public.advance_reviewed_reel_work(p,f,'moderation_submitted','human_review',NULL,NULL)
 THEN RAISE EXCEPTION 'Moderation phase chain failed';END IF;
 IF public.read_durable_reel_catalog()<>'[]'::jsonb OR public.read_durable_reel_catalog_with_covers()<>'[]'::jsonb THEN RAISE EXCEPTION 'Default publication hold failed';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('test.role','authenticated',true),set_config('test.owner',public.fixture_id(2)::text,true);
DO $$ DECLARE r jsonb;BEGIN
 r:=public.reel_submission_execute('list');
 IF jsonb_array_length(r)<>1 OR r->0->>'progress'<>'human_review' OR r::text ~ '(asset_fixture|playback_fixture|moderation_fixture|source_sha256)' THEN RAISE EXCEPTION 'Private owner progress incorrect';END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.config SET review_enabled=true,publication_enabled=false;
SET LOCAL ROLE authenticated;
SELECT set_config('test.role','authenticated',true);
DO $$ BEGIN
 BEGIN PERFORM public.review_reel_submission('queue');RAISE EXCEPTION 'Creator accessed reviewer queue';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('test.owner',public.fixture_id(3)::text,true);
DO $$ DECLARE q jsonb; f uuid; sha text; a text; p uuid:=public.fixture_id(12);BEGIN
 q:=public.review_reel_submission('queue');
 IF jsonb_array_length(q)<>1 OR q->0->>'decision'<>'pending' THEN RAISE EXCEPTION 'Review queue failed';END IF;
 f:=(q->0->>'fence')::uuid;sha:=q->0->>'source_sha256';a:=q->0->>'asset_id';
 BEGIN PERFORM public.review_reel_submission('approve',p,f,sha,a,true,false,true);RAISE EXCEPTION 'Incomplete review accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN PERFORM public.review_reel_submission('approve',p,f,repeat('b',64),a,true,true,true);RAISE EXCEPTION 'Wrong digest approved';EXCEPTION WHEN serialization_failure THEN NULL;END;
 IF public.review_reel_submission('approve',p,f,sha,a,true,true,true)->>'decision'<>'approved' THEN RAISE EXCEPTION 'Approval failed';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('test.role','authenticated',true),set_config('test.owner',public.fixture_id(2)::text,true);
DO $$ BEGIN IF public.reel_submission_execute('list')->0->>'progress'<>'approved_held' THEN RAISE EXCEPTION 'Held approval mislabeled';END IF;END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.config SET publication_enabled=true;
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF public.reel_submission_execute('list')->0->>'progress'<>'publication_eligible' THEN RAISE EXCEPTION 'Publication eligibility missing';END IF;END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('test.role','service_role',true);
DO $$ BEGIN
 IF jsonb_array_length(public.read_durable_reel_catalog())<>1 OR public.read_durable_reel_catalog()->0->>'postId'<>public.fixture_id(12)::text THEN RAISE EXCEPTION 'Approved manifest unavailable';END IF;
 IF jsonb_array_length(public.read_durable_reel_catalog_with_covers())<>1 OR public.read_durable_reel_catalog_with_covers()->0->>'coverMs'<>'1200' OR ((public.read_durable_reel_catalog_with_covers()->0) - 'coverMs'::text) IS DISTINCT FROM public.read_durable_reel_catalog()->0 THEN RAISE EXCEPTION 'Cover manifest changed approved-source boundary';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('test.owner',public.fixture_id(2)::text,true);
SELECT set_config('test.role','authenticated',true);
DO $$ BEGIN
 IF public.reel_submission_execute('withdraw',public.fixture_id(12))->>'state'<>'withdrawn' THEN RAISE EXCEPTION 'Worker withdrawal failed';END IF;
 IF public.reel_submission_execute('list')->0->>'progress'<>'withdrawn' THEN RAISE EXCEPTION 'Withdrawn owner progress missing';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('test.role','service_role',true);
DO $$ BEGIN
 IF public.read_reviewed_reel_work(public.fixture_id(12)) IS NOT NULL OR public.read_durable_reel_catalog()<>'[]'::jsonb
 OR public.read_durable_reel_catalog_with_covers()<>'[]'::jsonb
 OR public.advance_reviewed_reel_work(public.fixture_id(12),gen_random_uuid(),'human_review','creating',NULL,NULL)
 THEN RAISE EXCEPTION 'Withdrawn source allowed';END IF;
END $$;
RESET ROLE;
DO $$ DECLARE f uuid;BEGIN
 SELECT fence INTO f FROM hoopcheck_reel_submission_private.work WHERE post_id=public.fixture_id(12);
 PERFORM set_config('test.role','service_role',true);
 IF public.advance_reviewed_reel_work(public.fixture_id(12),f,'issued','transferring',NULL,NULL)
 THEN RAISE EXCEPTION 'Correct fence bypassed withdrawal';END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE state='human_review' AND upload_id='upload_fixture')
 THEN RAISE EXCEPTION 'Reconciliation evidence lost';END IF;
END $$;
SET LOCAL ROLE service_role;
SELECT set_config('test.role','service_role',true);
DO $$ BEGIN IF public.claim_reel_provider_cleanup(public.fixture_id(12)) IS NOT NULL THEN RAISE EXCEPTION 'Cleanup default hold bypassed';END IF;END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.config SET cleanup_enabled=true;
INSERT INTO public.account_deletion_requests VALUES(public.fixture_id(41),public.fixture_id(2),'processing');
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fixture_id(2),public.fixture_id(41));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fixture_id(41),'fixture-v1',7,public.fixture_id(42));
SET LOCAL ROLE service_role;
DO $$ BEGIN
 BEGIN PERFORM public.prepare_approved_deletion_reels(public.fixture_id(41),public.fixture_id(2),public.fixture_id(42));RAISE EXCEPTION 'Unapproved erasure allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.reel_erasure_approvals VALUES(public.fixture_id(41),'fixture-v1',true,false);
SET LOCAL ROLE service_role;
DO $$ BEGIN IF public.prepare_approved_deletion_reels(public.fixture_id(41),public.fixture_id(2),public.fixture_id(42))->>'provider_cleanup_required'<>'true' THEN RAISE EXCEPTION 'Pending provider work not detected';END IF;END $$;
RESET ROLE;
DO $$ BEGIN
 BEGIN INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(41),7,'fake');RAISE EXCEPTION 'Unconfirmed provider media checkpoint allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.claim_reel_provider_cleanup(uuid)','EXECUTE') OR has_table_privilege('service_role','hoopcheck_reel_submission_private.cleanup','SELECT') THEN RAISE EXCEPTION 'Cleanup privileges leaked';END IF;
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE j jsonb; f uuid; p uuid:=public.fixture_id(12);BEGIN
 j:=public.claim_reel_provider_cleanup(p);
 IF j IS NULL OR j->>'reason'<>'withdrawn' OR j->>'asset_id'<>'asset_fixture' THEN RAISE EXCEPTION 'Withdrawal cleanup unavailable';END IF;
 f:=(j->>'fence')::uuid;
 IF public.claim_reel_provider_cleanup(p) IS NOT NULL OR public.confirm_reel_provider_cleanup(p,gen_random_uuid()) THEN RAISE EXCEPTION 'Cleanup duplicate or fence bypass';END IF;
 IF NOT public.confirm_reel_provider_cleanup(p,f) THEN RAISE EXCEPTION 'Cleanup confirmation failed';END IF;
 IF public.confirm_reel_provider_cleanup(p,f) THEN RAISE EXCEPTION 'Cleanup confirmation replayed';END IF;
END $$;
RESET ROLE;
DO $$ BEGIN IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.cleanup WHERE state='confirmed' AND confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Cleanup evidence missing';END IF;END $$;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(41),7,'fixture_media_verified');
UPDATE hoopcheck_deletion_private.worker_state SET next_step=8 WHERE request_id=public.fixture_id(41);
DO $$ BEGIN
 BEGIN INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(41),8,'fake');RAISE EXCEPTION 'Unconfirmed relational checkpoint allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SET LOCAL ROLE service_role;
DO $$ BEGIN
 BEGIN PERFORM public.scrub_approved_deletion_reels(public.fixture_id(41),public.fixture_id(2),public.fixture_id(42));RAISE EXCEPTION 'Retention hold bypassed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_approvals SET provider_retention_cleared=true WHERE request_id=public.fixture_id(41);
SET LOCAL ROLE service_role;
DO $$ BEGIN
 IF public.scrub_approved_deletion_reels(public.fixture_id(41),public.fixture_id(2),public.fixture_id(42))->>'removed_jobs'<>'1' THEN RAISE EXCEPTION 'Erasure failed';END IF;
 IF public.scrub_approved_deletion_reels(public.fixture_id(41),public.fixture_id(2),public.fixture_id(42))->>'removed_jobs'<>'1' THEN RAISE EXCEPTION 'Erasure receipt failed';END IF;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(41),8,'fixture_data_verified');
DO $$ BEGIN
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.work WHERE owner_id=public.fixture_id(2))
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(2))
 OR (SELECT lifetime_used FROM hoopcheck_reel_submission_private.config)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=public.fixture_id(1))
 OR NOT EXISTS(SELECT FROM public.feed_posts WHERE id=public.fixture_id(12))
 THEN RAISE EXCEPTION 'Erasure scope or budget changed';END IF;
END $$;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('hoopcheck_reel_submission_private') IS NOT NULL OR to_regprocedure('public.reel_submission_execute(text,uuid,boolean)') IS NOT NULL OR to_regprocedure('public.submit_reel_with_cover(uuid,integer)') IS NOT NULL OR to_regprocedure('public.read_durable_reel_catalog_with_covers()') IS NOT NULL THEN RAISE EXCEPTION 'Rollback failed';END IF;END $$;

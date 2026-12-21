-- Execute only on a newly created disconnected disposable PostgreSQL database.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF to_regnamespace('storage') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL OR EXISTS(SELECT FROM pg_tables WHERE schemaname='public') THEN RAISE EXCEPTION 'Not a clean synthetic fixture'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid NOT NULL,status text NOT NULL);
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean,versioning_status text);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,version text,archived_at timestamptz,is_delete_marker boolean,is_versioned boolean);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid,post_kind text,shared_post_id uuid,image_url text,image_urls jsonb,video_url text);
CREATE TABLE public.fan_feed_posts(id uuid PRIMARY KEY,image_url text,video_url text);
CREATE TABLE public.team_fanfeed_posts(id uuid PRIMARY KEY,image_url text);
-- Candidate is included verbatim, but the wrapper invokes it after stripping
-- its BEGIN/COMMIT (rather than allowing a nested commit to escape the fixture).
\i /tmp/hoopfeed-withdrawal/stripped.sql
DO $t$
DECLARE owner constant uuid:='11111111-2222-4333-8444-555555555551'; pid constant uuid:='11111111-2222-4333-8444-555555555552';
 photo constant text:='hoopfeed-private-images/11111111-2222-4333-8444-555555555551/11111111-2222-4333-8444-555555555553.jpg';
 video constant text:='hoopfeed-private-videos/11111111-2222-4333-8444-555555555551/11111111-2222-4333-8444-555555555554.mp4';
 legacy constant text:='feed-images/11111111-2222-4333-8444-555555555551/11111111-2222-4333-8444-555555555555.jpg';
 foreign_ref constant text:='hoopfeed-private-images/11111111-2222-4333-8444-555555555556/11111111-2222-4333-8444-555555555555.jpg';
 objectid constant uuid:='11111111-2222-4333-8444-555555555570';
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.config WHERE capture_enabled OR worker_enabled) THEN RAISE EXCEPTION 'not default disabled'; END IF;
 INSERT INTO public.feed_posts VALUES(pid,owner,'discussion',NULL,photo,jsonb_build_array(photo),video);
 DELETE FROM public.feed_posts WHERE id=pid;
 IF (SELECT count(*) FROM hoopcheck_feed_media_cleanup.objects)<>0 THEN RAISE EXCEPTION 'off capture wrote'; END IF;
 UPDATE hoopcheck_feed_media_cleanup.config SET capture_enabled=true WHERE singleton;
 INSERT INTO public.feed_posts VALUES(pid,owner,'story',NULL,photo,'[]',NULL);
 DELETE FROM public.feed_posts WHERE id=pid;
 INSERT INTO public.feed_posts VALUES(pid,owner,'discussion',gen_random_uuid(),photo,'[]',video);
 DELETE FROM public.feed_posts WHERE id=pid;
 INSERT INTO public.feed_posts VALUES(pid,owner,NULL,NULL,photo,'[]',NULL);
 DELETE FROM public.feed_posts WHERE id=pid;
 IF (SELECT count(*) FROM hoopcheck_feed_media_cleanup.objects)<>0 THEN RAISE EXCEPTION 'story, reshare or null kind captured'; END IF;
 INSERT INTO storage.buckets VALUES('hoopfeed-private-images',false,'DISABLED'),('hoopfeed-private-videos',false,'DISABLED');
 INSERT INTO storage.objects VALUES(objectid,'hoopfeed-private-images',substring(photo from length('hoopfeed-private-images/')+1),'synthetic-v1',NULL,false,false);
 -- Deliberately retain a shared reference to the photo; reference guard must detect it.
 INSERT INTO public.fan_feed_posts VALUES(gen_random_uuid(),photo,NULL);
 INSERT INTO public.feed_posts VALUES(pid,owner,'discussion',NULL,photo,jsonb_build_array(photo,legacy,foreign_ref),video);
 DELETE FROM public.feed_posts WHERE id=pid;
 IF (SELECT count(*) FROM hoopcheck_feed_media_cleanup.objects)<>2 THEN RAISE EXCEPTION 'not exact dedup'; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects WHERE reference=photo AND state='captured' AND object_id=objectid AND object_version='synthetic-v1') THEN RAISE EXCEPTION 'exact identity missing'; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects WHERE reference=video AND state='held' AND object_id IS NULL AND object_version IS NULL) THEN RAISE EXCEPTION 'missing object not held'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects WHERE not_before<captured_at+interval '3 hours') THEN RAISE EXCEPTION 'token grace omitted'; END IF;
 BEGIN
  INSERT INTO public.feed_posts VALUES(gen_random_uuid(),owner,'discussion',NULL,photo,'[]',NULL);
  RAISE EXCEPTION 'retired photo was attachable';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  INSERT INTO public.team_fanfeed_posts VALUES(gen_random_uuid(),photo);
  RAISE EXCEPTION 'retired path was attachable by other feed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF NOT hoopcheck_feed_media_cleanup.referenced(photo) OR hoopcheck_feed_media_cleanup.referenced(video) THEN RAISE EXCEPTION 'reference inventory incorrect'; END IF;
 IF has_schema_privilege('authenticated','hoopcheck_feed_media_cleanup','USAGE') OR has_table_privilege('authenticated','hoopcheck_feed_media_cleanup.objects','SELECT') OR has_function_privilege('authenticated','hoopcheck_feed_media_cleanup.capture_deleted()','EXECUTE') OR has_function_privilege('service_role','hoopcheck_feed_media_cleanup.capture_deleted()','EXECUTE') THEN RAISE EXCEPTION 'privilege leak'; END IF;
 IF (SELECT count(*) FROM storage.objects)<>1 THEN RAISE EXCEPTION 'journal mutated Storage'; END IF;
END $t$;
-- Exercise durable broker; no provider/network calls and only synthetic catalog rows.
DO $t$
DECLARE
 owner constant uuid:='11111111-2222-4333-8444-555555555551';
 photo constant text:='hoopfeed-private-images/11111111-2222-4333-8444-555555555551/11111111-2222-4333-8444-555555555553.jpg';
 draft constant text:='hoopfeed-private-videos/11111111-2222-4333-8444-555555555551/11111111-2222-4333-8444-555555555560.mp4';
 active_draft constant text:='hoopfeed-private-videos/11111111-2222-4333-8444-555555555551/11111111-2222-4333-8444-555555555561.mp4';
 objectid constant uuid:='11111111-2222-4333-8444-555555555570';
 draft_id constant uuid:='11111111-2222-4333-8444-555555555571';
 req uuid:=gen_random_uuid(); claim jsonb; fence uuid; re_fence uuid; draft_fence uuid; fn text;
BEGIN
 FOREACH fn IN ARRAY ARRAY['queue_draft(uuid,text)','claim()','check(text,uuid)','issue(text,uuid)','settle(text,uuid)','erasure_ready(uuid)','erasure_finalize(uuid)'] LOOP
   fn:='public.hoopfeed_media_cleanup_'||fn;
   IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE') OR NOT has_function_privilege('service_role',fn,'EXECUTE') THEN RAISE EXCEPTION 'wrong broker ACL %',fn; END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 BEGIN
  PERFORM public.hoopfeed_media_cleanup_claim();
  RAISE EXCEPTION 'wrong JWT role accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 UPDATE hoopcheck_feed_media_cleanup.config SET capture_enabled=false WHERE singleton;
 IF public.hoopfeed_media_cleanup_queue_draft(owner,draft)->>'state' IS DISTINCT FROM 'disabled' OR public.hoopfeed_media_cleanup_claim() IS NOT NULL THEN RAISE EXCEPTION 'off broker wrote'; END IF;
 UPDATE hoopcheck_feed_media_cleanup.config SET capture_enabled=true WHERE singleton;
 IF public.hoopfeed_media_cleanup_claim() IS NOT NULL THEN RAISE EXCEPTION 'capture-only broker claimed'; END IF;
 UPDATE hoopcheck_feed_media_cleanup.config SET worker_enabled=true WHERE singleton;
 IF public.hoopfeed_media_cleanup_claim() IS NOT NULL THEN RAISE EXCEPTION 'grace bypass'; END IF;
 UPDATE hoopcheck_feed_media_cleanup.objects SET captured_at=clock_timestamp()-interval '5 hours',not_before=clock_timestamp()-interval '1 hour' WHERE reference=photo;
 IF public.hoopfeed_media_cleanup_claim() IS NOT NULL THEN RAISE EXCEPTION 'shared reference claim bypass'; END IF;
 DELETE FROM public.fan_feed_posts WHERE image_url=photo;
 claim:=public.hoopfeed_media_cleanup_claim(); fence:=(claim->>'fence')::uuid;
 IF claim->>'reference' IS DISTINCT FROM photo OR claim->>'objectId' IS DISTINCT FROM objectid::text OR claim->>'version' IS DISTINCT FROM 'synthetic-v1' OR claim->>'state' IS DISTINCT FROM 'claimed' OR fence IS NULL THEN RAISE EXCEPTION 'exact claim failed %',claim; END IF;
 IF public.hoopfeed_media_cleanup_claim() IS NOT NULL OR public.hoopfeed_media_cleanup_issue(photo,gen_random_uuid()) THEN RAISE EXCEPTION 'lease or fence bypass'; END IF;
 IF public.hoopfeed_media_cleanup_check(photo,fence)->>'catalogState' IS DISTINCT FROM 'present' THEN RAISE EXCEPTION 'exact check failed'; END IF;
 BEGIN
  UPDATE storage.objects SET version='different' WHERE id=objectid;
  RAISE EXCEPTION 'withdrawn storage write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 -- Exercise the check under inconsistent historical evidence, without changing Storage.
 UPDATE hoopcheck_feed_media_cleanup.objects SET object_version='different' WHERE reference=photo;
 IF public.hoopfeed_media_cleanup_check(photo,fence)->>'catalogState' IS DISTINCT FROM 'unknown' OR public.hoopfeed_media_cleanup_issue(photo,fence) THEN RAISE EXCEPTION 'version mismatch not denied'; END IF;
 UPDATE hoopcheck_feed_media_cleanup.objects SET object_version='synthetic-v1' WHERE reference=photo;
 INSERT INTO storage.objects VALUES(draft_id,'hoopfeed-private-videos',substring(draft from length('hoopfeed-private-videos/')+1),'synthetic-v2',NULL,false,false);
 INSERT INTO public.fan_feed_posts VALUES(gen_random_uuid(),NULL,draft);
 IF public.hoopfeed_media_cleanup_queue_draft(owner,draft)->>'state' IS DISTINCT FROM 'referenced' THEN RAISE EXCEPTION 'shared draft queued'; END IF;
 DELETE FROM public.fan_feed_posts WHERE video_url=draft;
 IF public.hoopfeed_media_cleanup_queue_draft(owner,draft)->>'state' IS DISTINCT FROM 'queued' THEN RAISE EXCEPTION 'draft enqueue failed'; END IF;
 IF public.hoopfeed_media_cleanup_queue_draft(owner,draft)->>'state' IS DISTINCT FROM 'already_queued' THEN RAISE EXCEPTION 'draft enqueue idempotency failed'; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects WHERE reference=draft AND source='draft' AND post_id IS NULL AND object_id=draft_id AND object_version='synthetic-v2') THEN RAISE EXCEPTION 'draft identity missing'; END IF;
 BEGIN
  PERFORM public.hoopfeed_media_cleanup_queue_draft(gen_random_uuid(),draft);
  RAISE EXCEPTION 'foreign draft accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  INSERT INTO public.feed_posts VALUES(gen_random_uuid(),owner,'discussion',NULL,NULL,'[]',draft);
  RAISE EXCEPTION 'retired draft re-attached';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 UPDATE hoopcheck_feed_media_cleanup.objects SET captured_at=clock_timestamp()-interval '5 hours',not_before=clock_timestamp()-interval '1 hour' WHERE reference=draft;
 claim:=public.hoopfeed_media_cleanup_claim(); draft_fence:=(claim->>'fence')::uuid;
 IF claim->>'reference' IS DISTINCT FROM draft OR claim->>'version' IS DISTINCT FROM 'synthetic-v2' OR claim->>'state' IS DISTINCT FROM 'claimed' OR draft_fence IS NULL THEN RAISE EXCEPTION 'draft exact claim failed'; END IF;
 IF NOT public.hoopfeed_media_cleanup_issue(photo,fence) THEN RAISE EXCEPTION 'one-use issue failed'; END IF;
 IF public.hoopfeed_media_cleanup_issue(photo,fence) OR public.hoopfeed_media_cleanup_settle(photo,fence) THEN RAISE EXCEPTION 'repeat issue or absence fence failed'; END IF;
 INSERT INTO auth.users VALUES(owner);
 INSERT INTO public.account_deletion_requests VALUES(req,owner,'pending');
 IF public.hoopfeed_media_cleanup_erasure_ready(owner) OR public.hoopfeed_media_cleanup_claim() IS NOT NULL OR public.hoopfeed_media_cleanup_queue_draft(owner,active_draft)->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'active erasure did not exclude new work'; END IF;
 IF public.hoopfeed_media_cleanup_issue(draft,draft_fence) OR public.hoopfeed_media_cleanup_check(draft,draft_fence)->>'ok' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'claimed draft did not yield to active erasure'; END IF;
 UPDATE hoopcheck_feed_media_cleanup.objects SET lease_until=clock_timestamp()-interval '1 second' WHERE reference=draft;
 IF public.hoopfeed_media_cleanup_claim() IS NOT NULL THEN RAISE EXCEPTION 'expired claimed draft recovered during active erasure'; END IF;
 UPDATE hoopcheck_feed_media_cleanup.objects SET lease_until=clock_timestamp()-interval '1 second' WHERE reference=photo;
 claim:=public.hoopfeed_media_cleanup_claim(); re_fence:=(claim->>'fence')::uuid;
 IF claim->>'reference' IS DISTINCT FROM photo OR claim->>'state' IS DISTINCT FROM 'issued' OR re_fence IS NULL OR re_fence=fence THEN RAISE EXCEPTION 'issued reconciliation failed'; END IF;
 IF public.hoopfeed_media_cleanup_issue(photo,re_fence) OR public.hoopfeed_media_cleanup_settle(photo,fence) THEN RAISE EXCEPTION 'reissue or old fence accepted'; END IF;
 -- Simulates already-proven provider removal, not a SQL provider delete implementation.
 DELETE FROM storage.objects WHERE id=objectid;
 IF NOT public.hoopfeed_media_cleanup_settle(photo,re_fence) THEN RAISE EXCEPTION 'settlement on absent catalog failed'; END IF;
 IF public.hoopfeed_media_cleanup_settle(photo,re_fence) OR NOT public.hoopfeed_media_cleanup_erasure_ready(owner) OR public.hoopfeed_media_cleanup_claim() IS NOT NULL THEN RAISE EXCEPTION 'confirmed duplicate or erasure exclusion failed'; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects AS obj WHERE obj.reference=photo AND obj.state='confirmed' AND obj.fence IS NULL AND obj.confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'confirmed state missing'; END IF;
 UPDATE public.account_deletion_requests SET status='processing' WHERE id=req;
 IF public.hoopfeed_media_cleanup_erasure_finalize(owner) THEN RAISE EXCEPTION 'auth guard bypass'; END IF;
 DELETE FROM auth.users WHERE id=owner;
 IF public.hoopfeed_media_cleanup_erasure_finalize(owner) THEN RAISE EXCEPTION 'remaining catalog guard bypass'; END IF;
 DELETE FROM storage.objects WHERE id=draft_id;
 IF NOT public.hoopfeed_media_cleanup_erasure_finalize(owner) THEN RAISE EXCEPTION 'erasure final journal cleanup failed'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects WHERE owner_id=owner) THEN RAISE EXCEPTION 'erasure journal residual'; END IF;
END $t$;
-- Exercise real ACL denial in addition to claims-level denial above.
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.hoopfeed_media_cleanup_claim(); RAISE EXCEPTION 'anon claim granted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.hoopfeed_media_cleanup_claim(); RAISE EXCEPTION 'authenticated broker grant';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SELECT public.hoopfeed_media_cleanup_claim() IS NULL AS no_residual_eligible_objects;
RESET ROLE;
SELECT 'synthetic_withdrawal_journal_and_broker_verified' AS result;
DO $check$ BEGIN
 IF NOT hoopcheck_feed_media_cleanup.armed() THEN RAISE EXCEPTION 'worker failed to arm with the active guard'; END IF;
 ALTER TABLE storage.objects DISABLE TRIGGER feed_media_guard_storage_write;
 IF hoopcheck_feed_media_cleanup.armed() THEN RAISE EXCEPTION 'worker armed without storage write guard'; END IF;
 ALTER TABLE storage.objects ENABLE TRIGGER feed_media_guard_storage_write;
END $check$;
ROLLBACK;

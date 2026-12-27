-- REVIEW ONLY. Separate exact five-hook registration after dark install
-- and approved isolated managed-provider proof. This file always ROLLBACKs.
-- Even with flags off, these triggers change live write-path locking.
BEGIN;SET LOCAL search_path='';SET LOCAL lock_timeout='4s';SET LOCAL statement_timeout='20s';
LOCK TABLE public.feed_posts,public.fan_feed_posts,public.team_fanfeed_posts,storage.objects,storage.buckets IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT count(*) FROM hoopcheck_feed_media_cleanup.config WHERE singleton AND NOT capture_enabled AND NOT worker_enabled)<>1
 OR to_regclass('hoopcheck_deletion_private.worker_state') IS NULL OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM pg_trigger WHERE tgname IN('feed_media_guard_storage_write','feed_media_capture_deleted','feed_media_guard_attachment','fan_feed_media_guard_attachment','team_fanfeed_media_guard_attachment','feed_media_signed_guard_fixture_20261221'))
 OR hoopcheck_feed_media_cleanup.hooks_intact() IS DISTINCT FROM false
 OR EXISTS(SELECT FROM (VALUES
 ('hoopcheck_feed_media_cleanup.references_of(jsonb)','a2485e8c7b3652a5140b9f5a9906f2b5',false,false),
 ('hoopcheck_feed_media_cleanup.ordinary_owned_ref(text,uuid)','d3f0f3144b4ea8a6b8e00c9d081d9583',false,false),
 ('hoopcheck_feed_media_cleanup.capture_deleted()','d166272ac3273d253455c4b11ac9d2ff',true,false),
 ('hoopcheck_feed_media_cleanup.guard_new_attachment()','b31e30499f45b72f752da751cc2014ee',true,false),
 ('hoopcheck_feed_media_cleanup.referenced(text)','cc7d0201cb73b445e2d02d1bf4069a28',false,false),
 ('hoopcheck_feed_media_cleanup.require_service()','e7102cba923443a65cd691aca1943818',false,false),
 ('hoopcheck_feed_media_cleanup.erasure_active(uuid)','4e7dbd6dae2122402b75f3255abda76a',false,false),
 ('hoopcheck_feed_media_cleanup.catalog_state(hoopcheck_feed_media_cleanup.objects)','d3b9533db6a6cd86bf409024d4e004d3',false,false),
 ('hoopcheck_feed_media_cleanup.guard_storage_write()','2714daea30aab6824c10126ad3b14291',true,false),
 ('hoopcheck_feed_media_cleanup.hooks_intact()','952e362fdf572d05366ddc2e36c6f37f',false,false),
 ('hoopcheck_feed_media_cleanup.capture_ready()','64cf4fa90456a0fd64754d524f6a2110',false,false),
 ('hoopcheck_feed_media_cleanup.armed()','c1f20a3d87c8611b99c81d3ab437f674',false,false),
 ('hoopcheck_feed_media_cleanup.lock_object(text,uuid)','a19531f8e43148f01370f61a0d02b124',false,false),
 ('hoopcheck_feed_media_cleanup.safe_scope(hoopcheck_feed_media_cleanup.objects)','53626ba589f32872b704a468c352f1fe',false,false),
 ('public.hoopfeed_media_cleanup_queue_draft(uuid,text)','737aedf864ed74df524b09fbddce74aa',true,true),
 ('public.hoopfeed_media_cleanup_claim()','12de504508545211528f1e305745c22f',true,true),
 ('public.hoopfeed_media_cleanup_check(text,uuid)','428384252fdde2f7db2fd3d6ae1c0934',true,true),
 ('public.hoopfeed_media_cleanup_issue(text,uuid)','278140d1b090b55e4e49256d1fdf1b5f',true,true),
 ('public.hoopfeed_media_cleanup_settle(text,uuid)','1ffc150e8fd2745ff608c33a78b50f52',true,true),
 ('public.hoopfeed_media_cleanup_erasure_ready(uuid)','69c62b8ff7e79ebe8be667306e369e01',true,true),
 ('public.hoopfeed_media_cleanup_erasure_finalize(uuid)','d3ce02ad19039dabe400b49259b5acfd',true,true)
 ) e(sig,body_md5,definer,service_execute)
 WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(e.sig) AND md5(p.prosrc)=e.body_md5 AND p.prosecdef=e.definer
 AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""']::text[]
 AND p.proacl=CASE WHEN e.service_execute THEN ARRAY['postgres=X/postgres'::aclitem,'service_role=X/postgres'::aclitem] ELSE ARRAY['postgres=X/postgres'::aclitem] END))
 THEN RAISE EXCEPTION 'Exact dark journal/isolated fixture or D5 boundary unavailable';END IF;
END $guard$;
CREATE TRIGGER feed_media_guard_storage_write BEFORE INSERT OR UPDATE ON storage.objects
FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_storage_write();
CREATE TRIGGER feed_media_capture_deleted AFTER DELETE ON public.feed_posts
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.capture_deleted();
CREATE TRIGGER feed_media_guard_attachment BEFORE INSERT OR UPDATE OF image_url,image_urls,video_url ON public.feed_posts
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment();
CREATE TRIGGER fan_feed_media_guard_attachment BEFORE INSERT OR UPDATE OF image_url,video_url ON public.fan_feed_posts
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment();
CREATE TRIGGER team_fanfeed_media_guard_attachment BEFORE INSERT OR UPDATE OF image_url ON public.team_fanfeed_posts
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment();
DO $after$ BEGIN
 IF hoopcheck_feed_media_cleanup.hooks_intact() IS DISTINCT FROM true OR hoopcheck_feed_media_cleanup.capture_ready() IS DISTINCT FROM false OR hoopcheck_feed_media_cleanup.armed() IS DISTINCT FROM false OR (SELECT count(*) FROM hoopcheck_feed_media_cleanup.config WHERE singleton AND NOT capture_enabled AND NOT worker_enabled)<>1
 THEN RAISE EXCEPTION 'Exact five-hook registration held';END IF;
END $after$;
ROLLBACK;

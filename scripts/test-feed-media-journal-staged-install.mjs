import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??'@electric-sql/pglite');
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),owner='11111111-1111-4111-8111-111111111111',req='22222222-2222-4222-8222-222222222222',post='33333333-3333-4333-8333-333333333333',obj='44444444-4444-4444-8444-444444444444',name=owner+'/55555555-5555-4555-8555-555555555555.jpg',ref='hoopfeed-private-images/'+name;
test('journal dark split and exact all-five hook registration guard fail closed for drift',async()=>{
 const db=new PGlite(),exec=s=>db.exec(s),rows=async(s,a=[]) =>(await db.query(s,a)).rows,one=async(s,a=[]) =>(await rows(s,a))[0]?.r;
 try{
 await exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
 CREATE SCHEMA hoopcheck_deletion_private;CREATE TABLE hoopcheck_deletion_private.worker_state(lease_until timestamptz);
 CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid NOT NULL,status text NOT NULL);
 CREATE SCHEMA storage;CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean,versioning_status text);
 CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,version text,archived_at timestamptz,is_delete_marker boolean,is_versioned boolean);
 CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid,post_kind text,shared_post_id uuid,image_url text,image_urls jsonb,video_url text);
 CREATE TABLE public.fan_feed_posts(id uuid PRIMARY KEY,image_url text,video_url text);
 CREATE TABLE public.team_fanfeed_posts(id uuid PRIMARY KEY,image_url text);
 ALTER TABLE public.feed_posts ENABLE ROW LEVEL SECURITY;ALTER TABLE public.fan_feed_posts ENABLE ROW LEVEL SECURITY;ALTER TABLE public.team_fanfeed_posts ENABLE ROW LEVEL SECURITY;ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
 INSERT INTO storage.buckets VALUES('hoopfeed-private-images',false,'DISABLED'),('hoopfeed-private-videos',false,'DISABLED');`);
 const dark=read('../supabase/candidates/hoopfeed_media_withdrawal_journal_dark_install_review_only.sql'),registration=read('../supabase/candidates/hoopfeed_media_withdrawal_journal_trigger_registration_review_only.sql');
 assert.match(dark,/ROLLBACK;\s*$/);assert.match(registration,/ROLLBACK;\s*$/);
 await exec(dark);assert.equal(await one("SELECT to_regnamespace('hoopcheck_feed_media_cleanup') IS NULL r"),true);
 await exec(dark.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.hooks_intact() r"),false);
 assert.equal(await one("SELECT count(*)::int r FROM pg_trigger WHERE tgname IN('feed_media_guard_storage_write','feed_media_capture_deleted','feed_media_guard_attachment','fan_feed_media_guard_attachment','team_fanfeed_media_guard_attachment')"),0);
 await rows("INSERT INTO public.account_deletion_requests VALUES($1,$2,'processing')",[req,owner]);
 await exec("SET request.jwt.claims='{\"role\":\"service_role\"}';UPDATE hoopcheck_feed_media_cleanup.config SET capture_enabled=true,worker_enabled=true");
 assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);
 assert.equal(await one("SELECT public.hoopfeed_media_cleanup_claim() r"),null);
 assert.equal(await one("SELECT public.hoopfeed_media_cleanup_erasure_ready($1) r",[owner]),false);
 assert.equal(await one("SELECT public.hoopfeed_media_cleanup_erasure_finalize($1) r",[owner]),false);
 assert.equal((await one("SELECT public.hoopfeed_media_cleanup_queue_draft($1,$2) r",[owner,'hoopfeed-private-videos/'+owner+'/55555555-5555-4555-8555-555555555555.mp4'])).state,'held');
 await exec('UPDATE hoopcheck_feed_media_cleanup.config SET capture_enabled=false,worker_enabled=false');
 await exec("INSERT INTO hoopcheck_deletion_private.worker_state VALUES(now()+interval '1 minute')");
 await assert.rejects(exec(registration.replace(/ROLLBACK;\s*$/,'COMMIT;')),/boundary unavailable/);await exec('ROLLBACK');await exec('DELETE FROM hoopcheck_deletion_private.worker_state');
 await exec(registration);assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.hooks_intact() r"),false);
 await exec(registration.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.hooks_intact() r"),true);assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);
 await exec('UPDATE hoopcheck_feed_media_cleanup.config SET capture_enabled=true');
 assert.equal(await one("SELECT public.hoopfeed_media_cleanup_erasure_ready($1) r",[owner]),true);assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);
 await exec('UPDATE hoopcheck_feed_media_cleanup.config SET worker_enabled=true');assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),true);
 for(const [rel,trigger] of [['storage.objects','feed_media_guard_storage_write'],['public.feed_posts','feed_media_capture_deleted'],['public.feed_posts','feed_media_guard_attachment'],['public.fan_feed_posts','fan_feed_media_guard_attachment'],['public.team_fanfeed_posts','team_fanfeed_media_guard_attachment']]){
  await exec('ALTER TABLE '+rel+' DISABLE TRIGGER '+trigger);assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.hooks_intact() r"),false);assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);assert.equal(await one("SELECT public.hoopfeed_media_cleanup_erasure_ready($1) r",[owner]),false);assert.equal(await one("SELECT public.hoopfeed_media_cleanup_claim() r"),null);await exec('ALTER TABLE '+rel+' ENABLE TRIGGER '+trigger);
 }
 await exec('GRANT EXECUTE ON FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment() TO service_role');assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);await exec('REVOKE EXECUTE ON FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment() FROM service_role');
 await exec('CREATE TRIGGER fixture_duplicate BEFORE INSERT ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment()');assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);await exec('DROP TRIGGER fixture_duplicate ON public.feed_posts');
 await exec('DROP TRIGGER fan_feed_media_guard_attachment ON public.fan_feed_posts;CREATE TRIGGER fan_feed_media_guard_attachment BEFORE INSERT OR UPDATE OF image_url ON public.fan_feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment()');assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);await exec('DROP TRIGGER fan_feed_media_guard_attachment ON public.fan_feed_posts;CREATE TRIGGER fan_feed_media_guard_attachment BEFORE INSERT OR UPDATE OF image_url,video_url ON public.fan_feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment()');
 await exec("UPDATE storage.buckets SET versioning_status='ENABLED' WHERE id='hoopfeed-private-images'");assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),false);await exec("UPDATE storage.buckets SET versioning_status='DISABLED' WHERE id='hoopfeed-private-images'");assert.equal(await one("SELECT hoopcheck_feed_media_cleanup.armed() r"),true);
 // Ordinary synthetic positive path remains exact-capture and one-use; no provider, real row, or hosted operation.
 await exec('DELETE FROM public.account_deletion_requests');await rows("INSERT INTO storage.objects VALUES($1,'hoopfeed-private-images',$2,'fixture-v1',NULL,false,false)",[obj,name]);
 await rows("INSERT INTO public.feed_posts VALUES($1,$2,'discussion',NULL,$3,'[]',NULL)",[post,owner,ref]);await rows('DELETE FROM public.feed_posts WHERE id=$1',[post]);
 assert.equal(await one("SELECT count(*)::int r FROM hoopcheck_feed_media_cleanup.objects WHERE reference=$1 AND state='captured' AND object_id=$2 AND object_version='fixture-v1'",[ref,obj]),1);
 await rows("UPDATE hoopcheck_feed_media_cleanup.objects SET captured_at=now()-interval '4 hours',not_before=now()-interval '1 hour' WHERE reference=$1",[ref]);const claim=await one("SELECT public.hoopfeed_media_cleanup_claim() r");assert.equal(claim.reference,ref);
 assert.equal(await one("SELECT public.hoopfeed_media_cleanup_issue($1,$2) r",[ref,claim.fence]),true);assert.equal(await one("SELECT public.hoopfeed_media_cleanup_issue($1,$2) r",[ref,claim.fence]),false);
 await assert.rejects(rows("UPDATE storage.objects SET version='late' WHERE id=$1",[obj]),/no longer writable/);
 assert.equal(await one("SELECT public.hoopfeed_media_cleanup_settle($1,$2) r",[ref,claim.fence]),false);
 // Model independent provider absence, never execute this against a hosted Storage catalog.
 await rows('DELETE FROM storage.objects WHERE id=$1',[obj]);assert.equal(await one("SELECT public.hoopfeed_media_cleanup_settle($1,$2) r",[ref,claim.fence]),true);
 }finally{await db.close();}
});

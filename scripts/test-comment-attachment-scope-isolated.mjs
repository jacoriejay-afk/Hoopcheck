import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {exerciseInlineAttachment} from "./comment-attachment-inline-fixture.mjs";

const nativeModule=process.env.HOOPCHECK_DISPOSABLE_PG_MODULE;
const {PGlite}=nativeModule?{}:await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const {Client}=nativeModule?((await import(nativeModule)).default??{}):{};
async function fixtureDb(name="comment-attachment-controller"){
 if(!nativeModule)return new PGlite();
 // Dedicated job container only. Never take a URI, host, user or password
 // from the environment; no production database can be targeted.
 const client=new Client({host:"127.0.0.1",port:55437,user:"postgres",password:"fixture",database:"comment_journal_fixture",application_name:name});
 await client.connect();
 const check=await client.query("select current_database() as name");
 if(check.rows[0]?.name!=="comment_journal_fixture"){await client.end();throw Error("Unexpected fixture database");}
 return {query:(sql,values)=>client.query(sql,values),exec:sql=>client.query(sql),close:()=>client.end()};
}
const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");

test("comment attachment exact access, durable journal, erasure fencing and rollback in disposable Postgres",async()=>{
 const db=await fixtureDb();
 try{
  // Synthetic auth helpers only. Install the exact existing Checks migration
  // and the candidate; never clone production data or connect to production.
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA hoopcheck_security; CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY,version uuid,bucket_id text,name text,metadata jsonb,UNIQUE(bucket_id,name));
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO authenticated;
    GRANT SELECT,INSERT ON storage.objects TO authenticated;
    CREATE POLICY legacy_permissive ON storage.objects TO authenticated USING(true) WITH CHECK(true);
    CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
    CREATE TABLE auth.users(id uuid PRIMARY KEY, role text, banned_until timestamptz,email_confirmed_at timestamptz);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY, user_id uuid, not_after timestamptz);
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $jwt$SELECT jsonb_build_object('session_id',current_setting('fixture.session',true))$jwt$;
    GRANT USAGE ON SCHEMA auth,private,hoopcheck_security TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.actor',true),'')::uuid$$;
    CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='yes'$$;
    CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.mfa',true)='yes'$$;
    CREATE FUNCTION private.post16_account_interaction_allowed(other uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT other IS NOT NULL AND other::text IS DISTINCT FROM current_setting('fixture.blocked',true)$$;
    CREATE TABLE public.profiles(id uuid primary key,moderation_status text,is_adult boolean,account_type text);
    CREATE TABLE public.fixture_membership_authorizations(user_id uuid,plan text,status text,current_period_end timestamptz,access_status text);
    CREATE VIEW public.membership_authorizations WITH(security_invoker=true) AS SELECT * FROM public.fixture_membership_authorizations;
    GRANT SELECT ON public.membership_authorizations TO authenticated;
    CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $feed$
      SELECT EXISTS(SELECT 1 FROM public.membership_authorizations m WHERE m.user_id=auth.uid() AND m.plan IN ('pro','premium')
         AND m.status='active' AND m.access_status='active' AND (m.current_period_end IS NULL OR m.current_period_end>now())) $feed$;
    CREATE TABLE public.feed_posts(id uuid primary key,author_id uuid,status text,expires_at timestamptz,post_kind text not null default 'discussion');
    CREATE TABLE public.feed_post_comments(id uuid primary key default gen_random_uuid(),post_id uuid,author_id uuid,parent_id uuid,body text,created_at timestamptz);
    CREATE TABLE public.feed_post_archives(user_id uuid,post_id uuid);
    CREATE TABLE public.hoop_group_posts(id uuid primary key,channel_id uuid,author_id uuid,reply_to_id uuid,was_reply boolean,moderation_status text,body text,created_at timestamptz);
    CREATE TABLE public.team_fan_group_posts(id uuid primary key,author_id uuid,status text);
    CREATE TABLE public.team_fan_group_comments(id uuid primary key,post_id uuid,author_id uuid,body text,created_at timestamptz);
    CREATE TABLE public.fan_feed_posts(id uuid primary key,author_id uuid);
    CREATE TABLE public.fan_feed_comments(id uuid primary key,post_id uuid,author_id uuid,body text,created_at timestamptz);
    CREATE FUNCTION public.can_view_fan_feed_post(id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.viewer',true)='yes'$$;
    DO $body$ DECLARE t text; BEGIN
     FOREACH t IN ARRAY ARRAY['profiles','fixture_membership_authorizations','feed_posts','feed_post_comments','feed_post_archives','hoop_group_posts','team_fan_group_posts','team_fan_group_comments','fan_feed_posts','fan_feed_comments'] LOOP
         EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
         EXECUTE pg_catalog.format('GRANT SELECT ON public.%I TO authenticated',t);
         EXECUTE pg_catalog.format('CREATE POLICY ordinary_viewer ON public.%I TO authenticated USING (current_setting(''fixture.viewer'',true)=''yes'')',t);
     END LOOP;
    END $body$;
    ALTER TABLE public.feed_post_comments FORCE ROW LEVEL SECURITY;
    CREATE POLICY exact_comment_visibility ON public.feed_post_comments AS RESTRICTIVE FOR SELECT TO authenticated
      USING(id::text IS DISTINCT FROM current_setting('fixture.hidden_comment',true));
    INSERT INTO auth.users VALUES ('${u(1)}','authenticated',NULL,now());
    INSERT INTO auth.sessions VALUES ('${u(21)}','${u(1)}',NULL),('${u(22)}','${u(1)}',NULL);
    INSERT INTO profiles VALUES ('${u(1)}','normal',true,'player'),('${u(2)}','normal',true,'fan'),('${u(3)}','normal',true,'player'),('${u(4)}','normal',true,'coach');
    INSERT INTO fixture_membership_authorizations VALUES ('${u(1)}','premium','active',NULL,'active');
    INSERT INTO feed_posts VALUES ('${u(5)}','${u(3)}','approved',NULL,'discussion'),
       ('${u(6)}','${u(3)}','approved',NULL,'discussion'),('${u(7)}','${u(3)}','pending',NULL,'discussion'),
       ('${u(8)}','${u(3)}','approved',now()-interval '1 min','discussion'),
       ('${u(9)}','${u(3)}','approved',now()+interval '1 min','story');
    INSERT INTO feed_post_comments VALUES ('${u(10)}','${u(5)}','${u(4)}',NULL,'exact parent',now()),('${u(11)}','${u(6)}','${u(3)}',NULL,'different parent',now());
  `);
  await db.exec(read("supabase/migrations/20261217090030_standard_comment_checks_and_exact_links.sql"));
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_target_review_only.sql"));
  const exec=(sql,values)=>db.query(sql,values).then(result=>result.rows);
  const setting=(name,value)=>exec("select set_config($1,$2,false)",[name,value]);
  const target=(post,parent)=>exec("select public.hoopfeed_comment_attachment_target($1,$2) allowed",[post==null?null:u(post),parent==null?null:u(parent)]).then(x=>x[0].allowed);
  const signature="public.hoopfeed_comment_attachment_target(uuid,uuid)";
  const privilege=(role)=>exec("select has_function_privilege($1,$2,'execute') allowed",[role,signature]).then(x=>x[0].allowed);
  assert.equal(await privilege("authenticated"),true);
  for(const role of ["anon","service_role"])assert.equal(await privilege(role),false);
  await db.exec("SET ROLE authenticated; SET fixture.viewer='yes'; SET fixture.active='yes'; SET fixture.mfa='yes';");
  await setting("fixture.actor",u(1));
  assert.equal(await target(5,null),true);
  assert.equal(await target(5,10),true);
  for(const [post,parent] of [[null,null],[5,11],[5,12],[6,10],[7,null],[8,null],[9,null]])assert.equal(await target(post,parent),false);
  for(const [key,value,restore] of [["fixture.viewer","no","yes"],["fixture.mfa","no","yes"],["fixture.active","no","yes"],
   ["fixture.actor",u(2),u(1)],["fixture.blocked",u(3),""],["fixture.blocked",u(4),""],["fixture.hidden_comment",u(10),""]]){
     await setting(key,value);assert.equal(await target(5,10),false,key);await setting(key,restore);
  }
  await db.exec(`RESET ROLE; INSERT INTO public.feed_post_archives VALUES ('${u(1)}','${u(5)}'); SET ROLE authenticated;`);
  assert.equal(await target(5,null),false);
  assert.equal(await target(5,10),false);
  await db.exec("RESET ROLE; DELETE FROM public.feed_post_archives; SET ROLE authenticated;");
  assert.equal(await target(5,10),true);
  // Journal candidate remains off immediately after install.
  await db.exec("RESET ROLE;");
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_journal_review_only.sql"));
  const h="a".repeat(64),media="b".repeat(64),other="c".repeat(64);
  const admit=(request,atPost=5,atParent=10,hash=h)=>exec("select * from public.hoopfeed_comment_attachment_admit($1,$2,$3,$4)",[u(request),u(atPost),atParent===null?null:u(atParent),hash]).then(x=>x[0]);
  const claim=(a,proof=90,hash=media)=>exec("select * from public.hoopfeed_comment_attachment_claim_review($1,$2,$3,$4,$5,$6)",[u(1),a,h,hash,"image/jpeg",u(proof)]).then(x=>x[0]);
  const record=(a,obj,version="storage-v1")=>exec("select public.hoopfeed_comment_attachment_record_storage($1,$2,$3,$4,$5) ok",[u(1),a,obj,media,version]).then(x=>x[0].ok);
  const seal=a=>exec("select public.hoopfeed_comment_attachment_seal_receipt($1) ok",[a]).then(x=>x[0].ok);
  const abandon=(a,obj,version="storage-v1",fence=91)=>exec("select public.hoopfeed_comment_attachment_abandon($1,$2,$3,$4,$5,$6) lease",[u(1),a,obj,media,version,u(fence)]).then(x=>x[0].lease);
  const settle=(a,lease,proof=92,version="storage-v1")=>exec("select public.hoopfeed_comment_attachment_settle_cleanup($1,$2,$3,$4,$5) ok",[u(1),a,lease,version,u(proof)]).then(x=>x[0].ok);
  await setting("fixture.session",u(21));
  if(process.env.HOOPCHECK_COMMENT_INLINE_BASELINE_ONLY==="true"){
   await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_inline_baseline_review_only.sql"));
   assert.equal((await exec("select count(*)::int n from storage.buckets where id='hoopfeed-private-comment-media'"))[0].n,0);
   await assert.rejects(db.exec("UPDATE hoopcheck_comment_attachment_private.policy SET lifecycle_accepted=true"));
   await db.exec("UPDATE hoopcheck_comment_attachment_private.policy SET enabled=true;");
   await exerciseInlineAttachment({db,exec,read,setting,admit,claim,u,h});
   if(process.env.HOOPCHECK_DISPOSABLE_POSTGREST_BINARY){
    assert.ok(nativeModule);
    const {exerciseSignedInlineTransport}=await import("./comment-attachment-inline-postgrest-fixture.mjs");
    await exerciseSignedInlineTransport({binary:process.env.HOOPCHECK_DISPOSABLE_POSTGREST_BINARY,db,exec,u});
   }
   assert.equal((await exec("select count(*)::int n from storage.buckets where id='hoopfeed-private-comment-media'"))[0].n,0);
   return;
  }
  await db.exec("SET ROLE authenticated;");
  assert.equal((await admit(23)).outcome,"denied","installed journal remains disabled");
  await assert.rejects(exec("select * from hoopcheck_comment_attachment_private.journal"));
  await assert.rejects(claim(u(23)));
  await db.exec("RESET ROLE; UPDATE hoopcheck_comment_attachment_private.policy SET enabled=true; SET ROLE authenticated;");
  assert.equal((await admit(23,6)).outcome,"denied","cross-post parent cannot gain admission");
  let dupe;
  if(nativeModule){
   const contenders=await Promise.all([fixtureDb("comment-attachment-race"),fixtureDb("comment-attachment-race")]);
   let released=false,attempts=[];
   try{
    for(const x of contenders){
     await x.exec("SET ROLE authenticated; SET fixture.viewer='yes'; SET fixture.active='yes'; SET fixture.mfa='yes';");
     await x.query("select set_config('fixture.actor',$1,false),set_config('fixture.session',$2,false)",[u(1),u(21)]);
    }
    await db.exec("RESET ROLE; BEGIN;");
    await exec("select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended($1,17001))",[u(1)]);
    attempts=contenders.map(async c=>c.query("select * from public.hoopfeed_comment_attachment_admit($1,$2,$3,$4)",[u(23),u(5),u(10),h]));
    // Prove two independent transactions are actually blocked on the shared
    // lock before releasing it, not just queued to a single JS connection.
    let blocked=0;
    for(let i=0;i<80;i++){
     await exec("select pg_stat_clear_snapshot()");
     blocked=(await exec("select count(*)::int n from pg_stat_activity where application_name='comment-attachment-race' and wait_event='advisory'"))[0].n;
     if(blocked===2)break;
     await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.equal(blocked,2,"expected two real PostgreSQL lock waiters");
    await db.exec("COMMIT;");
    released=true;
    dupe=(await Promise.all(attempts)).map(result=>result.rows[0]);
   }finally{
    if(!released)await db.exec("ROLLBACK;");
    await Promise.allSettled(attempts);
    await Promise.all(contenders.map(c=>c.close()));
    await db.exec("SET ROLE authenticated;");
   }
  }else{
   // The in-memory backend checks duplicate behavior but serializes client calls.
   dupe=await Promise.all([admit(23),admit(23)]);
  }
  assert.deepEqual(dupe.map(item=>item.outcome).sort(),["admitted","existing"]);
  const a=dupe[0].admission_id;
  assert.equal(dupe[1].admission_id,a);
  assert.equal((await admit(23,5,10,other)).outcome,"conflict");
  await setting("fixture.session",u(22));
  assert.equal((await admit(23)).outcome,"conflict","other session cannot replay the receipt");
  await setting("fixture.session",u(21));
  assert.equal(await seal(a),false,"no moderation/storage acknowledgement cannot seal");
  await db.exec("RESET ROLE; SET ROLE service_role;");
  await assert.rejects(seal(a));
  const staged=await claim(a);
  assert.equal(staged.outcome,"claimed");
  assert.equal((await claim(a)).object_id,staged.object_id);
  assert.equal((await claim(a,90,other)).outcome,"conflict");
  assert.equal(await record(a,u(24)),false);
  assert.equal(await record(a,staged.object_id),true);
  assert.equal(await record(a,staged.object_id,"different-version"),false);

  await db.exec("RESET ROLE; SET ROLE authenticated;");
  await setting("fixture.mfa","no");assert.equal(await seal(a),false);
  await setting("fixture.mfa","yes");
  await setting("fixture.blocked",u(4));assert.equal(await seal(a),false);
  await setting("fixture.blocked","");
  assert.equal(await seal(a),true);
  assert.equal(await seal(a),true,"seal is idempotent and writes no comment");
  const b=(await admit(24)).admission_id;
  for(let i=25;i<=30;i++)assert.equal((await admit(i)).outcome,"admitted");
  assert.equal((await admit(31)).outcome,"limited");

  await db.exec("RESET ROLE; SET ROLE service_role;");
  assert.equal((await claim(b)).outcome,"conflict","moderation proof is single-use");
  const abandoned=await claim(b,93);
  assert.equal(await abandon(a,staged.object_id),null,"sealed receipt cannot enter generic cleanup");
  assert.equal(await abandon(b,abandoned.object_id),null,"no abandonment of active in-flight object");
  await db.exec("RESET ROLE;");
  await exec("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES ($1)",[u(1)]);
  await db.exec("SET ROLE service_role;");
  assert.equal(await record(b,abandoned.object_id),false,"erasure freeze fences further storage receipts");
  assert.equal((await claim(b,93)).outcome,"denied");
  const lease=await abandon(b,abandoned.object_id);
  assert.ok(lease);
  assert.equal(await abandon(b,abandoned.object_id),lease);
  assert.equal(await abandon(b,abandoned.object_id,"storage-v1",94),null,"a different fence cannot steal cleanup lease");
  assert.equal(await settle(b,u(95)),false);
  assert.equal(await settle(b,lease,92,"wrong-version"),false);
  assert.equal(await settle(b,lease),true);
  assert.equal(await settle(b,lease),true);
  assert.equal(await settle(b,lease,96),false);
  await db.exec("RESET ROLE; SET ROLE authenticated;");
  assert.equal(await seal(a),false,"a previously sealed receipt does not bypass erasure freeze");
  assert.equal((await admit(33)).outcome,"denied");
  await db.exec("RESET ROLE;");
  assert.equal((await exec("select count(*)::int n from public.feed_post_comments"))[0].n,2,"journal never publishes anything");
  // Atomic publication boundary: use a durable private object identity in the
  // fixture, not real bytes or any network storage provider.
  await db.exec("RESET ROLE;");
  await exec("delete from hoopcheck_deletion_private.frozen_accounts where owner_id=$1",[u(1)]);
  await db.exec("update hoopcheck_comment_attachment_private.journal set created_at=statement_timestamp()-interval '2 hours';");
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_publication_review_only.sql"));
  await exerciseInlineAttachment({db,exec,read,setting,admit,claim,u,h});
  if(process.env.HOOPCHECK_DISPOSABLE_POSTGREST_BINARY){
   assert.ok(nativeModule,"signed HTTP verification requires a real disposable database");
   const {exerciseSignedInlineTransport}=await import("./comment-attachment-inline-postgrest-fixture.mjs");
   await exerciseSignedInlineTransport({binary:process.env.HOOPCHECK_DISPOSABLE_POSTGREST_BINARY,db,exec,u});
  }
  await db.exec("update hoopcheck_comment_attachment_private.journal set created_at=statement_timestamp()-interval '2 hours';");
  const publish=(a,text="Great pass.")=>exec("select public.hoopfeed_comment_attachment_publish($1,$2,$3,$4,$5) id",[a,u(5),u(10),h,text]).then(x=>x[0].id);
  const presence=(p,ids)=>exec("select * from public.hoopfeed_comment_attachment_presence($1,$2)",[u(p),ids]);
  const locator=(p,c)=>exec("select * from public.hoopfeed_comment_attachment_committed_locator($1,$2)",[u(p),c]);
  const textSha=(await exec("select encode(sha256(convert_to('Great pass.','UTF8')),'hex') sha"))[0].sha;
  await db.exec("SET ROLE service_role;");
  assert.equal((await exec("select public.hoopfeed_comment_attachment_ready() yes"))[0].yes,false);
  await db.exec("RESET ROLE; SET ROLE authenticated;");
  const next=(await admit(39)).admission_id;
  await db.exec("RESET ROLE; SET ROLE service_role;");
  const claimed=await claim(next,98);
  assert.equal((await exec("select public.hoopfeed_comment_attachment_record_text($1,$2,$3,$4) ok",[u(1),next,u(98),textSha]))[0].ok,false);
  await db.exec("RESET ROLE; update hoopcheck_comment_attachment_private.policy set lifecycle_accepted=true; SET ROLE service_role;");
  const bind=(sha=textSha)=>exec("select public.hoopfeed_comment_attachment_record_text($1,$2,$3,$4) ok",[u(1),next,u(98),sha]).then(x=>x[0].ok);
  assert.equal(await bind(),true);
  assert.equal(await bind(other),false);
  const stagedKey=u(1)+"/comments/"+claimed.object_id+".jpg";
  const providerVersion=u(80)+":"+u(81);
  await db.exec("RESET ROLE;");
  await exec("insert into storage.objects values ($1,$2,'hoopfeed-private-comment-media',$3,$4)",[u(80),u(81),stagedKey,{mimetype:"image/jpeg",size:24}]);
  await db.exec("SET ROLE authenticated;");
  assert.equal((await exec("select name from storage.objects")).length,0,"restrictive storage policy defeats prior broad permission");
  assert.equal(await publish(next),null,"only an acknowledged stored object can publish");
  await db.exec("RESET ROLE; SET ROLE service_role;");
  assert.equal(await record(next,claimed.object_id,providerVersion),true);
  await db.exec("RESET ROLE; SET ROLE authenticated;");
  assert.equal(await publish(next,"Forged text."),null);
  await setting("fixture.blocked",u(4));assert.equal(await publish(next),null);
  await setting("fixture.blocked","");
  const published=await publish(next);
  assert.ok(published);
  assert.equal(await publish(next),published,"retry must not duplicate a comment after lost response");
  assert.equal((await presence(5,[published]))[0].comment_id,published);
  assert.equal((await presence(6,[published])).length,0);
  await assert.rejects(locator(5,published));
  await db.exec("RESET ROLE; SET ROLE service_role;");
  assert.equal((await locator(5,published))[0].storage_version,providerVersion);
  assert.equal(await abandon(next,claimed.object_id,providerVersion),null);
  await db.exec("RESET ROLE;");
  assert.equal((await exec("select count(*)::int n from public.feed_post_comments"))[0].n,3);
  await exec("insert into hoopcheck_deletion_private.frozen_accounts values ($1)",[u(1)]);
  await db.exec("SET ROLE authenticated;");
  assert.equal((await presence(5,[published])).length,0);
  await db.exec("RESET ROLE; SET ROLE service_role;");
  assert.equal((await locator(5,published)).length,0);
  await db.exec("RESET ROLE;");
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_publication_rollback_review_only.sql"));
  assert.equal((await exec("select count(*)::int n from public.feed_post_comments"))[0].n,3,"rollback preserves published receipt and original records");
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_journal_rollback_review_only.sql"));
  assert.deepEqual(await exec("select stage from hoopcheck_comment_attachment_private.journal where admission_id in ($1,$2) order by stage",[a,b]),[{stage:"removed"},{stage:"sealed"}]);
  await db.exec("SET ROLE authenticated;");
  await assert.rejects(admit(34)); await assert.rejects(seal(a));
  await db.exec("RESET ROLE; SET ROLE service_role;");
  await assert.rejects(claim(b,93)); await assert.rejects(record(b,abandoned.object_id));
  assert.equal(await settle(b,lease),true,"rollback leaves proven cleanup reconciliation available");
  await db.exec("RESET ROLE; SET ROLE authenticated;");
  // The candidate rollback must preserve existing exact links and content.
  await db.exec("RESET ROLE;");
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_target_rollback_review_only.sql"));
  const removed=await exec("select to_regprocedure($1)::text gone",[signature]);
  assert.equal(removed[0].gone,null);
  await db.exec("SET ROLE authenticated;");
  const rows=await exec("select * from public.hoopfeed_exact_comment($1,$2)",[u(5),u(10)]);
  assert.equal(rows[0].body,"exact parent");
 }finally{await db.close();}
});

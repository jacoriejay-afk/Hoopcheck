const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??'@electric-sql/pglite');
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const u=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
try{
 await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA hoopcheck_security;
 GRANT USAGE ON SCHEMA auth,private,hoopcheck_security TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.actor',true),'')::uuid$$;
 CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='yes'$$;
 CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.mfa',true)='yes'$$;
 CREATE FUNCTION private.post16_account_interaction_allowed(other uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT other IS NOT NULL AND other::text IS DISTINCT FROM current_setting('fixture.blocked',true)$$;
 CREATE TABLE public.profiles(id uuid primary key,moderation_status text,is_adult boolean,account_type text);
 CREATE TABLE public.fixture_membership_authorizations(user_id uuid,plan text,status text,current_period_end timestamptz,access_status text);
 CREATE VIEW public.membership_authorizations WITH(security_invoker=true) AS SELECT * FROM public.fixture_membership_authorizations;
 GRANT SELECT ON public.membership_authorizations TO authenticated;
 CREATE TABLE public.feed_posts(id uuid primary key,author_id uuid,status text,expires_at timestamptz);
 CREATE TABLE public.feed_post_comments(id uuid primary key,post_id uuid,author_id uuid,parent_id uuid,body text,created_at timestamptz);
 CREATE TABLE public.feed_post_archives(user_id uuid,post_id uuid);
 CREATE TABLE public.hoop_group_posts(id uuid primary key,channel_id uuid,author_id uuid,reply_to_id uuid,was_reply boolean,moderation_status text,body text,created_at timestamptz);
 CREATE TABLE public.team_fan_group_posts(id uuid primary key,author_id uuid,status text);
 CREATE TABLE public.team_fan_group_comments(id uuid primary key,post_id uuid,author_id uuid,body text,created_at timestamptz);
 CREATE TABLE public.fan_feed_posts(id uuid primary key,author_id uuid);
 CREATE TABLE public.fan_feed_comments(id uuid primary key,post_id uuid,author_id uuid,body text,created_at timestamptz);
 CREATE FUNCTION public.can_view_fan_feed_post(id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.viewer',true)='yes'$$;
 DO $body$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','fixture_membership_authorizations','feed_posts','feed_post_comments','feed_post_archives','hoop_group_posts','team_fan_group_posts','team_fan_group_comments','fan_feed_posts','fan_feed_comments'] LOOP
 EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
 EXECUTE pg_catalog.format('GRANT SELECT ON public.%I TO authenticated', t);
 EXECUTE pg_catalog.format('CREATE POLICY ordinary_viewer ON public.%I TO authenticated USING (current_setting(''fixture.viewer'',true)=''yes'')',t);
 END LOOP; END $body$;
 INSERT INTO profiles VALUES ('${u(1)}','normal',true,'player'),('${u(2)}','normal',true,'fan'),('${u(3)}','normal',true,'player');
 INSERT INTO fixture_membership_authorizations VALUES ('${u(1)}','premium','active',NULL,'premium');
 INSERT INTO feed_posts VALUES ('${u(5)}','${u(3)}','approved',NULL),('${u(6)}','${u(3)}','approved',NULL);
 INSERT INTO feed_post_comments VALUES ('${u(7)}','${u(5)}','${u(3)}',NULL,'feed',now());
 INSERT INTO hoop_group_posts VALUES ('${u(8)}','${u(10)}','${u(3)}',NULL,false,'approved','root',now()),('${u(9)}','${u(10)}','${u(3)}','${u(8)}',true,'approved','reply',now()),('${u(11)}','${u(20)}','${u(3)}','${u(8)}',true,'approved','wrong channel',now());
 INSERT INTO team_fan_group_posts VALUES ('${u(12)}','${u(3)}','published');
 INSERT INTO team_fan_group_comments VALUES ('${u(13)}','${u(12)}','${u(3)}','club',now());
 INSERT INTO fan_feed_posts VALUES ('${u(14)}','${u(3)}');
 INSERT INTO fan_feed_comments VALUES ('${u(15)}','${u(14)}','${u(3)}','fan',now());`);
 await db.exec(readFileSync('supabase/candidates/comment_checks_exact_links_review_only.sql','utf8'));
 await db.exec("SET ROLE authenticated; SET fixture.viewer='yes'; SET fixture.active='yes'; SET fixture.mfa='yes';");
 const setting=(name,val)=>db.query("select set_config($1,$2,false)",[name,val]);
 const lookup=(scope,p,c)=>db.query("select * from public."+scope+"_exact_comment($1,$2)",[u(p),u(c)]).then(x=>x.rows);
 const set=(scope,p,c,checked)=>db.query("select * from public."+scope+"_set_comment_check($1,$2,$3)",[u(p),u(c),checked]).then(x=>x.rows);
 const state=(scope,p,c)=>db.query("select * from public."+scope+"_comment_check_state($1,$2::uuid[])",[u(p),[u(c)]]).then(x=>x.rows);
 for (const [scope,actor,parent,comment] of [['hoopfeed',1,5,7],['hoopgroups',1,8,9],['clubgroup',2,12,13],['fanfeed',2,14,15]]){
  await setting('fixture.actor',u(actor));assert.equal((await lookup(scope,parent,comment))[0].id,u(comment));assert.equal((await state(scope,parent,comment))[0].checked,false);
  for (const _ of [1,2]) {const r=(await set(scope,parent,comment,true))[0];assert.equal(Number(r.total),1);assert.equal(r.checked,true);}
  assert.equal(Number((await set(scope,parent,comment,false))[0].total),0);
  await setting('fixture.viewer','no');
  assert.deepEqual(await lookup(scope,parent,comment),[]); assert.deepEqual(await state(scope,parent,comment),[]); assert.deepEqual(await set(scope,parent,comment,true),[]);
  await setting('fixture.viewer','yes');
 }
 await setting('fixture.actor',u(1));assert.deepEqual(await lookup('hoopfeed',6,7),[]);assert.deepEqual(await lookup('hoopgroups',8,11),[]);
 await setting('fixture.blocked',u(3));assert.deepEqual(await lookup('hoopfeed',5,7),[]);assert.deepEqual(await lookup('hoopgroups',8,9),[]);
 await setting('fixture.blocked','');
 await setting('fixture.mfa','no');assert.deepEqual(await set('hoopfeed',5,7,true),[]);await setting('fixture.mfa','yes');
 await setting('fixture.active','no');assert.deepEqual(await lookup('hoopfeed',5,7),[]);await setting('fixture.active','yes');
 await setting('fixture.actor',u(2));assert.deepEqual(await set('hoopfeed',5,7,true),[]);await setting('fixture.actor',u(1));
 await assert.rejects(db.query('select * from hoopcheck_comment_checks_private.hoopfeed_checks'));
 await db.exec("RESET ROLE; UPDATE public.fixture_membership_authorizations SET access_status='free'; SET ROLE authenticated;");
 assert.deepEqual(await set('hoopfeed',5,7,true),[]);
 await db.exec("RESET ROLE; UPDATE public.fixture_membership_authorizations SET access_status='premium'; SET ROLE authenticated;");
 await set('hoopfeed',5,7,true);await set('hoopgroups',8,9,true);
 await db.exec("RESET ROLE");
 assert.equal((await db.query("select has_function_privilege('anon','public.hoopfeed_comment_check_state(uuid,uuid[])','EXECUTE') as yes")).rows[0].yes,false);
 await db.query('delete from public.feed_post_comments where id=$1',[u(7)]);
 await db.query('delete from public.profiles where id=$1',[u(1)]);
 assert.equal((await db.query('select count(*) as n from hoopcheck_comment_checks_private.hoopfeed_checks')).rows[0].n,0);
 assert.equal((await db.query('select count(*) as n from hoopcheck_comment_checks_private.hoopgroups_checks')).rows[0].n,0);
 console.log('PASS four scopes exact lookup/reactions, RLS, same parent/channel, blocked author, entitlement, revocation/MFA, private ACL, idempotency and comment/account cascades');
}catch(e){console.error(e.message,e.code,e.detail??'',e.where??'');process.exitCode=1;}finally{await db.close();}

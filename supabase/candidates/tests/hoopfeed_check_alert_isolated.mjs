// Disposable PGlite DB only. No network, real recipient, provider or production.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.ALERT_PGLITE||'@electric-sql/pglite');
const db=new PGlite();
const U=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const a=U(1), b=U(2), foreign=U(3), p=U(10), p2=U(11), p3=U(12), p4=U(13);
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA hoop_dm_private;
CREATE SCHEMA hoopcheck_security; CREATE SCHEMA hoopcheck_deletion_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.fixture.uid',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('app.fixture.jwt',true),''),'{}')::jsonb $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,role text,is_anonymous boolean,banned_until timestamptz);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz);
CREATE TABLE auth.mfa_factors(user_id uuid,status text);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,account_type text,moderation_status text,is_adult boolean,profile_visibility text,notification_preferences jsonb);
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
CREATE TABLE public.follow_relationships(follower_id uuid,target_id uuid,target_type text);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.user_preferences(user_id uuid PRIMARY KEY,notifications_enabled boolean);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,status text,post_kind text,shared_post_id uuid,video_url text,expires_at timestamptz,community_visible boolean);
CREATE TABLE public.feed_post_checks(id uuid PRIMARY KEY,post_id uuid REFERENCES public.feed_posts(id) ON DELETE CASCADE,user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(post_id,user_id));
CREATE TABLE public.notifications(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,target_type text,target_id uuid,notification_type text,title text,body text,read_at timestamptz,created_at timestamptz DEFAULT now(),
CONSTRAINT notifications_notification_type_check CHECK (((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text])) OR (notification_type = 'chat_message'::text) OR (notification_type = 'trust_score'::text) OR (notification_type = ANY (ARRAY['group_invitation'::text, 'group_channel_message'::text])) OR (notification_type = 'private_group_message'::text) OR (notification_type = 'new_follower'::text))),
CONSTRAINT notifications_target_type_check CHECK (((target_type = ANY (ARRAY['team'::text, 'coach'::text, 'league'::text, 'game'::text])) OR (target_type = 'conversation'::text) OR (target_type = ANY (ARRAY['group_invite'::text, 'group_discussion'::text])) OR (target_type = 'private_group_event'::text) OR (target_type = 'follow_event'::text))),
CONSTRAINT hoopchat_notification_pair_check CHECK ((target_type='conversation')=(notification_type='chat_message')));
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT,UPDATE ON public.notifications TO authenticated;
GRANT SELECT,INSERT,DELETE ON public.feed_post_checks TO authenticated;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_notice_select ON public.notifications FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY own_notice_update ON public.notifications FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
ALTER TABLE public.feed_post_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY signed_check ON public.feed_post_checks FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
`);
const read=f=>fs.readFileSync(new URL(f,import.meta.url),'utf8');
await db.exec(read('./hoopfeed_check_alert_fixture_helpers.sql'));
const candidate=read('../hoopfeed_check_alert_dark_review_only.sql');
await db.exec(candidate);
assert.equal((await db.query("select to_regnamespace('hoopfeed_check_alert_private') IS NULL ok")).rows[0].ok,true,'review rolls back cleanly');
await db.exec(candidate.replace(/ROLLBACK;\s*$/,'COMMIT;'));
for(const [i,id] of [[1,a],[2,b],[3,foreign]]){
 await db.query("insert into auth.users values($1,'authenticated',false,null)",[id]);
 await db.query("insert into auth.sessions values($1,$2,null)",[U(100+i),id]);
 await db.query("insert into public.profiles values($1,'player','normal',true,'public','{\"hoopfeed_activity\":true}')",[id]);
 await db.query("insert into public.membership_authorizations values($1,'pro','active','active',null)",[id]);
 await db.query("insert into public.user_preferences values($1,true)",[id]);
}
for(const id of [p,p2,p3,p4]) await db.query("insert into public.feed_posts values($1,$2,'approved','discussion',null,null,null,true)",[id,b]);
await db.query("insert into public.notifications(id,user_id,target_type,target_id,notification_type,title,body) values($1,$2,'team',$3,'review','preserve me','independent')",[U(90),b,U(99)]);
async function fixturePrincipal(id,aal='aal1'){
 await db.exec("RESET ROLE");
 const index=[a,b,foreign].indexOf(id);
 await db.query("select set_config('app.fixture.uid',$1,false), set_config('app.fixture.jwt',$2,false)",[id,JSON.stringify({role:'authenticated',session_id:U(101+index),aal,is_anonymous:false})]);
}
async function check(id,post,actor=a){
 await fixturePrincipal(actor); await db.exec("SET ROLE authenticated");
 try { await db.query("insert into public.feed_post_checks(id,post_id,user_id) values($1,$2,$3) ON CONFLICT DO NOTHING",[id,post,actor]); }
 finally { await db.exec("RESET ROLE"); }
}
async function notices(){return (await db.query("select * from public.notifications where notification_type='feed_post_check'")).rows;}
async function visible(id,aal='aal1'){
 await fixturePrincipal(id,aal);await db.exec('SET ROLE authenticated');
 try{return (await db.query("select * from public.notifications where notification_type='feed_post_check'")).rows;}
 finally{await db.exec("RESET ROLE");}
}
async function consent(enabled){
 await fixturePrincipal(b);await db.exec('SET ROLE authenticated');
 try{return (await db.query('select public.hoopfeed_check_alert_consent($1) ok',[enabled])).rows[0].ok;}
 finally{await db.exec("RESET ROLE");}
}
await check(U(20),p);assert.equal((await notices()).length,0);
assert.equal(await consent(true),false);
await db.exec('update hoopfeed_check_alert_private.config set enabled=true');
await check(U(21),p2);assert.equal((await notices()).length,0,'default true profile is not consent');
assert.equal(await consent(true),true);
await check(U(22),p3);await check(U(22),p3);
let rows=await notices();assert.equal(rows.length,1);
assert.equal(rows[0].target_id,p3);assert.notEqual(rows[0].id,U(22));assert.equal(rows[0].body,'Open HoopFeed to view your activity.');
assert.equal((await visible(b)).length,1);assert.equal((await visible(a)).length,0);assert.equal((await visible(foreign)).length,0);
await fixturePrincipal(b);await db.exec('SET ROLE authenticated');
await assert.rejects(db.query("update public.notifications set title='forged' where id=$1",[rows[0].id]));
await db.query("update public.notifications set read_at=now() where id=$1",[rows[0].id]);await db.exec('RESET ROLE');
await db.query('insert into public.user_blocks values($1,$2)',[b,a]);assert.equal((await visible(b)).length,0);
await db.exec('delete from public.user_blocks');
assert.equal((await notices()).length,0,'unblock does not recreate notice');
await db.query('delete from public.feed_post_checks where id=$1',[U(22)]);
await check(U(122),p3);assert.equal((await notices()).length,1);
await db.query('insert into hoopcheck_deletion_private.frozen_accounts values($1)',[b]);assert.equal((await visible(b)).length,0);
await db.exec('delete from hoopcheck_deletion_private.frozen_accounts');
await db.query("insert into auth.mfa_factors values($1,'verified')",[b]);assert.equal((await visible(b)).length,0);assert.equal((await visible(b,'aal2')).length,1);
await db.exec('delete from auth.mfa_factors');
await db.query('update auth.sessions set not_after=now()-interval \'1 second\' where user_id=$1',[b]);assert.equal((await visible(b)).length,0);
await db.query('update auth.sessions set not_after=null where user_id=$1',[b]);
await db.query("update public.membership_authorizations set status='expired' where user_id=$1",[b]);assert.equal((await visible(b)).length,0);
await db.query("update public.membership_authorizations set status='active' where user_id=$1",[b]);
await db.query("update public.profiles set notification_preferences='{\"hoopfeed_activity\":\"true\"}' where id=$1",[b]);assert.equal((await notices()).length,0,'malformed consent retires exact derivative');
assert.equal((await db.query("select count(*)::int n from public.notifications where id=$1",[U(90)])).rows[0].n,1);
await db.query("update public.profiles set notification_preferences='{\"hoopfeed_activity\":true}' where id=$1",[b]);
assert.equal(await consent(true),true);
await check(U(23),p4);assert.equal((await notices()).length,1);
await db.query("delete from public.feed_post_checks where id=$1",[U(23)]);assert.equal((await notices()).length,0,'Check deletion retires exact derivative');
await check(U(24),p4);assert.equal((await notices()).length,1);
await db.query("update public.feed_posts set status='pending' where id=$1",[p4]);assert.equal((await notices()).length,0,'post withdrawal retires exact derivative');
await db.query("update public.feed_posts set status='approved' where id=$1",[p4]);
await db.query("delete from public.feed_post_checks where id=$1",[U(24)]);
await fixturePrincipal(a);await db.exec("BEGIN; SET ROLE authenticated");
await db.query("insert into public.feed_post_checks(id,post_id,user_id) values($1,$2,$3)",[U(25),p4,a]);
await db.query("delete from public.feed_post_checks where id=$1",[U(25)]);await db.exec("COMMIT; RESET ROLE");
assert.equal((await notices()).length,0,'deleted deferred event does not create notice');
await check(U(26),p4);assert.equal((await notices()).length,1);
assert.equal(await consent(false),false);assert.equal((await notices()).length,0,'owner opt-out removes derivatives');
assert.equal((await db.query("select count(*)::int n from public.notifications where id=$1",[U(90)])).rows[0].n,1,'other notice preserved');
assert.equal(await consent(true),true);
await db.query('delete from public.feed_post_checks where id=$1',[U(26)]);
await check(U(27),p4);assert.equal((await notices()).length,1);
await db.query('delete from public.profiles where id=$1',[a]);
assert.equal((await notices()).length,0,'actor erasure cascade retires other-owner derivative');
await fixturePrincipal(b);await db.exec('SET ROLE authenticated');
await assert.rejects(db.query('select * from hoopfeed_check_alert_private.source'));
await assert.rejects(db.query('select hoopfeed_check_alert_private.subject_member($1)',[b]));
await db.exec('RESET ROLE');
assert.equal((await db.query("select count(*)::int n from public.notifications where id=$1",[U(90)])).rows[0].n,1);
await db.close();
console.log('PASS: exact production helper hashes, rollback/commit, dark, signed consent, dedup, source-only read, foreign denial, MFA/session/freeze/block and membership denial, opt-out and exact source retirement');

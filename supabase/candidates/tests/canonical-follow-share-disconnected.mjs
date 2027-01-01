// Offline only. No network, actual project credentials or hosted writes.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {PGlite}=await import(process.env.FOLLOW_PRIVACY_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const sql=readFileSync(new URL("../canonical_follow_share_review_only.sql",import.meta.url),"utf8");
const q=async(s,...params)=>(await db.query(s,params)).rows;
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const a=id(1),b=id(2),c=id(3),d=id(4),p=id(10),ancestor=id(11);
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_follow_private;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role',current_setting('fixture.role',true)) $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,profile_visibility text);
CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid,shared_post_id uuid,status text,expires_at timestamptz,community_visible boolean,post_kind text,video_url text);
CREATE TABLE public.hoopfeed_post_shares(post_id uuid,sender_id uuid,recipient_id uuid,created_at timestamptz DEFAULT now(),UNIQUE(post_id,sender_id,recipient_id));
CREATE TABLE follow_edges(viewer uuid,owner uuid,PRIMARY KEY(viewer,owner));
CREATE TABLE blocks(a uuid,b uuid);
CREATE TABLE unavailable(id uuid PRIMARY KEY);
CREATE FUNCTION public.hoopcheck_account_privacy_enabled() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.enabled',true)='true' $$;
CREATE FUNCTION public.hoopcheck_account_privacy_policy_active() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.latch',true)='true' $$;
CREATE FUNCTION hoopcheck_follow_private.lock_graph() RETURNS void LANGUAGE sql AS $$ SELECT pg_advisory_xact_lock(171) $$;
CREATE FUNCTION hoopcheck_follow_private.available(x uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=x) AND NOT EXISTS(SELECT 1 FROM public.unavailable WHERE id=x) $$;
CREATE FUNCTION hoopcheck_follow_private.accepted(x uuid,y uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.follow_edges WHERE viewer=x AND owner=y) $$;
CREATE FUNCTION hoopcheck_follow_private.social_access_for(x uuid,y uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT hoopcheck_follow_private.available(x) AND hoopcheck_follow_private.available(y) AND NOT EXISTS(SELECT 1 FROM public.blocks WHERE (a=x AND b=y) OR (a=y AND b=x)) $$;
`);
// This intentionally divergent fixture must fail its real preflight.
await assert.rejects(db.exec(sql),/catalog preimage mismatch/);
await db.exec("ROLLBACK");
// Exercise the *exact* writer body and ACLs in a disconnected synthetic schema.
// Do not relax or bypass the preflight in a hosted project.
await q("SELECT set_config('fixture.enabled','false',false),set_config('fixture.latch','false',false),set_config('fixture.role','service_role',false)");
await db.exec(sql.replace(/DO \$guard\$[\s\S]*?END \$guard\$;/,"").replace(/ROLLBACK;\s*$/,"COMMIT;"));
const share=async()=> (await q("SELECT public.hoopfeed_send_canonical_share_atomic($1,$2,$3) AS result",p,a,b))[0].result;
for(const [id,role] of [[a,"fan"],[b,"coach"],[c,"agent"],[d,"manager"]]){
 await q("INSERT INTO public.profiles VALUES($1,$2,'public')",id,role);
 await q("INSERT INTO public.membership_authorizations VALUES($1,'pro','active','active',now()+interval '1 day')",id);
}
for(const [viewer,owner] of [[a,b],[a,c],[a,d],[b,c],[b,d]])await q("INSERT INTO follow_edges VALUES($1,$2)",viewer,owner);
await q("INSERT INTO public.feed_posts VALUES($1,$2,NULL,'approved',NULL,false,'post',NULL)",ancestor,d);
await q("INSERT INTO public.feed_posts VALUES($1,$2,$3,'approved',NULL,false,'post',NULL)",p,c,ancestor);
assert.equal(await share(),"invalid","dark");
await q("SELECT set_config('fixture.enabled','true',false),set_config('fixture.latch','true',false),set_config('fixture.role','authenticated',false)");
assert.equal(await share(),"invalid","not service role");
await q("SELECT set_config('fixture.role','service_role',false)");
for(const role of ["player","fan","coach","scout","agent","manager"]){
 await q("UPDATE public.profiles SET account_type=$1 WHERE id=$2",role,b);
 assert.equal(await share(),"sent",role);
 assert.equal(await share(),"duplicate",role);
 await q("DELETE FROM public.hoopfeed_post_shares");
}
await q("DELETE FROM follow_edges WHERE viewer=$1 AND owner=$2",b,d);
assert.equal(await share(),"invalid","recipient missing original author");
await q("INSERT INTO follow_edges VALUES($1,$2)",b,d);
await q("INSERT INTO blocks VALUES($1,$2)",d,b);
assert.equal(await share(),"invalid","reverse block on ancestor");
await q("DELETE FROM blocks");
await q("INSERT INTO unavailable VALUES($1)",b);
assert.equal(await share(),"invalid","recipient unavailable");
await q("DELETE FROM unavailable");
await q("UPDATE public.membership_authorizations SET current_period_end=now()-interval '1 day' WHERE user_id=$1",b);
assert.equal(await share(),"invalid","expired membership");
await q("UPDATE public.membership_authorizations SET current_period_end=now()+interval '1 day' WHERE user_id=$1",b);
await q("UPDATE public.feed_posts SET shared_post_id=$1 WHERE id=$2",p,ancestor);
assert.equal(await share(),"invalid","cyclic ancestor");
await q("UPDATE public.feed_posts SET shared_post_id=NULL,post_kind='story' WHERE id=$1",ancestor);
assert.equal(await share(),"invalid","story cannot become direct feed share");
await q("UPDATE public.feed_posts SET post_kind='post' WHERE id=$1",ancestor);
await q("SELECT set_config('fixture.enabled','false',false)");
assert.equal(await share(),"invalid","flag disabled after route authorization");
await q("SELECT set_config('fixture.enabled','true',false)");
for(let i=20;i<25;i++)await q("INSERT INTO public.hoopfeed_post_shares(post_id,sender_id,recipient_id) VALUES($1,$2,$3)",id(i),a,b);
assert.equal(await share(),"rate_limited","shared quota with legacy");
assert.equal((await q("SELECT count(*)::int n FROM public.hoopfeed_post_shares"))[0].n,5);
console.log("PASS: exact atomic body, dark/role/ACL, six roles, duplicate/rate, ancestor/block, availability, membership, cycle, Story and disabled-flag denial");
await db.close();

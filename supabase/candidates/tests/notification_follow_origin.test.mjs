// Exact old and already-approved dark wrapper definitions in disposable PG17.
// No database credentials/providers or live projects. Also exports the SQL
// fixture for disconnected PGlite execution by reviewers.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {reviewedFollowOriginGuard,reconcileExactFollowOrigin} from "../../../scripts/notification-follow-origin-review.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
function extract(sql,marker){
 const i=sql.indexOf(marker); assert.ok(i>=0,marker); assert.equal(sql.indexOf(marker,i+1),-1,marker);
 const body=sql.slice(i), match=/\bAS\s+(\$[a-zA-Z_0-9]*\$)/i.exec(body);
 assert.ok(match,marker);const end=body.indexOf(match[1],match.index+match[0].length);
 assert.ok(end>=0,marker);return body.slice(0,end+match[1].length)+";";
}
export function originFixtureSources(){
 const old=read("./hoopfeed_text_receipt_fixture_helpers.sql"),content=read("../account_privacy_content_boundary_review_only.sql"),core=read("../follow_account_privacy_review_only.sql");
 return {
 oldAuthor:extract(old,"CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_author("),
 oldPost:extract(old,"CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_post_author("),
 newAuthor:extract(content,"create or replace function private.hoopfeed_can_read_author("),
 newPost:extract(content,"CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_post_author("),
 owner:extract(content,"CREATE FUNCTION private.hoopcheck_content_owner_allowed("),
 active:extract(core,"CREATE FUNCTION public.hoopcheck_account_privacy_policy_active("),
 enabled:extract(core,"CREATE FUNCTION public.hoopcheck_account_privacy_enabled("),
 };
}
const setup=
"CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;\n"+
"CREATE SCHEMA auth; CREATE SCHEMA private;\n"+
"CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '11111111-1111-4111-8111-111111111111'::uuid $$;\n"+
"CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);\n"+
"CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,profile_visibility text);\n"+
"CREATE TABLE public.follow_relationships(follower_id uuid,target_id uuid,target_type text);\n"+
"CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;\n"+
"INSERT INTO public.profiles VALUES('11111111-1111-4111-8111-111111111111','player','public'),('22222222-2222-4222-8222-222222222222','player','public');\n";
const authorAcl="REVOKE ALL ON FUNCTION private.hoopfeed_can_read_author(uuid),private.hoopfeed_can_read_post_author(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION private.hoopfeed_can_read_author(uuid),private.hoopfeed_can_read_post_author(uuid,boolean) TO authenticated;";
const registry=
"CREATE SCHEMA hoopcheck_follow_private;\n"+
"CREATE TABLE hoopcheck_follow_private.config(singleton boolean PRIMARY KEY,enabled boolean NOT NULL,ever_enabled boolean NOT NULL);\n"+
"CREATE TABLE hoopcheck_follow_private.account_modes(owner_id uuid,mode text);\n"+
"CREATE TABLE hoopcheck_follow_private.requests(owner_id uuid,requester_id uuid);\n"+
"INSERT INTO hoopcheck_follow_private.config VALUES(true,false,false);\n"+
"CREATE FUNCTION private.hoopcheck_can_view_social_owner(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;\n";
const ownerAcl="REVOKE ALL ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) TO anon,authenticated;";
const latchAcl="REVOKE ALL ON FUNCTION public.hoopcheck_account_privacy_enabled(),public.hoopcheck_account_privacy_policy_active() FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION public.hoopcheck_account_privacy_enabled(),public.hoopcheck_account_privacy_policy_active() TO anon,authenticated,service_role;";
const guard=reviewedFollowOriginGuard();
const expectReject=(prefix,reason)=>"DO $reject$ BEGIN BEGIN "+prefix+"\n"+guard.replace(/^DO \$notification_follow_origin\$\n/,"").replace(/END \$notification_follow_origin\$;\n$/,"END;")+"\n RAISE EXCEPTION 'unexpected guard success'; EXCEPTION WHEN raise_exception THEN IF SQLERRM IS DISTINCT FROM '"+reason+"' THEN RAISE; END IF; END; END $reject$;";
export function buildOriginFixture(source=originFixtureSources()){
 const positive="DO $$ BEGIN IF private.hoopfeed_can_read_author('11111111-1111-4111-8111-111111111111') IS DISTINCT FROM true OR private.hoopfeed_can_read_post_author('22222222-2222-4222-8222-222222222222',true) IS DISTINCT FROM true OR private.hoopfeed_can_read_post_author('22222222-2222-4222-8222-222222222222',false) IS DISTINCT FROM false THEN RAISE EXCEPTION 'legacy dark behavior changed'; END IF; END $$;";
 return ["BEGIN;",setup,source.oldAuthor,source.oldPost,authorAcl,guard,positive,
  expectReject("GRANT EXECUTE ON FUNCTION private.hoopfeed_can_read_author(uuid) TO anon;","Notification Follow metadata drift"),
  expectReject("CREATE SCHEMA hoopcheck_follow_private;","Notification Follow mixed origin"),
  registry,source.enabled,source.active,latchAcl,source.owner,ownerAcl,
  source.newAuthor,
  expectReject("","Notification Follow body origin drift"),
  source.newPost,guard,positive,
  expectReject("GRANT EXECUTE ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) TO service_role;","Notification Follow dark dependency drift"),
  expectReject("UPDATE hoopcheck_follow_private.config SET enabled=true,ever_enabled=true;","Notification Follow policy no longer default-dark"),
  expectReject("UPDATE hoopcheck_follow_private.config SET ever_enabled=true;","Notification Follow policy no longer default-dark"),
  expectReject("DELETE FROM hoopcheck_follow_private.config;","Notification Follow policy no longer default-dark"),
  expectReject("INSERT INTO hoopcheck_follow_private.requests VALUES('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');","Notification Follow policy no longer default-dark"),
  expectReject("CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_author(p_author_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $drift$ SELECT true $drift$;","Notification Follow body origin drift"),
  expectReject("DROP FUNCTION private.hoopfeed_can_read_post_author(uuid,boolean);","Notification Follow metadata drift"),
  guard,positive,
  "UPDATE hoopcheck_follow_private.config SET enabled=true,ever_enabled=true;",
  "DO $$ BEGIN IF private.hoopfeed_can_read_author('11111111-1111-4111-8111-111111111111') IS DISTINCT FROM false OR private.hoopfeed_can_read_post_author('22222222-2222-4222-8222-222222222222',true) IS DISTINCT FROM false THEN RAISE EXCEPTION 'conjunctive privacy denial removed'; END IF; END $$;",
  "SELECT 'PASS exact coherent Follow origins, ten deliberate refusals, dark parity and active conjunction';","ROLLBACK;"].join("\n");
}
test("Follow origin composer replaces exactly two old pins, not the other guards",()=>{
 for(const path of ["../hoopfeed_check_alert_dark_review_only.sql","../hoopfeed_text_comment_receipt_dark_review_only.sql"]){
  const raw=read(path),composed=reconcileExactFollowOrigin(raw);
  assert.ok(composed.includes(guard));assert.equal(composed.split(guard).length,2);
  assert.match(composed,/ROLLBACK;\s*$/);assert.match(composed,/ee511a0b29c4a1f678aa56677bff4b78/);
  assert.throws(()=>reconcileExactFollowOrigin(raw.replace("92f7b69a06a0342dc8d023e84f37e399","drift")));
 }
});
test("real PG17 Follow origin guard preserves dark wrappers and refuses drift",{
 skip:process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_WORKFLOW!=="Private chat push offline acceptance"
},()=>{
 const r=spawnSync("psql",["-X","-h","127.0.0.1","-U","postgres","-d","fixture","-v","ON_ERROR_STOP=1","-A","-t","-q"],{
  input:buildOriginFixture(),encoding:"utf8",timeout:60000,env:{PATH:process.env.PATH,PGPASSWORD:"fixture"}
 });
 assert.equal(r.status,0,r.stderr||String(r.error));assert.match(r.stdout,/PASS exact coherent Follow origins/);
});

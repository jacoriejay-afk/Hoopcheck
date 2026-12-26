import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {parseFollowMode,parseFollowRelation,parseFollowRequests,parseFollowProfile,followActionFor,followUuid} from "../src/native/followPrivacyContract.ts";
import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy.ts";
const owner="11111111-1111-4111-8111-111111111111",target="22222222-2222-4222-8222-222222222222";
const ok={enabled:true,status:"ok"};
const relation={...ok,target_mode:"private",relationship:"none"};
test("only exact enabled mode and pending count allow a Settings state",()=>{
 assert.equal(parseFollowMode({...ok,mode:"private",pending_count:0}).mode,"private");
 for(const pending_count of [null,"0",false,-1,1.5,Infinity])assert.equal(parseFollowMode({...ok,mode:"private",pending_count}).status,"unavailable");
 assert.deepEqual(parseFollowMode({enabled:false,status:"held",mode:"private",pending_count:42}),{enabled:false,status:"held",mode:null,pending_count:null});
 assert.equal(parseFollowMode({enabled:true,status:"confirmation_required",mode:"private",pending_count:2}).status,"confirmation_required");
});
test("exact private action labels and silent withdrawal",()=>{
 assert.deepEqual(followActionFor(parseFollowRelation(relation)),{label:"request",action:"follow"});
 assert.deepEqual(followActionFor(parseFollowRelation({...relation,relationship:"requested"})),{label:"requested",action:"withdraw"});
 assert.deepEqual(followActionFor(parseFollowRelation({...relation,relationship:"following"})),{label:"following",action:"unfollow"});
 assert.deepEqual(followActionFor(parseFollowRelation({...relation,target_mode:"public"})),{label:"follow",action:"follow"});
 assert.equal(followActionFor(parseFollowRelation({...relation,enabled:false})),null);
});
test("opaque withdrawal is a completed write but no newly guessed public mode",()=>{
 const opaque={...ok,target_mode:null,relationship:"none",content_allowed:false,pending_count:0,changed:true};
 const receipt=parseFollowRelation(opaque,"withdraw");
 assert.equal(receipt.status,"ok");assert.equal(followActionFor(receipt),null);
 assert.equal(parseFollowRelation({...opaque,changed:false},"withdraw").status,"unavailable");
 assert.equal(parseFollowRelation({...opaque,target_mode:"invalid"},"withdraw").status,"unavailable");
 assert.equal(parseFollowRelation({...opaque,target_mode:undefined},"withdraw").status,"unavailable");
 assert.equal(parseFollowRelation({...opaque,content_allowed:true},"withdraw").status,"unavailable");
 assert.equal(parseFollowRelation({...opaque,content_allowed:undefined},"unfollow").status,"unavailable");
 assert.equal(parseFollowRelation(opaque,"unfollow").status,"ok");
 assert.equal(parseFollowRelation({...receipt},"follow").status,"unavailable");
 assert.equal(parseFollowRelation({...relation,target_mode:"public",relationship:"requested"}).status,"unavailable");
 assert.equal(parseFollowRelation({...relation,pending_count:0,changed:true},"follow").status,"unavailable");
});
test("request owner mutations require exact changed receipt and pending count",()=>{
 for(const a of ["approve","decline","approve_all"]){
 assert.equal(parseFollowRelation({...ok,pending_count:0,changed:true},a).status,"ok");
 assert.equal(parseFollowRelation({...ok,pending_count:0},a).status,"unavailable");
 assert.equal(parseFollowRelation({...ok,pending_count:"0",changed:true},a).status,"unavailable");
 }
});
test("private nonfollower cannot receive positive content authority; true zero counts are not suppressed",()=>{
 const locked=parseFollowProfile({...relation,content_allowed:false,followers_count:0,following_count:null,posts_count:13});
 assert.equal(locked.content_allowed,false);assert.equal(locked.followers_count,0);assert.equal(locked.following_count,null);assert.equal(locked.posts_count,13);
 assert.equal(parseFollowProfile({...relation,content_allowed:true}).status,"unavailable");
 assert.equal(parseFollowProfile({...relation,relationship:"following",content_allowed:true}).content_allowed,true);
 assert.equal(parseFollowProfile({...relation,content_allowed:true},true).content_allowed,true);
 assert.equal(parseFollowProfile({...relation,content_allowed:true,enabled:false}).content_allowed,false);
});
test("list receipt bounds, unique identity, timestamp and projection",()=>{
 const row={requester_id:target,requested_at:"2026-12-26T00:00:00Z",display_name:"Member",email:"private@example.test"};
 const page=parseFollowRequests({...ok,rows:[row],pending_count:1,has_more:false},20);
 assert.equal(page.rows.length,1);assert.equal(JSON.stringify(page).includes("email"),false);
 for(const rows of [[row,row],[{...row,requester_id:"wrong"}],[{...row,requested_at:"not date"}]])assert.equal(parseFollowRequests({...ok,rows,pending_count:2,has_more:false},20).status,"unavailable");
 assert.equal(parseFollowRequests({...ok,rows:[],pending_count:1,has_more:true},20).status,"unavailable");
});
const locales="en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ");
test("all nineteen locale tables include every web and mobile action and safety explanation",()=>{
 for(const lang of locales)for(const key of "privateAccount privateExplanation publicExplanation makePublicWarning checking unavailable retry request requested follow following lockedNote followRequests noRequests approve decline approveAll approveAllWarning member nextPage messageRequestsIndependent changeUnconfirmed posts followers".split(" "))assert.ok(followPrivacyText(lang,key),lang+":"+key);
 assert.equal(followPrivacyText("en","lockNote"),"This account is private — request to follow to see their posts and career");
});
const src=readFileSync(new URL("../src/native/followPrivacyClient.ts",import.meta.url),"utf8");
const fn=stripTypeScriptTypes(src.slice(src.indexOf("async function signed("),src.indexOf("export async function readFollowAccountMode")),{mode:"strip"});
const run=new Function("ctx","with(ctx){"+fn+";return signed(owner,'my_follow_account_mode',{},signal)}");
function fixture({enabled=true,mfa=false,changed=false,aborted=false,error=false}={}){
 let calls=0,auth=0;const controller=new AbortController();if(aborted)controller.abort();
 const ctx={owner,signal:controller.signal,followUuid,nativeFollowPrivacyEnabled:enabled,held:{enabled:false,status:"held"},readStableMfaSession:async(_client,id)=>{assert.equal(id,owner);auth++;return {token:changed&&auth>1?"new":"old",assurance:{required:mfa}};},supabase:{rpc(name){calls++;assert.equal(name,"my_follow_account_mode");return {setHeader(key,value){assert.equal(key,"Authorization");assert.equal(value,"Bearer old");return {abortSignal:async(signal)=>{assert.equal(signal.aborted,false);return {error:error?{}:null,data:{...ok,mode:"private",pending_count:1}};}};}};}}};
 return {ctx,calls:()=>calls,auth:()=>auth};
}
test("signed RPC is default dark, bounded, exact owner token, no mutation replay",async()=>{
 for(const options of [{enabled:false},{mfa:true},{aborted:true},{changed:true},{error:true},{}]){
  const f=fixture(options),result=await run(f.ctx);
  if(options.enabled===false){assert.equal(result.status,"held");assert.equal(f.auth(),0);assert.equal(f.calls(),0);}
  else if(options.mfa||options.aborted){assert.equal(result,null);assert.equal(f.calls(),0);}
  else if(options.changed||options.error){assert.equal(result,null);assert.equal(f.calls(),1);}
  else{assert.equal(result.mode,"private");assert.equal(f.calls(),1);assert.equal(f.auth(),2);}
 }
});
test("enabled profile obtains server view before raw read, gates tabs and preserves link-only share",()=>{
 const profile=readFileSync(new URL("../app/players/[id].tsx",import.meta.url),"utf8");
 assert.ok(profile.indexOf("view=await readProfileFollowView(viewerId,id")<profile.indexOf("readAuthorizedPlayer({ id: viewerId"));
 assert.match(profile,/profileContentAllowed&&player.country/);
 assert.match(profile,/!profileContentAllowed&&nativeFollowPrivacyEnabled/);
 assert.match(profile,/Share.share\(\{ title: name, message: .*https:\/\/hoopcheck.online\/players/);
 assert.match(profile,/nativeFollowPrivacyEnabled\?followView\?\.status==="ok"\?/);
 assert.match(profile,/nativeBasicDmEnabled&&activeScreen/);
});

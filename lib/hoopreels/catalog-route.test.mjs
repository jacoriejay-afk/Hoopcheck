import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
import {requestedReelId} from "./share-link.ts";
const source=readFileSync(new URL("../../app/api/hoopreels/catalog/route.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
// Execute the actual deny-only helper, not a permissive compatibility stub.
// Its service RPC will be supplied by the exact scoped fixture below.
const helperSource=readFileSync(new URL("../server/follow-content-privacy.ts",import.meta.url),"utf8");
const helperCode=ts.transpileModule(helperSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const privacy={};vm.runInNewContext(helperCode,{exports:privacy,require(name){throw Error("Unexpected privacy dependency "+name);}});
const owner="11111111-1111-4111-8111-111111111111",post="22222222-2222-4222-8222-222222222222",author="33333333-3333-4333-8333-333333333333";
const token="fixture."+Buffer.from(JSON.stringify({role:"authenticated",is_anonymous:false})).toString("base64url")+".fixture";
function fixture({enabled=true,active=[true,true,true],membership=[true,true],kind=null,expires=null,blocked=false,archived=false,configured=true,mfa=false,postStatus="approved",shared=null,privacyFailure=null,lateBlocked=false,lateArchived=false,lateHidden=false,lateMalformed=false,lateAuthor=false,lateWithdrawn=false,durable=true,manifestFailure=false,extraEntries=0,expectSelected=true,search="",providerUnavailable=false,profileVisibility=[true,true],role="coach",connection=true,mediaReceipts=null,preSignHidden=false,preSignAuthor=false}={}){
 const calls={provider:0,bootstrap:0,active:0,db:0};
 const reads={},mediaCalls=[];let manifestReads=0,playerReads=0;
 const entry={postId:post,assetId:"asset_fixture",playbackId:"playback_fixture",moderationJobId:"moderation_fixture",reviewed:true};
 const entries=Array.from({length:extraEntries},(_,i)=>({postId:"22222222-2222-4222-8222-"+String(i).padStart(12,"0"),assetId:"asset_fixture"+i,playbackId:"playback_fixture"+i,moderationJobId:"moderation_fixture"+i,reviewed:true})).concat(entry);
 const service={rpc:async (name,args)=>{
  if(name==="hoopcheck_media_issue_allowed"){
   // The new service call is deny-only, owner-bound and never legacy carrier.
   assert.equal(Object.keys(args).sort().join(","),"p_legacy,p_owner");
   assert.equal(args.p_legacy,false);
   assert.equal(args.p_owner,lateAuthor&&reads.feed_posts>2?owner:author);
   const index=mediaCalls.length;mediaCalls.push(args.p_owner);
   if(mediaReceipts===null)return {data:true,error:null};
   const receipt=mediaReceipts[index];
   if(receipt==="throw")throw Error("fixture gate unavailable");
   return receipt??{data:null,error:{message:"unconfirmed receipt"}};
  }
  assert.equal(name,"read_durable_reel_catalog");manifestReads++;return {data:lateWithdrawn&&manifestReads>1?entries.filter(e=>e.postId!==post):entries,error:manifestFailure?{message:"unavailable"}:null};
 }};
 const response=(body,status=200)=>({ok:status>=200&&status<300,status,json:async()=>body});
 const scoped={auth:{getUser:async()=>({data:{user:{id:owner,email_confirmed_at:"2026-01-01",is_anonymous:false}},error:null})},rpc:async name=>{if(name==="get_public_player_profile")return {data:profileVisibility[playerReads++]?[{id:author}]:[],error:null};assert.equal(name,"confirm_active_account_session");return {data:active[calls.active++],error:null};},from(table){
 calls.db++;let ids=[];let query={select(){return this},eq(){return this},is(){return this},in(column,values){if(column==="id")ids=values;return this},or(){return this},limit(){return this},maybeSingle:async()=>({data:table==="player_contact_requests"?connection?{id:post}:null:{moderation_status:"normal"},error:null}),then(resolve){
  const read=(reads[table]=(reads[table]||0)+1);
  // The route performs caller visibility both before and immediately after
  // the new service receipt, prior to provider issuance. Late fixtures still
  // mean after that first two-read fence, not between its initial reads.
  const late=read>2;
  const data=table==="feed_posts"?(!ids.includes(post)||late&&lateHidden||read===2&&preSignHidden?[]:[{id:post,author_id:late&&lateAuthor||read===2&&preSignAuthor?owner:author,expires_at:expires,post_kind:kind,status:postStatus,shared_post_id:shared,club_id:null,womens_club_id:null,body:"Fixture highlight",profiles:null,unexpected_private_field:"must not leak"}]):table==="user_blocks"?((blocked||late&&lateBlocked)?[{blocked_id:author}]:[]):table==="feed_post_archives"?((archived||late&&lateArchived)?[{post_id:post}]:[]):[];
  const malformed=privacyFailure===table||late&&lateMalformed&&table==="user_blocks"?null:privacyFailure===table+":row"?[{}]:data;
  return Promise.resolve({data:malformed,error:null}).then(resolve);
 }};return query;}};
 const exports={};vm.runInNewContext(code,{exports,Date,atob,URL,process:{env:{HOOPREELS_CATALOG_ACCEPTED:enabled?"true":"false",HOOPREELS_DURABLE_PUBLICATION_ENABLED:durable?"true":"false",SUPABASE_SERVICE_ROLE_KEY:"service-fixture",HOOPREELS_MUX_PILOT_ASSETS:"untrusted legacy",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture"}},require(name){
 if(name==="next/server")return {NextResponse:{json:(body,options)=>({...response(body,options.status),headers:options.headers})}};
 if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="service-fixture"?service:scoped};
 if(name.includes("bootstrap/route"))return {GET:async()=>response({user:{id:owner,accountType:role},entitlements:{canReadHoopFeed:membership[calls.bootstrap++]}},200)};
 if(name.endsWith("storage-reel-catalog"))return {readStorageReelManifest:()=>{throw Error("Unexpected Storage lane");},issueStorageReelCatalog:()=>{throw Error("Unexpected Storage lane");}};
 if(name.endsWith("mux-pilot"))return {muxPilotCatalog:async env=>{const visible=expectSelected&&!blocked&&!archived&&kind!=="story"&&expires===null&&postStatus==="approved"&&shared===null;assert.deepEqual(JSON.parse(env.HOOPREELS_MUX_PILOT_ASSETS),visible?[entry]:[]);calls.provider+=visible?1:0;return {configured,assets:configured&&visible&&!providerUnavailable?[{postId:post,provider:"mux"}]:[],unavailablePostIds:configured&&visible&&providerUnavailable?[post]:[]};}};
 if(name.endsWith("share-link"))return {requestedReelId};
 if(name.endsWith("mfa-core"))return {assuranceForVerifiedUser:()=>({required:mfa})};
 if(name.endsWith("/server/follow-content-privacy"))return privacy;
 throw Error("Unexpected module "+name);
 }});
 return {calls,mediaCalls,get:()=>exports.GET({url:"https://fixture.invalid/api/hoopreels/catalog"+search,headers:{get:()=> "Bearer "+token}})};
}
test("catalog remains disabled before any account or provider calls",async()=>{
 const f=fixture({enabled:false});const r=await f.get();assert.equal((await r.json()).configured,false);assert.deepEqual(f.calls,{provider:0,bootstrap:0,active:0,db:0});assert.deepEqual(f.mediaCalls,[]);
});
test("catalog denies membership, MFA and revoked session before provider calls",async()=>{
 for(const config of [{membership:[false]},{active:[false]},{mfa:true}]){const f=fixture(config);assert.equal((await f.get()).status,403);assert.equal(f.calls.provider,0);assert.deepEqual(f.mediaCalls,[]);}
});
test("catalog returns only approved permanent non-story sources and denies late revocation",async()=>{
 const f=fixture();const result=await (await f.get()).json();assert.equal(result.posts.length,1);assert.equal(result.posts[0].video_url,null);
 for(const config of [{kind:"story"},{expires:"2099-01-01"},{blocked:true},{archived:true},{configured:false}]){
  const g=fixture(config);const value=await (await g.get()).json();assert.equal(value.posts.length,0);
 }
 for(const config of [{active:[true,false]},{membership:[true,false]}]){const g=fixture(config);assert.equal((await g.get()).status,403);}
});

test("catalog denies revocation after the final visibility read before returning signed URLs",async()=>{
 for(const last of [false,null,undefined]){
  const f=fixture({active:[true,true,last]});const r=await f.get();
  assert.equal(r.status,403);assert.equal((await r.json()).posts,undefined);
  assert.equal(f.calls.active,3);
 }
});

test("catalog fails closed for malformed privacy data and rejects unapproved or reshared rows",async()=>{
 for(const privacyFailure of ["feed_posts","user_blocks","feed_post_archives","user_blocks:row","feed_post_archives:row"]){const f=fixture({privacyFailure});const r=await f.get();assert.equal(r.status,503);assert.equal((await r.json()).posts,undefined);}
 for(const config of [{postStatus:"pending"},{postStatus:"rejected"},{shared:post}]){const f=fixture(config);assert.equal((await (await f.get()).json()).posts.length,0);}
});

test("catalog rechecks visibility after enrichment and never returns arbitrary provider row fields",async()=>{
 const good=await (await fixture().get()).json();
 assert.equal(good.posts.length,1);assert.equal(Object.hasOwn(good.posts[0],"unexpected_private_field"),false);
 for(const config of [{lateBlocked:true},{lateArchived:true},{lateHidden:true},{lateAuthor:true}]){
  const f=fixture(config);const r=await f.get();assert.equal(r.status,200);assert.equal((await r.json()).posts.length,0);
 }
 const r=await fixture({lateMalformed:true}).get();assert.equal(r.status,503);assert.equal((await r.json()).posts,undefined);
});

test("durable manifest is mandatory, and late creator withdrawal stops new signed URLs",async()=>{
 const held=fixture({durable:false});assert.equal((await (await held.get()).json()).configured,false);assert.equal(held.calls.provider,0);
 const unavailable=fixture({manifestFailure:true});assert.equal((await unavailable.get()).status,503);assert.equal(unavailable.calls.provider,0);
 const withdrawn=fixture({lateWithdrawn:true});const result=await (await withdrawn.get()).json();assert.equal(result.posts.length,0);
});

test("an exact Reel at the ten-item pilot cap verifies and signs only the requested entry",async()=>{
 const f=fixture({extraEntries:9,search:"?post="+post});
 const r=await f.get();assert.equal(r.status,200);
 assert.deepEqual((await r.json()).posts.map(row=>row.id).join(","),post);
 assert.equal(f.calls.provider,1);
 for(const state of [{lateWithdrawn:true},{lateArchived:true},{lateBlocked:true}]){
  const g=fixture({extraEntries:9,search:"?post="+post,...state});
  assert.equal((await (await g.get()).json()).posts.length,0);
 }
});

test("exact links never widen a ten-item pilot or act on a missing or ambiguous target",async()=>{
 const over=fixture({extraEntries:10,search:"?post="+post});
 assert.equal((await over.get()).status,503);assert.equal(over.calls.provider,0);
 const missing=fixture({extraEntries:9,search:"?post="+author,expectSelected:false});
 assert.equal((await (await missing.get()).json()).posts.length,0);
 const duplicate=fixture({search:"?post="+post+"&post="+author});
 assert.equal((await duplicate.get()).status,400);assert.equal(duplicate.calls.provider,0);
});

test("provider errors are retryable only for a still authorized and reviewed Reel",async()=>{
 const search="?post="+post;
 const visible=fixture({search,providerUnavailable:true});
 const failed=await visible.get();
 assert.equal(failed.status,503);
 assert.equal((await failed.json()).posts,undefined);
 assert.equal(visible.calls.provider,1);
 for(const state of [{lateWithdrawn:true},{lateArchived:true},{lateBlocked:true},{lateHidden:true},{blocked:true},{archived:true}]){
  const f=fixture({search,providerUnavailable:true,...state});
  const result=await f.get();
  assert.equal(result.status,200);assert.equal((await result.json()).posts.length,0);
  assert.equal(f.calls.provider,state.blocked||state.archived?0:1);
 }
});

test("player highlights reuse reviewed visibility and never return media credentials",async()=>{
 const search="?player="+author;
 const f=fixture({search});
 const response=await f.get(),result=await response.json();
 assert.equal(response.status,200);assert.equal(response.headers["Cache-Control"],"private, no-store");
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{configured:true,highlights:[{id:post,caption:"Fixture highlight"}]});
 assert.equal(f.calls.provider,1);
 assert.deepEqual(JSON.parse(JSON.stringify(await (await fixture({search,configured:false}).get()).json())),{configured:false,highlights:[]});
 assert.equal((await fixture({search,providerUnavailable:true}).get()).status,503);
 for(const state of [{archived:true},{blocked:true},{lateBlocked:true},{lateHidden:true},{lateWithdrawn:true},{lateAuthor:true},{profileVisibility:[true,false]},{profileVisibility:[false]},{role:"fan"},{role:"player",connection:false}]){
  const denied=fixture({search,...state});assert.equal((await (await denied.get()).json()).highlights.length,0);
  if(state.archived||state.blocked||state.profileVisibility?.[0]===false||state.role)assert.equal(denied.calls.provider,0);
 }
 const inactive=fixture({search,active:[true,false]});
 assert.equal((await inactive.get()).status,403);
 const duplicate=fixture({search:search+"&post="+post});
 assert.equal((await duplicate.get()).status,400);
});

test("catalog media-issue gate uses actual strict owner receipt before signing and again before return",async()=>{
 const ok={data:true,error:null};
 for(const denied of [{data:false,error:null},{data:null,error:null},{data:"true",error:null},{data:true,error:{message:"unavailable"}},"throw"]){
  const before=fixture({mediaReceipts:[denied]});const failure=await before.get();
  assert.equal(failure.status,503);assert.equal((await failure.json()).posts,undefined);assert.equal(before.calls.provider,0);assert.deepEqual(before.mediaCalls,[author]);
  const after=fixture({mediaReceipts:[ok,denied]});const late=await after.get();
  assert.equal(late.status,503);assert.equal((await late.json()).posts,undefined);assert.equal(after.calls.provider,1);assert.deepEqual(after.mediaCalls,[author,author]);
 }
 const good=fixture({mediaReceipts:[ok,ok]});const result=await good.get();
 assert.equal(result.status,200);assert.equal((await result.json()).posts.length,1);assert.deepEqual(good.mediaCalls,[author,author]);
 for(const change of [{preSignHidden:true},{preSignAuthor:true}]){
  const f=fixture({...change,expectSelected:false});const r=await f.get();
  assert.equal(r.status,200);assert.equal((await r.json()).posts.length,0);assert.equal(f.calls.provider,0);assert.deepEqual(f.mediaCalls,[author]);
 }
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {generateKeyPairSync} from "node:crypto";
import ts from "typescript";
import vm from "node:vm";
const path="../lib/hoopreels/";
function load(name,require){
 const source=readFileSync(new URL(path+name+".ts",import.meta.url),"utf8");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};
 vm.runInNewContext(code,{exports,require,URL,Buffer,Date,AbortSignal,fetch});
 return exports;
}
const source=load("video-source",()=>{throw Error("Unexpected module");});
const crypto=await import("node:crypto");
const {muxPilotCatalog}=load("mux-pilot",name=>name==="node:crypto"?crypto:name==="./video-source"?source:(()=>{throw Error("Unexpected module "+name);})());
const postId="11111111-1111-4111-8111-111111111111",viewer="22222222-2222-4222-8222-222222222222";
const entry={postId,assetId:"asset_fixture",playbackId:"playback_fixture",moderationJobId:"moderation_fixture",reviewed:true};
const asset={id:entry.assetId,status:"ready",passthrough:"hc-reel:"+postId,playback_ids:[{id:entry.playbackId,policy:"signed"}],duration:20,tracks:[{type:"video",max_width:1080,max_height:1920}]};
const job={id:entry.moderationJobId,workflow:"moderate",status:"completed",parameters:{asset_id:entry.assetId,on_flagged:{action:"delete_playback_ids"}},outputs:{exceeds_threshold:false}};
const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const env={HOOPREELS_STREAMING_PROVIDER:"mux",HOOPREELS_PILOT_ENABLED:"true",HOOPREELS_PILOT_VIEWERS:viewer,HOOPREELS_MUX_PILOT_ASSETS:JSON.stringify([entry]),MUX_SIGNING_KEY_ID:"signing_fixture",MUX_SIGNING_PRIVATE_KEY:privateKey.export({type:"pkcs8",format:"pem"}),MUX_TOKEN_ID:"fixture",MUX_TOKEN_SECRET:"fixture"};
const now=Date.parse("2026-12-06T00:00:00Z");
function fixture(a=asset,j=job,config=env,redirected=false,reader=undefined){
 const calls=[];
 const read=async(url,opts)=>{
  assert.equal(opts.redirect,"error");assert.equal(opts.cache,"no-store");
  assert.equal(opts.headers.Authorization,"Basic "+Buffer.from("fixture:fixture").toString("base64"));
  calls.push(url);
  const value=url==="https://api.mux.com/video/v1/assets/"+entry.assetId?a:url==="https://api.mux.com/robots/v1/jobs/moderate/"+entry.moderationJobId?j:null;
  assert.ok(value);return {ok:true,redirected,json:async()=>({data:value})};
 };
 return {calls,run:()=>muxPilotCatalog(config,viewer,read,now,reader)};
}
test("reviewed production receipt is bound to one approved-post candidate and signs only its private playback",async()=>{
 for(const a of [asset,{...asset,test:false}]){
  const f=fixture(a);const r=await f.run();
  assert.equal(r.configured,true);assert.equal(r.assets.length,1);assert.equal(f.calls.length,2);
  const s=r.assets[0];assert.equal(s.postId,postId);assert.equal(s.playbackId,entry.playbackId);
  const jwt=new URL(s.hlsUrl).searchParams.get("token"),claims=JSON.parse(Buffer.from(jwt.split(".")[1],"base64url"));
  assert.equal(claims.sub,entry.playbackId);assert.equal(claims.aud,"v");
 }
});
test("test, unbound, mismatched and public assets cannot enter the catalog",async()=>{
 for(const a of [{...asset,test:true},{...asset,test:"false"},{...asset,passthrough:"hc-test:"+postId},{...asset,passthrough:undefined},{...asset,passthrough:"hc-reel:"+viewer},{...asset,playback_ids:[{id:entry.playbackId,policy:"public"}]},{...asset,playback_ids:[...asset.playback_ids,{id:"other_signed_id",policy:"signed"}]},{...asset,status:"preparing"}]){
  assert.equal((await fixture(a).run()).assets.length,0);
 }
});
test("unreviewed, redirected, flagged, incomplete and mismatched moderation receipts fail closed",async()=>{
 for(const j of [{...job,status:"running"},{...job,outputs:{exceeds_threshold:true}},{...job,outputs:{}},{...job,parameters:{...job.parameters,asset_id:"another_asset"}},{...job,parameters:{asset_id:entry.assetId}}]){
  assert.equal((await fixture(asset,j).run()).assets.length,0);
 }
 assert.equal((await fixture(asset,job,env,true).run()).assets.length,0);
 for(const value of [{...entry,reviewed:false},{...entry,unexpected:"field"}]){
  const f=fixture(asset,job,{...env,HOOPREELS_MUX_PILOT_ASSETS:JSON.stringify([value])});
  assert.equal((await f.run()).configured,false);assert.equal(f.calls.length,0);
 }
});

test("retryable provider errors are distinguished from known missing or rejected media",async()=>{
 for(const failed of [
  async()=>{throw new Error("fixture timeout");},
  async()=>new Response("",{status:429}),
  async()=>new Response("",{status:503}),
  async()=>new Response("unreadable"),
 ]){
  const result=await muxPilotCatalog(env,viewer,failed,now);
  assert.equal(result.configured,true);assert.equal(result.assets.length,0);
  assert.equal(result.unavailablePostIds.join(","),postId);
 }
 const missing=await muxPilotCatalog(env,viewer,async()=>new Response("",{status:404}),now);
 assert.equal(missing.assets.length,0);assert.equal(missing.unavailablePostIds.length,0);
 const rejected=await fixture(asset,{...job,outputs:{exceeds_threshold:true}}).run();
 assert.equal(rejected.assets.length,0);assert.equal(rejected.unavailablePostIds.length,0);
});

test("durable catalog permits a verified reader outside the pilot only with both release gates",async()=>{
 const member={...env,HOOPREELS_PILOT_VIEWERS:"",HOOPREELS_CATALOG_ACCEPTED:"true",HOOPREELS_DURABLE_PUBLICATION_ENABLED:"true"};
 for(const [config,reader] of [[member,undefined],[member,postId],[{...member,HOOPREELS_CATALOG_ACCEPTED:"false"},viewer],[{...member,HOOPREELS_DURABLE_PUBLICATION_ENABLED:"false"},viewer]]){
   const f=fixture(asset,job,config,false,reader);
   assert.equal((await f.run()).configured,false);
   assert.equal(f.calls.length,0);
 }
 const accepted=await fixture(asset,job,member,false,viewer).run();
 assert.equal(accepted.assets.length,1);
});

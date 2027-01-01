import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createHash} from "node:crypto";
import * as media from "../lib/server/private-group-media.ts";
import * as bounds from "../lib/server/account-export-media.ts";
import {exportWorkerOrigin} from "../lib/server/account-export-worker-guard.mjs";
const src=readFileSync(new URL("../app/api/hoopchat/private-group-media/route.ts",import.meta.url),"utf8");
const route=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const uuid=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const [owner,group,message,id,object]=[1,2,3,4,5].map(uuid),path=owner+"/"+id+".jpg";
const bytes=new Uint8Array([255,216,255,0,1,2,255,217]),sha256=createHash("sha256").update(bytes).digest("hex");
const ref="fixtureprojectnameab",project="https://"+ref+".supabase.co";
function setup({enabled=true,revoked=false,wrong=false}={}){
 const env={HOOPCHAT_PRIVATE_GROUP_MEDIA_ENABLED:enabled?"true":"false",HOOPCHAT_GROUP_MEDIA_EXPECTED_PROJECT_REF:ref,
  NEXT_PUBLIC_SUPABASE_URL:project,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-service"};
 let rpc=0,reads=0,writes=0;
 const createClient=(url,key,options)=>{
  assert.equal(url,project);
  if(key==="fixture-service")return {rpc(name,params){
   rpc++;
   const data=name==="hoopchat_private_group_media_object"?{id:object,version:"v1"}:
    name==="hoopchat_finalize_private_group_media"?true:null;
   assert.equal(params.p_media,id);
   if(name==="hoopchat_finalize_private_group_media"){assert.equal(params.p_object,object);assert.equal(params.p_version,"v1");assert.equal(params.p_digest,sha256);}
   return {abortSignal:()=>Promise.resolve({data,error:null})};
  }};
  assert.equal(key,"fixture-public");assert.equal(options.global.headers.Authorization,"Bearer fixture");
  return {auth:{getUser:async()=>({data:{user:{id:owner,email_confirmed_at:"fixture"}},error:null})},rpc(name,params){
   rpc++;const data=name==="hoopchat_reserve_private_group_media"?{id,path}:name==="hoopchat_resolve_private_group_media"&&!(revoked&&rpc>1)?{id,path,object,owner,bytes:bytes.length,sha256,mime:"image/jpeg"}:null;
   assert.equal(params.p_group,group);assert.equal(params.p_media,id);
   return {abortSignal:()=>Promise.resolve({data,error:null})};
  }};
 };
 const fetch=async (url,init)=>{
  const u=new URL(url);assert.equal(u.origin,project);assert.equal(init.redirect,"error");
  if(init.method==="POST"){writes++;assert.equal(init.headers.Authorization,"Bearer fixture");assert.equal(init.headers["x-upsert"],"false");assert.ok(u.pathname.endsWith(path));return new Response(null,{status:200});}
  reads++;assert.equal(init.headers.Authorization,"Bearer fixture-service");
  assert.ok(u.pathname.includes("/authenticated/hoopchat-group-private/"));
  return new Response(wrong?new Uint8Array(bytes.length):bytes,{headers:{"Content-Length":String(bytes.length)}});
 };
 const mod={exports:{}};
 new Function("require","module","exports","process","fetch",route)(name=>{
  if(name==="@supabase/supabase-js")return {createClient};
  if(name==="node:crypto")return {createHash};
  if(name.endsWith("account-export-worker-guard.mjs"))return {exportWorkerOrigin};
  if(name.endsWith("/account-export-media"))return bounds;
  if(name.endsWith("/private-group-media"))return media;
  throw Error(name);
 },mod,mod.exports,{env},fetch);
 const make=(method,overrides={})=>new Request("https://app.fixture.invalid/api?group="+group+"&id="+id+(method==="POST"?"&message="+message:""),
  {method,headers:{Authorization:"Bearer fixture",...(method==="POST"?{"Content-Type":"image/jpeg","X-HoopCheck-Media-Bytes":String(bytes.length)}:{}),...overrides},...(method==="POST"?{body:bytes}:{})});
 return {get:()=>mod.exports.GET(make("GET")),post:value=>mod.exports.POST(make("POST",value)),counts:()=>({rpc,reads,writes})};
}
test("disabled group media performs no Auth, Storage, or public response",async()=>{
 const fixture=setup({enabled:false});assert.equal((await fixture.get()).status,404);assert.equal((await fixture.post()).status,404);
 assert.deepEqual(fixture.counts(),{rpc:0,reads:0,writes:0});
});
test("group media POST shares only after exact byte and version verification",async()=>{
 const fixture=setup();const r=await fixture.post();assert.equal(r.status,201);assert.deepEqual(await r.json(),{id,group,message,state:"pending_review"});
 assert.deepEqual(fixture.counts(),{rpc:4,reads:1,writes:1});
 const modern=setup();const accepted=await modern.post({"X-HoopCheck-Media-Receipt":"available-v1"});
 assert.equal(accepted.status,201);assert.deepEqual(await accepted.json(),{id,group,message,state:"available"});
 assert.deepEqual(modern.counts(),{rpc:4,reads:1,writes:1});
 const wrong=setup({wrong:true});assert.equal((await wrong.post()).status,409);
 const oversize=setup();assert.equal((await oversize.post({"X-HoopCheck-Media-Bytes":"4000000"})).status,400);
 assert.deepEqual(oversize.counts(),{rpc:0,reads:0,writes:0});
});
test("group media GET reads verified digest and fails closed when authorization changes during the read",async()=>{
 const fixture=setup();const r=await fixture.get();assert.equal(r.status,200);
 assert.equal(r.headers.get("Cache-Control"),"private, no-store, max-age=0");assert.match(r.headers.get("Content-Disposition"),/^attachment/);
 assert.deepEqual(new Uint8Array(await r.arrayBuffer()),bytes);
 const revoked=setup({revoked:true});assert.equal((await revoked.get()).status,404);
 const wrong=setup({wrong:true});assert.equal((await wrong.get()).status,404);
});

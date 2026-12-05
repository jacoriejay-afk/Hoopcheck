import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import vm from "node:vm";

const compile = source => ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const route = compile(readFileSync(new URL("../../app/api/native2/verification-video-review/route.ts",import.meta.url),"utf8"));
const policy = compile(readFileSync(new URL("./server-media-policy.ts",import.meta.url),"utf8"));
const owner="11111111-1111-4111-8111-111111111111", reviewer="22222222-2222-4222-8222-222222222222", requestId="33333333-3333-4333-8333-333333333333", assetId="44444444-4444-4444-8444-444444444444";
function fixture({enabled=true,role="admin",session=[true,true,true,true],requestOwner=owner,assetOwner=owner,status="pending",assetPath=owner+"/"+assetId+".mp4",expiry="2099-01-01T00:00:00Z",auditError=false,currentStatus="pending",signedError=false}={}){
 const calls={auth:0,role:0,lookup:0,audit:0,sign:0};let sessions=0,reads=0;
 const policyModule={exports:{}},routeModule={exports:{}};
 vm.runInNewContext(policy,{module:policyModule,exports:policyModule.exports,Date});
 const scoped={auth:{async getUser(token){assert.equal(token,"fixture");calls.auth++;return {data:{user:{id:reviewer}},error:null};}},from(table){
  assert.equal(table,"admin_roles");
  return {select(){return this;},eq(key,value){assert.equal(key,"user_id");assert.equal(value,reviewer);return this;},async maybeSingle(){calls.role++;return {data:{role},error:null};}};
 }};
 const admin={from(table){
  const conditions={};
  return {select(){return this;},eq(key,value){conditions[key]=value;return this;},async maybeSingle(){
    calls.lookup++;
    if(table==="player_verification_requests"){assert.equal(conditions.id,requestId);assert.equal(conditions.status,"pending");return {data:{id:requestId,user_id:requestOwner,status:reads++?currentStatus:status},error:null};}
    assert.equal(table,"native2_verification_video_assets");assert.equal(conditions.request_id,requestId);assert.equal(conditions.owner_id,requestOwner);
    return {data:{id:assetId,owner_id:assetOwner,request_id:requestId,private_storage_path:assetPath,expires_at:expiry},error:null};
   },async insert(record){assert.equal(table,"native2_verification_review_access_events");assert.equal(record.reviewer_id,reviewer);assert.equal(record.request_id,requestId);assert.equal(record.asset_id,assetId);calls.audit++;return {error:auditError?Error("fixture"):null};}};
 },storage:{from(bucket){assert.equal(bucket,"native2-verification-videos");return {async createSignedUrl(path,ttl,options){assert.equal(path,assetPath);assert.equal(ttl,60);assert.equal(options.download,"hoopcheck-verification.mp4");assert.equal(calls.audit,1);calls.sign++;return signedError?{error:Error("fixture")}:{data:{signedUrl:"https://fixture.invalid/private"},error:null};}};}}};
 vm.runInNewContext(route,{module:routeModule,exports:routeModule.exports,Date,process:{env:enabled?{NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"fixture-service"}:{}},require(name){
  if(name==="next/server")return {NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
  if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="public"?scoped:admin};
  if(name.endsWith("server-media-policy"))return policyModule.exports;
  if(name.endsWith("media-session"))return {native2MediaSessionAllowed:async(client,token,user)=>{assert.equal(client,scoped);assert.equal(token,"fixture");assert.equal(user.id,reviewer);return session[sessions++]===true;}};
  throw Error("Unexpected module "+name);
 }});
 return {calls,post:(body={requestId},auth="Bearer fixture")=>routeModule.exports.POST({headers:{get:key=>key==="authorization"?auth:null},text:async()=>JSON.stringify(body)})};
}
test("disabled feature and invalid requests never query private records",async()=>{
 for(const [options,body,auth,status] of [[{enabled:false},{requestId},"Bearer fixture",404],[{},{requestId},"",401],[{},{requestId,reviewer:true},"Bearer fixture",400]]){
  const f=fixture(options);assert.equal((await f.post(body,auth)).status,status);assert.equal(f.calls.lookup,0);assert.equal(f.calls.sign,0);
 }
});
test("non-admin, self review, wrong owner, unsafe path and expired evidence are denied",async()=>{
 for(const options of [{role:"moderator"},{role:"player"},{requestOwner:reviewer},{assetOwner:reviewer},{assetPath:"other/file.mp4"},{status:"approved"},{expiry:"2020-01-01T00:00:00Z"},{currentStatus:"rejected"}]){
  const f=fixture(options);assert.notEqual((await f.post()).status,200);assert.equal(f.calls.sign,0);assert.equal(f.calls.audit,0);
 }
});
test("session failures and audit failure prevent signing",async()=>{
 for(const options of [{session:[false]},{session:[true,false]},{session:[true,true,false]},{auditError:true}]){
  const f=fixture(options);assert.notEqual((await f.post()).status,200);assert.equal(f.calls.sign,0);
 }
});
test("valid admin receives audited private attachment, never an approval",async()=>{
 const f=fixture();const result=await f.post();assert.equal(result.status,200);assert.equal(result.body.expiresIn,60);assert.equal(result.headers["Cache-Control"],"private, no-store");assert.equal(f.calls.sign,1);assert.equal(f.calls.audit,1);assert.equal(f.calls.role,4);assert.equal("approved" in result.body,false);
 const bad=fixture({signedError:true});assert.equal((await bad.post()).status,503);assert.equal(bad.calls.audit,1);
});

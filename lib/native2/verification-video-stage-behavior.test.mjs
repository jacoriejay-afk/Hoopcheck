import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import vm from "node:vm";
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const route=compile(readFileSync(new URL("../../app/api/native2/verification-video-stage/route.ts",import.meta.url),"utf8"));
const reader=compile(readFileSync(new URL("../server/read-json-body.ts",import.meta.url),"utf8"));
const owner="11111111-1111-4111-8111-111111111111",requestId="22222222-2222-4222-8222-222222222222",reservationId="33333333-3333-4333-8333-333333333333";
const valid={requestId,contentType:"video/mp4",size:1024,consent:true};
function fixture({enabled=true,session=[true,true],reserve=true,wrongPath=false,signError=false}={}){
 const calls={auth:0,reserve:0,sign:0};let sessions=0;
 const readerModule={exports:{}},routeModule={exports:{}};
 vm.runInNewContext(reader,{module:readerModule,exports:readerModule.exports,TextDecoder});
 const scoped={auth:{async getUser(token){assert.equal(token,"fixture");calls.auth++;return {data:{user:{id:owner}},error:null};}}};
 const path=owner+"/"+reservationId+".mp4";
 const admin={async rpc(name,p){assert.equal(name,"reserve_native2_verification_staging");assert.equal(p.p_owner,owner);assert.equal(p.p_request,requestId);assert.equal(p.p_reservation,reservationId);assert.equal(p.p_type,"video/mp4");assert.equal(p.p_size,1024);calls.reserve++;return {data:reserve?(wrongPath?"foreign/file.mp4":path):null,error:null};},storage:{from(bucket){assert.equal(bucket,"native2-verification-staging");return {async createSignedUploadUrl(value,options){assert.equal(value,path);assert.equal(options.upsert,false);calls.sign++;return signError?{error:Error("fixture")}:{data:{token:"upload-fixture",path},error:null};}};}}};
 vm.runInNewContext(route,{module:routeModule,exports:routeModule.exports,process:{env:enabled?{NATIVE2_VERIFICATION_VIDEO_STAGING_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}:{}},require(name){
 if(name==="node:crypto")return {randomUUID:()=>reservationId};
 if(name==="next/server")return {NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
 if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="public"?scoped:admin};
 if(name.endsWith("read-json-body"))return readerModule.exports;
 if(name.endsWith("media-session"))return {native2MediaSessionAllowed:async(client,token,user)=>{assert.equal(client,scoped);assert.equal(token,"fixture");assert.equal(user.id,owner);return session[sessions++]===true;}};
 throw Error("Unexpected import "+name);
 }});
 return {calls,post:(body=valid,token="Bearer fixture")=>routeModule.exports.POST(new Request("https://fixture.invalid",{method:"POST",headers:{authorization:token},body:JSON.stringify(body)}))};
}
test("default off, invalid consent/size/type or caller identity cannot reserve or sign",async()=>{
 for(const [opts,body,status] of [[{enabled:false},valid,404],[{}, {...valid,consent:false},400],[{}, {...valid,size:52428801},400],[{}, {...valid,contentType:"image/png"},400],[{}, {...valid,owner},400]]){
  const f=fixture(opts);assert.equal((await f.post(body)).status,status);assert.equal(f.calls.reserve,0);assert.equal(f.calls.sign,0);
 }
});
test("session denial, quota denial and mismatched path never sign",async()=>{
 for(const options of [{session:[false]},{session:[true,false]},{reserve:false},{wrongPath:true}]){
  const f=fixture(options);assert.notEqual((await f.post()).status,200);assert.equal(f.calls.sign,0);
 }
});
test("valid reservation only grants private staging, not finalized evidence",async()=>{
 const f=fixture();const r=await f.post();assert.equal(r.status,200);assert.equal(r.body.state,"staging_only");assert.equal(r.body.bucket,"native2-verification-staging");assert.equal(r.body.expiresIn,7200);assert.equal(r.headers["Cache-Control"],"private, no-store");assert.equal(f.calls.sign,1);
 const bad=fixture({signError:true});assert.equal((await bad.post()).status,503);
});

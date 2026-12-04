import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const code=ts.transpileModule(readFileSync(new URL("../app/api/hoopfeed/story-video-upload/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222";
const input={id,content_type:"video/mp4",size:100,duration_ms:1000},path="story-quarantine/"+owner+"/"+id+".mp4";
function fixture({enabled=true,claims={role:"authenticated"},mfa=false,revokeAt=Infinity,moderation="normal",subscriptionError=false,existing=false}={}){
 const calls={eligibility:0,privileged:0,tickets:0};
 const token="fixture."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".fixture";
 const response=(body,options={})=>({body,status:options.status??200});
 const scoped={auth:{getUser:async()=>({data:{user:{id:owner,email_confirmed_at:"2026-01-01"}},error:null})},rpc:async name=>name==="confirm_active_account_session"?{data:++calls.eligibility<revokeAt,error:null}:{data:null,error:null},from(table){return {select(){return this},eq(){return this},maybeSingle:async()=>table==="profiles"?{data:{account_type:"player",moderation_status:moderation},error:null}:{data:{plan:"pro"},error:subscriptionError?{}:null}}}};
 const job={id,owner_id:owner,object_path:path,content_type:input.content_type,size_bytes:input.size,declared_duration_ms:input.duration_ms,state:"awaiting_upload"};
 const admin={from(table){assert.equal(table,"hoop_story_video_jobs");calls.privileged++;return {upsert:async()=>({error:null}),select(){return this},eq(){return this},update(){return this},maybeSingle:async()=>({data:job,error:null})}},storage:{getBucket:async()=>({data:{public:false},error:null}),from(){return {list:async()=>({data:existing?[{name:id+".mp4",metadata:{}}]:[],error:null}),createSignedUploadUrl:async()=>{calls.tickets++;return {data:{token:"fixture-ticket"},error:null}}}}}};
 const exports={};vm.runInNewContext(code,{exports,Date,atob,process:{env:{HOOPCHECK_VIDEO_STORY_STAGING_ENABLED:enabled?"true":"false",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"pub",SUPABASE_SERVICE_ROLE_KEY:"service"}},require(name){if(name==="next/server")return {NextResponse:{json:response}};if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="pub"?scoped:admin};if(name.endsWith("membership-tier"))return {getHoopCheckEntitlements:()=>({canWriteHoopFeed:true})};if(name.endsWith("mfa-core"))return {assuranceForVerifiedUser:()=>({required:mfa})};if(name.endsWith("story-video-staging"))return {validateStoryVideoInput:()=>input,storyVideoPath:()=>path,storyVideoMetadataMatches:()=>true};if(name.endsWith("read-json-body"))return {readJsonBody:async()=>input,RequestBodyError:class extends Error{}};throw Error("Unexpected module "+name)}});
 return {calls,post:()=>exports.POST({headers:{get:()=>"Bearer "+token}})};
}
test("disabled staging never issues tickets",async()=>{const f=fixture({enabled:false});assert.equal((await f.post()).status,503);assert.equal(f.calls.privileged,0);});
test("invalid claims, MFA, moderation or entitlement error never reaches privileged writes",async()=>{for(const options of [{claims:{role:"anon"}},{claims:{role:"authenticated",client_id:"oauth"}},{claims:{role:"authenticated",is_anonymous:true}},{mfa:true},{moderation:"suspended"},{subscriptionError:true},{revokeAt:1}]){const f=fixture(options);assert.equal((await f.post()).status,403);assert.equal(f.calls.privileged,0);assert.equal(f.calls.tickets,0);}});
test("same eligible caller receives private ticket; revocation after signing suppresses response",async()=>{const f=fixture();const r=await f.post();assert.equal(r.status,200);assert.equal(r.body.token,"fixture-ticket");assert.equal(f.calls.eligibility,5);const g=fixture({revokeAt:5});const denied=await g.post();assert.equal(g.calls.tickets,1);assert.equal(denied.status,403);assert.equal(denied.body.token,undefined);});
test("late revocation suppresses staging acknowledgment as well",async()=>{const f=fixture({existing:true,revokeAt:5});const r=await f.post();assert.equal(r.status,403);assert.equal(r.body.state,undefined);assert.equal(f.calls.tickets,0);});

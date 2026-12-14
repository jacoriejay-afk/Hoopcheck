import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
import vm from "node:vm";
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const route=compile(readFileSync(new URL("../../app/api/native2/arena-checkin-review/route.ts",import.meta.url),"utf8"));
const reader=compile(readFileSync(new URL("../server/read-json-body.ts",import.meta.url),"utf8"));
const reviewer="11111111-1111-4111-8111-111111111111",checkinId="22222222-2222-4222-8222-222222222222",attestationId="33333333-3333-4333-8333-333333333333";
const valid={checkinId,decision:"verified",attestationId};
function fixture({enabled=true,role="admin",sessions=[true,true],outcome="verified"}={}){
 let calls=0,index=0;
 const readerModule={exports:{}},routeModule={exports:{}};
 vm.runInNewContext(reader,{module:readerModule,exports:readerModule.exports,TextDecoder});
 const scoped={auth:{async getUser(token){assert.equal(token,"fixture");return {data:{user:{id:reviewer}},error:null};}},async rpc(name){assert.equal(name,"get_current_user_admin_role");return {data:role};}};
 const admin={async rpc(name,params){calls++;assert.equal(name,"review_native2_arena_attendance");assert.equal(params.p_reviewer,reviewer);assert.equal(params.p_checkin,checkinId);assert.equal(params.p_attestation,params.p_decision==="verified"?attestationId:null);return {data:outcome};}};
 vm.runInNewContext(route,{module:routeModule,exports:routeModule.exports,process:{env:enabled?{NATIVE2_ARENA_REVIEW_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}:{}},require(name){
 if(name==="next/server")return {NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
 if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="public"?scoped:admin};
 if(name.endsWith("read-json-body"))return readerModule.exports;
 if(name.endsWith("media-session"))return {native2MediaSessionAllowed:async()=>sessions[index++]===true};
 throw Error("Unexpected import "+name);
 }});
 return {count:()=>calls,post:(body=valid)=>routeModule.exports.POST(new Request("https://fixture.invalid",{method:"POST",headers:{authorization:"Bearer fixture"},body:JSON.stringify(body)}))};
}
test("held flag, missing evidence, spoofed reviewer, moderator and revoked session cannot review",async()=>{
 for(const [opts,body,status] of [[{enabled:false},valid,404],[{}, {checkinId,decision:"verified"},400],[{}, {...valid,reviewer},400],[{role:"moderator"},valid,403],[{sessions:[true,false]},valid,403]]){
  const f=fixture(opts);assert.equal((await f.post(body)).status,status);assert.equal(f.count(),0);
 }
});
test("only authoritative database decision confirms attendance",async()=>{
 const ok=fixture();assert.equal((await ok.post()).body.status,"verified");
 const denied=fixture({outcome:null});assert.equal((await denied.post()).status,409);
 const rejected=fixture({outcome:"rejected"});assert.equal((await rejected.post({checkinId,decision:"rejected"})).body.status,"rejected");
});

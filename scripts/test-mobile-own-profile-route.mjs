import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
function compile(path,imports){
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};new Function("require","module","exports",code)(imports,m,m.exports);return m.exports;
}
const mfa=compile("../lib/auth/mfa-core.ts",()=>{throw Error("Unexpected import");});
function fixture(opts={}){
 const calls=[],token=Buffer.from("{}").toString("base64url")+"."+Buffer.from(JSON.stringify({sub:owner,exp:Math.floor(Date.now()/1000)+3600,aal:opts.aal??"aal1"})).toString("base64url")+".signature";
 const user={id:owner,is_anonymous:opts.anonymous===true,factors:opts.mfa?[{id:other,status:"verified",factor_type:"totp"}]:[]};
 const row={id:opts.foreign?other:owner,display_name:"Fixture",account_type:"player",current_country:"Own private country",moderation_status:opts.moderation??"normal",birthdate:"PRIVATE",moderation_note:"PRIVATE"};
 const db={
 auth:{getUser:async t=>{assert.equal(t,token);calls.push("auth");return {data:{user:opts.invalid?null:user},error:null};},getClaims:async t=>{assert.equal(t,token);calls.push("claims");return {data:{claims:{sub:opts.claimOwner??owner,role:opts.role??"authenticated",is_anonymous:opts.anonymousClaim===true}},error:null};}},
 rpc:async name=>{calls.push(name);if(name==="confirm_active_account_session")return {data:opts.active!==false,error:opts.activeError?Error("unavailable"):null};assert.equal(name,"get_own_profile");return opts.rpcError?{data:null,error:{code:opts.rpcError}}:{data:row,error:null};},
 from:table=>{assert.equal(table,"profiles");calls.push("legacy");return {select:fields=>{assert.ok(!fields.includes("birthdate")&&!fields.includes("moderation_note"));return {eq:(key,id)=>{assert.equal(key,"id");assert.equal(id,owner);return {maybeSingle:async()=>({data:opts.readError?null:row,error:opts.readError?Error("PRIVATE"):null})};}};}};}
 };
 const {GET}=compile("../app/api/mobile/own-profile/route.ts",name=>{
 if(name==="next/server")return {NextResponse:{json:(data,init)=>Response.json(data,init)}};
 if(name==="@supabase/supabase-js")return {createClient:(url,key,options)=>{assert.equal(url,"https://fixture.example");assert.equal(key,"public-fixture");assert.equal(options.global.headers.Authorization,"Bearer "+token);return db;}};
 if(name.endsWith("mfa-core"))return mfa;throw Error(name);
 });
 process.env.NEXT_PUBLIC_SUPABASE_URL="https://fixture.example";process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="public-fixture";
 return {calls,get:(auth="Bearer "+token)=>GET(new Request("https://fixture.example/api/mobile/own-profile?id="+other,{headers:{authorization:auth}}))};
}
test("owner route rejects invalid, anonymous, mismatched, MFA-required and revoked callers before profile access",async()=>{
 for(const opts of [{invalid:true},{anonymous:true},{anonymousClaim:true},{role:"anon"},{claimOwner:other},{mfa:true},{active:false},{activeError:true}]){
 const f=fixture(opts),r=await f.get();assert.ok([401,403].includes(r.status));assert.equal(r.headers.get("cache-control"),"private, no-store");assert.ok(!f.calls.includes("get_own_profile")&&!f.calls.includes("legacy"));
 }
 const f=fixture();assert.equal((await f.get("Basic bad")).status,401);assert.deepEqual(f.calls,[]);
});
test("owner-only response projects permitted fields and ignores requested foreign ID",async()=>{
 for(const opts of [{},{mfa:true,aal:"aal2"},{rpcError:"PGRST202"}]){
 const f=fixture(opts),r=await f.get();assert.equal(r.status,200);assert.deepEqual(await r.json(),{owner,profile:{id:owner,display_name:"Fixture",account_type:"player",current_country:"Own private country",moderation_status:"normal"}});assert.equal(f.calls.includes("legacy"),opts.rpcError==="PGRST202");
 }
});
test("permission and transport errors do not fall back; foreign or suspended rows never escape",async()=>{
 for(const opts of [{rpcError:"42501"},{rpcError:"57014"},{rpcError:"PGRST202",readError:true},{foreign:true},{foreign:true,rpcError:"PGRST202"},{moderation:"suspended"},{moderation:"banned",rpcError:"PGRST202"}]){
 const f=fixture(opts),r=await f.get();assert.ok([403,503].includes(r.status));if(opts.rpcError!=="PGRST202")assert.ok(!f.calls.includes("legacy"));assert.ok(!(await r.text()).includes("PRIVATE"));
 }
});

import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const core={exports:{}};
vm.runInNewContext(compile(read("../auth/mfa-core.ts")),{exports:core.exports,module:core,Date,atob});
const m={exports:{}};
vm.runInNewContext(compile(read("./media-session.ts")),{exports:m.exports,module:m,Date,atob,require:name=>{if(name.endsWith("mfa-core"))return core.exports;throw Error("Unexpected import");}});
const allow=m.exports.native2MediaSessionAllowed;
const id="11111111-1111-4111-8111-111111111111",factor="22222222-2222-4222-8222-222222222222";
const user={id,email_confirmed_at:"2026-01-01T00:00:00Z",factors:[]};
const jwt=(claims={})=>"fixture."+Buffer.from(JSON.stringify({sub:id,exp:Math.floor(Date.now()/1000)+3600,role:"authenticated",aal:"aal1",...claims})).toString("base64url")+".fixture";
function db(active=true,status="normal",error=null){
 return {rpc:async name=>{assert.equal(name,"confirm_active_account_session");return {data:active,error};},from:table=>{assert.equal(table,"profiles");return {select:field=>{assert.equal(field,"moderation_status");return {eq:(key,value)=>{assert.equal(key,"id");assert.equal(value,id);return {maybeSingle:async()=>({data:{moderation_status:status},error})}}}}}}};
}
test("real assurance helper denies malformed/expired/foreign, anonymous, service and OAuth claims",async()=>{
 assert.equal(await allow(db(),jwt(),user),true);
 for(const token of ["invalid",jwt({exp:0}),jwt({sub:factor}),jwt({role:"service_role"}),jwt({is_anonymous:true}),jwt({client_id:"fixture"})])assert.equal(await allow(db(),token,user),false);
});
test("requires opted-in MFA, confirmed identity, active database session and normal account",async()=>{
 const enrolled={...user,factors:[{id:factor,factor_type:"totp",status:"verified"}]};
 assert.equal(await allow(db(),jwt(),enrolled),false);
 assert.equal(await allow(db(),jwt({aal:"aal2"}),enrolled),true);
 for(const u of [{...user,email_confirmed_at:null},{...user,is_anonymous:true}])assert.equal(await allow(db(),jwt(),u),false);
 for(const client of [db(false),db(null),db(true,"suspended"),db(true,null),db(true,"normal",Error("unavailable"))])assert.equal(await allow(client,jwt(),user),false);
});

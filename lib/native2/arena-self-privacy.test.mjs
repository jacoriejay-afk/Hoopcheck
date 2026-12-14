import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
const ts=createRequire(import.meta.url)("typescript");
const source=readFileSync(new URL("../../app/api/native2/arena-self-privacy/route.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",game="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333";
const row={gameId:game,recordedAt:"2026-12-10T00:00:00Z",status:"self_reported"};
function fixture({body={action:"export"},enabled=true,identity=true,sessions=[true,true],result={mode:"self_reported",records:[row],hasMore:false},error=null}={}){
 const calls=[],exports={};let session=0;
 const scoped={auth:{getUser:async()=>({data:{user:identity?{id:owner}:null},error:null})}};
 const admin={rpc:async(name,params)=>{calls.push([name,params]);return{data:result,error};}};
 vm.runInNewContext(code,{exports,Date,process:{env:{NATIVE2_ARENA_SELF_PRIVACY_ENABLED:enabled?"true":"false",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}},require(name){
  if(name==="next/server")return{NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
  if(name==="@supabase/supabase-js")return{createClient:(_,key)=>key==="public"?scoped:admin};
  if(name.endsWith("media-session"))return{native2MediaSessionAllowed:async()=>sessions[session++]===true};
  if(name.endsWith("read-json-body"))return{readJsonBody:async()=>body,RequestBodyError:class extends Error{}};
  throw Error(name);
 }});
 return{calls,run:()=>exports.POST({headers:{get:()=>"Bearer fixture"}})};
}
test("default off, invalid owner input and unconfirmed deletion do not reach RPC",async()=>{
 for(const [options,status] of [[{enabled:false},404],[{identity:false},401],[{sessions:[false]},403],[{body:{action:"export",owner:other}},400],[{body:{action:"delete_one",gameId:game,confirm:false}},400],[{body:{action:"delete_all"}},400]]){
  const f=fixture(options);assert.equal((await f.run()).status,status);assert.equal(f.calls.length,0);
 }
});
test("individual deletion is bound to authenticated owner and exact game",async()=>{
 const f=fixture({body:{action:"delete_one",gameId:game,confirm:true},result:{mode:"self_reported",deleted:1}});
 const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.deleted,1);
 assert.equal(f.calls[0][0],"manage_native2_arena_self_privacy");
 assert.equal(f.calls[0][1].p_owner,owner);assert.equal(f.calls[0][1].p_game,game);
 assert.equal(r.headers["Cache-Control"],"private, no-store");
});
test("privacy export does not require a paid membership and strips extraneous fields",async()=>{
 const f=fixture({result:{mode:"self_reported",records:[{...row,owner:other,latitude:42}],hasMore:false}});
 const r=await f.run();assert.equal(r.status,200);assert.equal(JSON.stringify(r.body.records),JSON.stringify([row]));assert.equal(r.body.nextCursor,null);
});
test("revoked session after RPC and malformed receipts are not exposed",async()=>{
 for(const [options,status] of [[{sessions:[true,false]},403],[{result:{mode:"self_reported",records:[{...row,status:"verified"}],hasMore:false}},503],[{body:{action:"delete_one",gameId:game,confirm:true},result:{mode:"self_reported",deleted:2}},503]]){
  const r=await fixture(options).run();assert.equal(r.status,status);assert.equal("records" in r.body,false);assert.equal("deleted" in r.body,false);
 }
});
test("web and native individual removal require selecting a visible record",()=>{
 for(const path of ["../../app/account/attendance-privacy/page.tsx","../../apps/mobile/app/account/attendance-privacy.tsx"]){
  const s=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(s,/selected!==action\.gameId/);assert.match(s,/records\.some\(record=>record\.gameId===action\.gameId\)/);assert.match(s,/Confirm removal/);assert.match(s,/Select for removal/);
 }
});

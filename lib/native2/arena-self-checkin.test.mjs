import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {test} from "node:test";
import vm from "node:vm";
const ts=createRequire(import.meta.url)("typescript");
const source=readFileSync(process.env.HC_SELF_CHECKIN_ROUTE_FIXTURE??new URL("../../app/api/native2/arena-self-checkin/route.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",gameId="22222222-2222-4222-8222-222222222222";
const submit={action:"checkin",gameId,consent:true};
function fixture({body=submit,enabled=true,token="Bearer fixture",role="player",entitled=true,sessions=[true,true,true],dbResult="self_reported",gameVisible=true,historyRows=[{game_id:gameId,recorded_at:"2026-12-10T00:00:00Z"}],dbError=false}={}){
 const calls={reads:[],writes:[],session:0};
 const rows={profiles:{account_type:role},membership_entitlements:{plan:"premium"},fan_live_games:gameVisible?{id:gameId}:null};
 const scoped={auth:{getUser:async()=>({data:{user:{id:owner}},error:null})},from(table){
  assert.ok(Object.hasOwn(rows,table));const q={select(){return q},eq(){return q},async maybeSingle(){return{data:rows[table],error:null}}};return q;
 }};
 const admin={from(table){assert.equal(table,"native2_arena_self_checkins");const q={select(fields){assert.equal(fields,"game_id,recorded_at");return q},eq(key,value){calls.reads.push([key,value]);return q},order(){return q},async limit(n){assert.equal(n,50);return{data:historyRows,error:dbError?Error("fixture"):null}}};return q;},
  async rpc(name,args){assert.equal(name,"request_native2_arena_self_checkin");calls.writes.push(args);return{data:dbResult,error:dbError?Error("fixture"):null}}
 };
 const exports={};
 vm.runInNewContext(code,{exports,Date,process:{env:{NATIVE2_ARENA_SELF_CHECKIN_ENABLED:enabled?"true":"false",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}},require(name){
  if(name==="next/server")return{NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
  if(name==="@supabase/supabase-js")return{createClient:(_,key)=>key==="public"?scoped:admin};
  if(name.endsWith("media-session"))return{native2MediaSessionAllowed:async()=>sessions[calls.session++]===true};
  if(name.endsWith("membership-tier"))return{getHoopCheckEntitlements:()=>({canUseLiveGameHub:entitled})};
  if(name.endsWith("read-json-body"))return{readJsonBody:async()=>body,RequestBodyError:class extends Error{}};
  throw Error(name);
 }});
 return{calls,run:()=>exports.POST({headers:{get:()=>token}})};
}
test("independent default-off switch prevents all reads and writes",async()=>{const f=fixture({enabled:false});assert.equal((await f.run()).status,404);assert.equal(f.calls.session,0);assert.equal(f.calls.writes.length,0);});
test("missing bearer cannot submit",async()=>{const f=fixture({token:null});assert.equal((await f.run()).status,401);assert.equal(f.calls.writes.length,0);});
for(const [name,body] of [["no consent",{...submit,consent:false}],["invalid fixture",{...submit,gameId:"invalid"}],["forged status",{...submit,status:"verified"}],["foreign owner",{...submit,owner}],["venue override",{...submit,venueId:owner}],["coordinates",{...submit,latitude:1}],["history foreign owner",{action:"history",owner}]])test("rejects "+name,async()=>{const f=fixture({body});assert.equal((await f.run()).status,400);assert.equal(f.calls.writes.length,0);assert.equal(f.calls.reads.length,0);});
for(const [name,options] of [["role",{role:"coach"}],["entitlement",{entitled:false}],["revoked before mutation",{sessions:[true,false]}],["invisible game",{gameVisible:false}]])test("blocks "+name,async()=>{const f=fixture(options);assert.equal((await f.run()).status,403);assert.equal(f.calls.writes.length,0);});
test("successful self check-in never contacts venue or verified storage",async()=>{const f=fixture();const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.status,"self_reported");assert.equal(r.body.mode,"self_reported");assert.equal(r.headers["Cache-Control"],"private, no-store");assert.equal(f.calls.writes.length,1);assert.equal(f.calls.writes[0].p_owner,owner);assert.equal(f.calls.writes[0].p_game,gameId);});
for(const [dbResult,status] of [[null,409],["verified",409],["pending",409],["rate_limited",429]])test("authoritative result "+dbResult,async()=>{const f=fixture({dbResult});assert.equal((await f.run()).status,status);});
test("database error remains closed",async()=>{assert.equal((await fixture({dbError:true}).run()).status,503);});
test("history is private, bounded and always labeled unverified",async()=>{const f=fixture({body:{action:"history"},historyRows:[{game_id:gameId,recorded_at:"2026-12-10T00:00:00Z",status:"verified",user_id:"unexpected"}]});const r=await f.run();assert.equal(r.status,200);assert.deepEqual(f.calls.reads,[["user_id",owner]]);assert.equal(r.body.attendance[0].status,"self_reported");assert.equal("user_id" in r.body.attendance[0],false);assert.equal(f.calls.writes.length,0);});
test("history rejects malformed rows and account changes",async()=>{for(const options of [{historyRows:[{game_id:gameId,recorded_at:"bad"}]},{sessions:[true,true,false]}]){const f=fixture({body:{action:"history"},...options});const r=await f.run();assert.ok([403,503].includes(r.status));assert.equal("attendance" in r.body,false);}});

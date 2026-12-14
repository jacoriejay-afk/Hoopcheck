import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {test} from "node:test";
import vm from "node:vm";
const ts=createRequire(import.meta.url)("typescript");
const source=readFileSync(process.env.HC_SELF_CHECKIN_ROUTE_FIXTURE??new URL("../../app/api/native2/arena-self-checkin/route.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",gameId="22222222-2222-4222-8222-222222222222";
const logo={};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../../apps/mobile/src/native/arenaLogo.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:logo,URL});
const helper={};
const helperSource=readFileSync(new URL("./arena-self-fixtures.ts",import.meta.url),"utf8");
vm.runInNewContext(ts.transpileModule(helperSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:helper,Date,Map,Set});
const home="33333333-3333-4333-8333-333333333333",away="44444444-4444-4444-8444-444444444444";
const now=Date.parse("2026-12-10T00:00:00Z"),at=h=>new Date(now+h*3600000).toISOString();
const eligibleGame={id:gameId,team_id:home,opponent_team_id:away,opponent_name:"Away",league_name:"Fixture league",status:"scheduled",scheduled_at:at(0),started_at:null,ends_at:null};
const submit={action:"checkin",gameId,consent:true};
function fixture({body=submit,enabled=true,token="Bearer fixture",role="player",entitled=true,sessions=[true,true,true],dbResult="self_reported",gameVisible=true,historyRows=[{game_id:gameId,recorded_at:"2026-12-10T00:00:00Z"}],dbError=false,statusRow=null,fixtureRows=[],fixtureError=false,teamRows=[]}={}){
 const calls={reads:[],writes:[],session:0,scoped:[]};
 const rows={profiles:{account_type:role},membership_entitlements:{plan:"premium"},fan_live_games:gameVisible?{id:gameId}:null};
 const scoped={auth:{getUser:async()=>({data:{user:{id:owner}},error:null})},from(table){
  assert.ok(Object.hasOwn(rows,table)||table==="teams"||table==="womens_teams");calls.scoped.push(table);
  const q={select(){return q},eq(){return q},in(){return q},gte(){return q},lte(){return q},is(){return q},order(){return q},async maybeSingle(){return{data:rows[table],error:null}},async limit(n){assert.equal(n,100);return{data:fixtureRows,error:fixtureError?Error("fixture"):null}},then(resolve,reject){return Promise.resolve({data:table==="fan_live_games"?fixtureRows:teamRows,error:table==="fan_live_games"&&fixtureError?Error("fixture"):null}).then(resolve,reject)}};return q;
 }};
 const admin={from(table){assert.equal(table,"native2_arena_self_checkins");const q={select(fields){assert.equal(fields,body.action==="status"?"game_id":"game_id,recorded_at");return q},eq(key,value){calls.reads.push([key,value]);return q},order(){return q},async limit(n){assert.equal(n,50);return{data:historyRows,error:dbError?Error("fixture"):null}},async maybeSingle(){assert.equal(body.action,"status");return{data:statusRow,error:dbError?Error("fixture"):null}}};return q;},
  async rpc(name,args){assert.equal(name,"request_native2_arena_self_checkin");calls.writes.push(args);return{data:dbResult,error:dbError?Error("fixture"):null}}
 };
 const exports={};
 class Clock extends Date{static now(){return now;}}
 vm.runInNewContext(code,{exports,Date:Clock,process:{env:{NATIVE2_ARENA_SELF_CHECKIN_ENABLED:enabled?"true":"false",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}},require(name){
  if(name==="next/server")return{NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
  if(name==="@supabase/supabase-js")return{createClient:(_,key)=>key==="public"?scoped:admin};
  if(name.endsWith("arena-self-fixtures"))return helper;
  if(name.endsWith("arenaLogo"))return logo;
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

test("eligible discovery filters expired, future, cancelled and malformed windows using server time",async()=>{
 const f=fixture({body:{action:"eligible"},fixtureRows:[eligibleGame,{...eligibleGame,id:home,status:"cancelled"},{...eligibleGame,id:away,scheduled_at:at(2)},{...eligibleGame,id:owner,ends_at:at(-1)}],teamRows:[{id:home,name:"Home club"},{id:away,name:"Away club"}]});
 const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.games.length,1);assert.equal(r.body.games[0].homeName,"Home club");assert.equal(r.body.games[0].awayName,"Away club");assert.equal(f.calls.writes.length,0);assert.equal(f.calls.reads.length,0);
});
test("eligible reads fail closed on revoked session, query failure or forged owner",async()=>{
 for(const [opts,status] of [[{sessions:[true,false]},403],[{fixtureError:true},503],[{body:{action:"eligible",owner}},400]]){
  const f=fixture({body:{action:"eligible"},...opts});assert.equal((await f.run()).status,status);assert.equal(f.calls.writes.length,0);
 }
});
test("history enriches only using scoped fixture and team metadata and never promotes status",async()=>{
 const f=fixture({body:{action:"history"},fixtureRows:[eligibleGame],teamRows:[{id:home,name:"Home club"}]});
 const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.attendance[0].game.homeName,"Home club");assert.equal(r.body.attendance[0].status,"self_reported");assert.deepEqual(f.calls.reads,[["user_id",owner]]);assert.ok(f.calls.scoped.includes("fan_live_games"));assert.equal(f.calls.writes.length,0);
});
test("history preserves private record even when fixture metadata is not visible",async()=>{
 const f=fixture({body:{action:"history"},fixtureRows:[],fixtureError:true});const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.attendance[0].game,null);assert.equal(r.body.attendance[0].status,"self_reported");
});

test("history exposes only first-party public raster logo URLs",async()=>{
 const good="https://fixture.invalid/storage/v1/object/public/team-logos/a.png";
 const bad="https://tracker.invalid/storage/v1/object/public/team-logos/b.png";
 const f=fixture({body:{action:"history"},fixtureRows:[eligibleGame],teamRows:[{id:home,name:"Home",logo_url:good},{id:away,name:"Away",logo_url:bad}]});
 const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.attendance[0].game.homeLogoUrl,good);assert.equal(r.body.attendance[0].game.awayLogoUrl,null);
});

test("exact game status uses only the verified owner and can confirm a record outside history",async()=>{
 for(const [statusRow,status] of [[{game_id:gameId,user_id:"not returned"},"self_reported"],[null,"not_recorded"]]){
  const f=fixture({body:{action:"status",gameId},statusRow,historyRows:[],gameVisible:false});
  const r=await f.run();assert.equal(r.status,200);
  assert.equal(JSON.stringify(r.body),JSON.stringify({mode:"self_reported",gameId,status}));
  assert.equal(r.headers["Cache-Control"],"private, no-store");
  assert.deepEqual(f.calls.reads,[["user_id",owner],["game_id",gameId]]);
  assert.ok(!f.calls.scoped.includes("fan_live_games"),"Status does not fetch fixture metadata");
  assert.equal(f.calls.writes.length,0);
 }
});
test("exact status rejects a forged owner, foreign receipt, DB error and revoked sessions",async()=>{
 const base={body:{action:"status",gameId}};
 for(const [options,status] of [
  [{body:{action:"status",gameId,owner}},400],[{body:{action:"status",gameId:"invalid"}},400],
  [{statusRow:{game_id:home}},503],[{dbError:true},503],[{sessions:[true,true,false]},403],[{role:"coach"},403],[{entitled:false},403],
 ]){
  const f=fixture({...base,...options});const res=await f.run();assert.equal(res.status,status);
  assert.equal("status" in res.body,false);assert.equal(f.calls.writes.length,0);
 }
});

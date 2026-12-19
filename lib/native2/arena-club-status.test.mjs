import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {test} from "node:test";
import vm from "node:vm";
const ts=createRequire(import.meta.url)("typescript");
const source=readFileSync(new URL("../../app/api/native2/arena-club-status/route.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",teamId="22222222-2222-4222-8222-222222222222",gameId="33333333-3333-4333-8333-333333333333",venueId="44444444-4444-4444-8444-444444444444",other="55555555-5555-4555-8555-555555555555";
const game={id:gameId,team_id:teamId,opponent_name:"Away club",scheduled_at:"2026-12-10T00:00:00Z",status:"scheduled"};
function fixture({enabled=true,body={teamId},role="manager",claims=[true,true],claimDirectories=["men","men"],clubRows=[{id:teamId,active:true,basketball_type:"mens"},{id:teamId,active:true,basketball_type:"mens"}],sessions=[true,true],games=[game],venues=[{game_id:gameId,venue_id:venueId,enabled:true}],issuers=[{venue_id:venueId}]}={}){
 const calls={admin:[],filters:[],session:0,claim:0,club:0};
 const scoped={auth:{getUser:async()=>({data:{user:{id:owner}},error:null})},from(table){
  assert.ok(["profiles","profile_claim_requests","teams"].includes(table));
  const q={select(){return q},eq(k,v){calls.filters.push([table,k,v]);return q},async maybeSingle(){return{data:table==="teams"?clubRows[calls.club++]:{account_type:role},error:null}},async limit(){return{data:claims[calls.claim]?[{entity_id:teamId,team_directory:claimDirectories[calls.claim++]}]:(calls.claim++,[]),error:null}}};return q;
 }};
 const admin={from(table){
  assert.ok(["fan_live_games","native2_arena_game_venues","native2_arena_attestation_issuers"].includes(table));calls.admin.push(table);
  const q={select(){return q},eq(k,v){calls.filters.push([table,k,v]);return q},in(k,v){calls.filters.push([table,k,v]);return q},gte(){return q},lte(){return q},order(){return q},async limit(){return{data:table==="fan_live_games"?games:issuers,error:null}},then(resolve,reject){return Promise.resolve({data:venues,error:null}).then(resolve,reject)}};return q;
 }};
 const exports={};
 vm.runInNewContext(code,{exports,Date,process:{env:{NATIVE2_ARENA_CLUB_STATUS_ENABLED:enabled?"true":"false",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}},require(name){
  if(name==="next/server")return{NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
  if(name==="@supabase/supabase-js")return{createClient:(_,key)=>key==="public"?scoped:admin};
  if(name.endsWith("media-session"))return{native2MediaSessionAllowed:async()=>sessions[calls.session++]===true};
  if(name.endsWith("read-json-body"))return{readJsonBody:async()=>body,RequestBodyError:class extends Error{}};
  throw Error(name);
 }});
 return{calls,run:()=>exports.POST({headers:{get:()=>"Bearer fixture"}})};
}
test("default off, role and unapproved club deny all service reads",async()=>{
 for(const [options,status] of [[{enabled:false},404],[{role:"fan"},403],[{claims:[false]},403],[{body:{teamId,owner}},400],[{body:{teamId,enable:true}},400]]){
  const f=fixture(options);assert.equal((await f.run()).status,status);assert.equal(f.calls.admin.length,0);
 }
});
test("only exact approved home club setup is returned, with no private or issuer identity",async()=>{
 const f=fixture();const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.teamId,teamId);assert.equal(r.body.games[0].setup,"mapping_and_issuer_present");assert.equal(r.headers["Cache-Control"],"private, no-store");
 assert.ok(f.calls.filters.some(([t,k,v])=>t==="profile_claim_requests"&&k==="requester_id"&&v===owner));
 assert.ok(f.calls.filters.some(([t,k,v])=>t==="profile_claim_requests"&&k==="team_directory"&&v==="men"));
 assert.ok(f.calls.filters.some(([t,k,v])=>t==="teams"&&k==="basketball_type"&&v==="mens"));
 assert.ok(f.calls.filters.some(([t,k,v])=>t==="fan_live_games"&&k==="team_id"&&v===teamId));
 assert.ok(!JSON.stringify(r.body).includes(venueId));assert.ok(!JSON.stringify(r.body).includes(owner));
 assert.deepEqual(f.calls.admin,["fan_live_games","native2_arena_game_venues","native2_arena_attestation_issuers"]);
});
test("missing venue, disabled venue and missing issuer remain distinct from approval",async()=>{
 for(const [options,expected] of [[{venues:[]},"venue_required"],[{venues:[{game_id:gameId,venue_id:venueId,enabled:false}]},"venue_required"],[{issuers:[]},"issuer_required"]]){
  const r=await fixture(options).run();assert.equal(r.status,200);assert.equal(r.body.games[0].setup,expected);
 }
});
test("revoked claim/session or unrelated data never reaches response",async()=>{
 for(const [options,status] of [[{claims:[true,false]},403],[{sessions:[true,false]},403],[{games:[{...game,team_id:other}]},503],[{venues:[{game_id:other,venue_id:venueId,enabled:true}]},503],[{issuers:[{venue_id:other}]},503]]){
  const r=await fixture(options).run();assert.equal(r.status,status);assert.equal("games" in r.body,false);
 }
});

test("legacy or wrong-directory claims and inactive or mismatched teams are rejected",async()=>{
 for(const options of [{claimDirectories:[null]},{claimDirectories:["women"]},{clubRows:[null]},{clubRows:[{id:teamId,active:false,basketball_type:"mens"}]},{clubRows:[{id:teamId,active:true,basketball_type:"womens"}]},{clubRows:[{id:other,active:true,basketball_type:"mens"}]}]){
  const f=fixture(options);assert.equal((await f.run()).status,403);assert.deepEqual(f.calls.admin,[]);
 }
 const changed=await fixture({claimDirectories:["men","women"]}).run();assert.equal(changed.status,403);assert.equal("games" in changed.body,false);
});

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {test} from "node:test";
import vm from "node:vm";
const ts=createRequire(import.meta.url)("typescript");
const source=readFileSync(process.env.HC_ARENA_ROUTE_FIXTURE??new URL("../../app/api/native2/arena-checkin/route.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const owner="11111111-1111-4111-8111-111111111111",gameId="22222222-2222-4222-8222-222222222222",venueId="33333333-3333-4333-8333-333333333333";
const now=Date.parse("2026-12-05T00:00:00Z"),hour=3600000;
const at=hours=>new Date(now+hours*hour).toISOString();
function fixture({game={},venue={},enabled=true,entitled=true,role="player",sessions=[true,true],dbResult="pending",gameError=false,body={action:"venue",gameId}}={}){
 const calls={write:0,session:0,venue:0};
 const rows={profiles:{account_type:role},membership_entitlements:{plan:"premium"},fan_live_games:{id:gameId,status:"scheduled",scheduled_at:at(0),started_at:null,ends_at:null,...game},native2_arena_game_venues:{game_id:gameId,venue_id:venueId,venue_name:"Confirmed arena",...venue}};
 function read(table){let cols=[];const q={select(s){cols=s.split(',');return q},eq(){return q},async maybeSingle(){if(table==="native2_arena_game_venues")calls.venue++;if(table==="fan_live_games"&&gameError)return{data:null,error:Error("fixture")};return {data:Object.fromEntries(cols.map(k=>[k,rows[table][k]])),error:null};}};return q;}
 const scoped={auth:{getUser:async()=>({data:{user:{id:owner}},error:null})},from:read};
 const admin={from:read,rpc:async(name,args)=>{calls.write++;assert.equal(name,"request_native2_arena_checkin");assert.equal(args.p_owner,owner);assert.equal(args.p_game,gameId);assert.equal(args.p_venue,venueId);return{data:dbResult,error:null};}};
 const exports={};class Clock extends Date{static now(){return now;}}
 vm.runInNewContext(code,{exports,Date:Clock,process:{env:{NATIVE2_ARENA_CHECKIN_ENABLED:enabled?"true":"false",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"public",SUPABASE_SERVICE_ROLE_KEY:"service"}},require(name){
 if(name==="next/server")return{NextResponse:{json:(body,options)=>({body,status:options.status??200,headers:options.headers})}};
 if(name==="@supabase/supabase-js")return{createClient:(_,key)=>key==="public"?scoped:admin};
 if(name.endsWith("media-session"))return{native2MediaSessionAllowed:async()=>sessions[calls.session++]===true};
 if(name.endsWith("membership-tier"))return{getHoopCheckEntitlements:()=>({canUseLiveGameHub:entitled})};
 if(name.endsWith("read-json-body"))return{readJsonBody:async()=>body,RequestBodyError:class extends Error{}};
 throw Error(name);
 }});
 return{calls,run:()=>exports.POST({headers:{get:()=>"Bearer fixture"}})};
}
const submit={action:"checkin",gameId,venueId,consent:true};
for(const [name,game] of [
 ["finished",{status:"finished"}],["cancelled",{status:"cancelled"}],["postponed",{status:"postponed"}],
 ["too early",{scheduled_at:at(1+1/hour)}],["too late",{scheduled_at:at(-4-1/hour)}],
 ["game ended",{ends_at:at(-1/hour)}],["missing start",{scheduled_at:null,started_at:null}],
 ["malformed start",{scheduled_at:"invalid"}],["malformed end",{ends_at:"invalid"}]
])test(`closed or invalid game: ${name}`,async()=>{
 for(const body of [{action:"venue",gameId},submit]){const f=fixture({game,body});const r=await f.run();assert.equal(r.status,409);assert.equal(f.calls.write,0);}
});
for(const [name,game] of [["scheduled",{}],["live",{status:"live"}],["opening boundary",{scheduled_at:at(1)}],["closing boundary",{scheduled_at:at(-4),ends_at:at(0)}],["started fallback",{status:"live",scheduled_at:null,started_at:at(-1)}]])test(`available game: ${name}`,async()=>{const f=fixture({game});const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.venueId,venueId);assert.equal(r.headers["Cache-Control"],"private, no-store");assert.equal(f.calls.write,0);});
for(const [name,venue] of [["blank",{venue_name:"  "}],["oversized",{venue_name:"x".repeat(161)}],["malformed ID",{venue_id:123}]])test(`invalid venue: ${name}`,async()=>{const f=fixture({venue});assert.equal((await f.run()).status,404);assert.equal(f.calls.write,0);});
test("disabled feature never reads venue",async()=>{const f=fixture({enabled:false});assert.equal((await f.run()).status,404);assert.equal(f.calls.venue,0);});
test("lost entitlement, incorrect role and revoked session do not submit",async()=>{for(const options of [{entitled:false},{role:"coach"},{sessions:[true,false]}]){const f=fixture({...options,body:submit});assert.equal((await f.run()).status,403);assert.equal(f.calls.write,0);}});
test("successful submission still depends on authoritative database status",async()=>{for(const [dbResult,expected] of [["pending",200],["verified",200],["rejected",200],[null,409]]){const f=fixture({body:submit,dbResult});assert.equal((await f.run()).status,expected);assert.equal(f.calls.write,1);}});
test("game read failure remains closed",async()=>{const f=fixture({gameError:true,body:submit});assert.equal((await f.run()).status,503);assert.equal(f.calls.write,0);});
test("a mismatched venue cannot submit",async()=>{const f=fixture({body:{...submit,venueId:gameId}});assert.equal((await f.run()).status,409);assert.equal(f.calls.write,0);});

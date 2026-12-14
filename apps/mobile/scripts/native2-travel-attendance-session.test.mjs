import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
import {awaitAbortable} from "../src/native/awaitAbortable.ts";
const owner="11111111-1111-4111-8111-111111111111",game="22222222-2222-4222-8222-222222222222";
function load(name){
 const exports={};
 const source=readFileSync(new URL("../src/native/"+name+".ts",import.meta.url),"utf8");
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Error,AbortController,setTimeout,clearTimeout,require:id=>id.endsWith("/contracts")?{NATIVE2_ENABLED:{travelMode:true,arenaCheckIn:true}}:id.endsWith("/policies")?{normalizeCountryCode:v=>/^[A-Z]{2}$/.test(v.trim().toUpperCase())?v.trim().toUpperCase():null}:id.endsWith("readDeadline")?{readWithDeadline:fn=>fn()}:id.endsWith("awaitAbortable")?{awaitAbortable}:undefined});
 return exports;
}
const travel=load("travelMode"),arena=load("arenaAttendance");
const preference={user_id:owner,enabled:true,country_code:"AZ",selection_mode:"manual"};
const attendance={id:"33333333-3333-4333-8333-333333333333",user_id:owner,game_id:game,status:"verified",checked_in_at:"2026-01-01T00:00:00Z"};
function fixture(row,{tokens=["token","token"],user=owner,onRead=()=>{},readback=row,onWrite=()=>{}}={}){
 const calls=[];let sessions=0;
 const query={select(fields){calls.push(["select",fields]);return this;},eq(k,v){calls.push(["eq",k,v]);return this;},setHeader(k,v){calls.push(["header",k,v]);return this;},abortSignal(){return this;},upsert(value,options){calls.push(["upsert",value,options]);return this;},async maybeSingle(){onRead();return {data:readback,error:null};},async single(){onRead();await onWrite();return {data:row,error:null};}};
 return {calls,client:{auth:{async getSession(){return {data:{session:{user:{id:user},access_token:tokens[Math.min(sessions++,tokens.length-1)]}},error:null};}},from(name){calls.push(["table",name]);return query;}}};
}
const fresh=()=>new AbortController().signal;
test("manual travel binds reads and confirmed writes to exact owner and token",async()=>{
 const f=fixture(preference);
 assert.equal((await travel.readManualTravel(f.client,owner,fresh(),()=>true)).countryCode,"AZ");
 assert.equal((await travel.saveManualTravel(f.client,owner,true,"az",()=>true)).countryCode,"AZ");
 assert.ok(f.calls.some(x=>x[0]==="eq"&&x[1]==="user_id"&&x[2]===owner));
 assert.ok(f.calls.filter(x=>x[0]==="header").every(x=>x[2]==="Bearer token"));
 const write=f.calls.find(x=>x[0]==="upsert")[1];
 assert.equal(write.user_id,owner);assert.equal(write.selection_mode,"manual");assert.equal(write.country_code,"AZ");
 assert.deepEqual(Object.keys(write).sort(),["country_code","enabled","selection_mode","updated_at","user_id"]);
});
test("manual travel rejects same-account token replacement and wrong-owner readback",async()=>{
 for(const [row,options] of [[preference,{tokens:["token","changed"]}],[{...preference,user_id:game},{}]]){
  const f=fixture(row,options);
  await assert.rejects(travel.readManualTravel(f.client,owner,fresh(),()=>true));
  const w=fixture(row,options);
  await assert.rejects(travel.saveManualTravel(w.client,owner,true,"AZ",()=>true));
 }
});
test("manual travel refuses mismatched saved country and uncleared opt-out",async()=>{
 const f=fixture({...preference,country_code:"US"});
 await assert.rejects(travel.saveManualTravel(f.client,owner,true,"AZ",()=>true),/confirm saved/);
 const w=fixture({...preference,enabled:false});
 await assert.rejects(travel.saveManualTravel(w.client,owner,false,"AZ",()=>true));
 const off=fixture({...preference,enabled:false,country_code:null});
 assert.equal((await travel.saveManualTravel(off.client,owner,false,"AZ",()=>true)).countryCode,null);
});
test("travel and attendance reject malformed bearer before database calls",async()=>{
 for(const token of ["","bad token"]){
  const f=fixture(preference,{tokens:[token]});
  await assert.rejects(travel.readManualTravel(f.client,owner,fresh(),()=>true));
  assert.equal(f.calls.length,0);
  const a=fixture(attendance,{tokens:[token]});
  await assert.rejects(arena.readArenaAttendance(a.client,owner,game,fresh(),()=>true));
  assert.equal(a.calls.length,0);
 }
});
test("arena status remains read-only and rejects stale sessions or cancelled reads",async()=>{
 const f=fixture(attendance);assert.equal(await arena.readArenaAttendance(f.client,owner,game,fresh(),()=>true),"verified");
 assert.ok(!f.calls.some(x=>x[0]==="upsert"));
 const stale=fixture(attendance,{tokens:["token","changed"]});await assert.rejects(arena.readArenaAttendance(stale.client,owner,game,fresh(),()=>true));
 const controller=new AbortController();const cancelled=fixture(attendance,{onRead:()=>controller.abort()});
 await assert.rejects(arena.readArenaAttendance(cancelled.client,owner,game,controller.signal,()=>true));
});

test("travel verifies persisted readback rather than trusting a matching mutation receipt",async()=>{
 const f=fixture(preference,{readback:{...preference,country_code:"US"}});
 await assert.rejects(travel.saveManualTravel(f.client,owner,true,"AZ",()=>true),/confirm saved/);
 assert.equal(f.calls.filter(x=>x[0]==="upsert").length,1);
 assert.ok(f.calls.some(x=>x[0]==="eq"&&x[1]==="user_id"&&x[2]===owner));
});
test("cancelled travel save does not retry a stalled write or report success",{timeout:2000},async()=>{
 const controller=new AbortController();let entered,release;
 const started=new Promise(resolve=>{entered=resolve;});
 const f=fixture(preference,{onWrite:()=>{entered();return new Promise(resolve=>{release=resolve;});}});
 const saving=travel.saveManualTravel(f.client,owner,true,"AZ",()=>true,controller.signal);
 await started;controller.abort();await assert.rejects(saving,/confirm saved/);
 await assert.rejects(travel.saveManualTravel(f.client,owner,false,"AZ",()=>true),/previous save/);
 assert.equal(f.calls.filter(x=>x[0]==="upsert").length,1);
 release();await new Promise(resolve=>setImmediate(resolve));
 const off=fixture({...preference,enabled:false,country_code:null});
 assert.equal((await travel.saveManualTravel(off.client,owner,false,"AZ",()=>true)).enabled,false);
});
test("an already cancelled save makes no auth or database call",async()=>{
 const controller=new AbortController();controller.abort();
 const client=new Proxy({}, {get(){assert.fail("unexpected client access");}});
 await assert.rejects(travel.saveManualTravel(client,owner,true,"AZ",()=>true,controller.signal));
});

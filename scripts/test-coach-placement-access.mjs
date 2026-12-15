import assert from "node:assert/strict";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";

const page=fs.readFileSync(new URL("../app/coach-placement/page.tsx",import.meta.url),"utf8");
const load=stripTypeScriptTypes(page.slice(page.indexOf(" async function load()"),page.indexOf(" useEffect(")));
function fixture({ first={}, second={}, profile={}, membership={}, teams={}, requests={}, verified={} }={}){
 const signed={data:{session:{user:{id:"owner"},access_token:"verified"}}};
 const state={}, reads=[], redirects=[], filters=[];
 let calls=0;
 const options={
  profiles:{data:{account_type:"coach",coach_verified:true},...profile},
  teams:{data:[],...teams},
  coach_team_requests:{data:[{id:"request",team_id:"outside-first-500"}],...requests},
 };
 const deps={
  generation:{current:0},
  supabase:{auth:{getSession:async()=>({...signed,...(calls++?second:first)}),getUser:async()=>({data:{user:{id:"owner"}},...verified})},from(table){
   reads.push(table);
   const query={select(){return this},eq(){return this},in(column,ids){filters.push([table,column,ids]);return this},setHeader(name,value){assert.equal(name,"Authorization");assert.equal(value,"Bearer verified");return this},or(){return this},order(){return this},limit(){return this},maybeSingle(){return this},then(done){done(options[table]);}};
   return query;
  }},
  getEffectiveMembership:async()=>({data:{plan:"pro"},...membership}),
  getHoopCheckEntitlements:({subscription})=>({canStartCoachIdentityVerification:subscription?.plan==="pro"}),
  window:{location:{replace:path=>redirects.push(path)}},
  setLoading:value=>state.loading=value,setAccess:value=>state.access=value,setUserId:value=>state.user=value,setTeams:value=>state.teams=value,setRequests:value=>state.requests=value,
 };
 return {state,reads,redirects,filters,load:new Function(...Object.keys(deps),load+"; return load;")(...Object.values(deps))};
}
test("signed out redirects; failed session reads stay in recoverable error",async()=>{
 const signedOut=fixture({first:{data:{session:null}}});await signedOut.load();
 assert.deepEqual(signedOut.redirects,["/login?next=/coach-placement"]);
 const failed=fixture({first:{error:"network",data:{session:null}}});await failed.load();
 assert.deepEqual(failed.redirects,[]);assert.equal(failed.state.access,"error");
 assert.match(page,/access==="error"\?[\s\S]*?onClick=\{\(\)=>void load\(\)\}>Try again/);
});
test("actual coach access conditions remain distinct from unavailable data",async()=>{
 for(const [options,expected] of [
  [{profile:{data:{account_type:"fan"}}},"wrong-role"],
  [{profile:{data:{account_type:"coach",coach_verified:false}}},"unverified"],
  [{membership:{data:null}},"locked"],
  [{},"eligible"],
 ]){
  const f=fixture(options);await f.load();assert.equal(f.state.access,expected);
  if(expected==="wrong-role")assert.deepEqual(f.reads,["profiles"]);
 }
 for(const options of [{profile:{error:"network"}},{profile:{data:null}},{membership:{error:"network"}},{teams:{error:"network"}},{requests:{error:"network"}}]){
  const f=fixture(options);await f.load();assert.equal(f.state.access,"error");assert.deepEqual(f.state.requests,[]);
 }
});
test("switching user or token suppresses old requests and form",async()=>{
 for(const session of [{user:{id:"other"},access_token:"verified"},{user:{id:"owner"},access_token:"replaced"}]){
  const f=fixture({second:{data:{session}}});await f.load();
  assert.equal(f.state.access,"error");assert.deepEqual(f.state.requests,[]);
 }
});

test("retains the existing narrow pending-only submission and shows saved requests",async()=>{
 const f=fixture();await f.load();assert.deepEqual(f.state.requests,[{id:"request",team_id:"outside-first-500"}]);
 assert.ok(page.includes('.insert({user_id:userId,team_id:teamId,requested_role:role,note:note.trim()||null,status:"pending"})'));
 assert.ok(page.includes('.setHeader("Authorization","Bearer "+session.data.session.access_token)'));
 assert.ok(!page.includes('reviewer_id:'));
});

test("placement history resolves exact stored club IDs and rejects unverified accounts",async()=>{
 const f=fixture({teams:{data:[{id:"outside-first-500",name:"Stored club"}]}});await f.load();
 assert.deepEqual(f.filters,[["teams","id",["outside-first-500"]]]);
 assert.equal(f.state.teams[0].name,"Stored club");
 const denied=fixture({verified:{data:{user:{id:"other"}}}});await denied.load();
 assert.equal(denied.state.access,"error");assert.deepEqual(denied.reads,[]);
 const empty=fixture({requests:{data:[]}});await empty.load();assert.deepEqual(empty.filters,[]);
 assert.match(page,/getUser\(session\.data\.session\.access_token\)/);
});

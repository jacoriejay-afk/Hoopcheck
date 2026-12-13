import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { projectCareerStops, readVisibleCareer } from "../src/native/visibleCareer.ts";
const id=n=>`11111111-1111-4111-8111-${String(n).padStart(12,"0")}`;
const publicRow={id:id(3),team_name:" Club ",country:"Portugal",seasons:"2025–26",is_public:true,private_note:"DO NOT COPY"};
const privateRow={...publicRow,id:id(4),team_name:"Private club",is_public:false};
function fixture({change=false,deny=false,wrong=false}={}) {
 const calls=[];let sessions=0;
 const db=createClient("https://fixture.supabase.co","fixture",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(input,options)=>{
  const url=new URL(String(input));calls.push({url,headers:new Headers(options.headers)});
  if(url.pathname.endsWith("/player_contact_requests")) return deny?Response.json(null):Response.json({id:id(5)});
  if(url.pathname.endsWith("/player_career_stops")) return Response.json([publicRow,privateRow].map(row=>({...row,player_id:url.searchParams.get("player_id").slice(3)})));
  throw Error("Unexpected endpoint");
 }}});
 db.auth.getSession=async()=>({error:null,data:{session:{user:{id:wrong?id(9):id(1)},access_token:change&&sessions++>0?"changed":"fixture-token"}}});
 return {db,calls};
}
test("projection drops malformed, duplicate, nonpublic peer rows and unknown fields",()=>{
 const rows=projectCareerStops([publicRow,publicRow,privateRow,{...publicRow,id:id(8),is_public:"true"},{...publicRow,id:"bad"}],false);
 assert.equal(rows.length,1);assert.equal(rows[0].team_name,"Club");assert.ok(!JSON.stringify(rows).includes("DO NOT COPY"));
 assert.equal(projectCareerStops([publicRow,privateRow],true).length,2);
 assert.throws(()=>projectCareerStops({},true));
});
test("peer career reads use accepted connection, public-only predicate and fixed bearer",async()=>{
 const {db,calls}=fixture();
 const result=await readVisibleCareer(db,id(2),{id:id(1),accountType:"player"},new AbortController().signal);
 assert.equal(result.rows.length,1);assert.equal(calls.length,3);
 assert.equal(calls[0].url.searchParams.get("requester_id"),"eq."+id(1));
 assert.equal(calls[1].url.searchParams.get("is_public"),"eq.true");
 assert.equal(calls[2].url.searchParams.get("requester_id"),"eq."+id(1));
 assert.ok(calls.every(call=>call.headers.get("authorization")==="Bearer fixture-token"));
});
test("own history retains permitted private records without a peer request",async()=>{
 const {db,calls}=fixture();
 const result=await readVisibleCareer(db,id(1),{id:id(1),accountType:"player"},new AbortController().signal);
 assert.equal(result.rows.length,2);assert.equal(calls.length,1);assert.equal(calls[0].url.searchParams.has("is_public"),false);
});
test("fan, wrong session, denied peer, changed token and cancellation fail closed",async()=>{
 for(const [options,role] of [[{},"fan"],[{wrong:true},"player"],[{deny:true},"player"],[{change:true},"player"]]){
  const {db}=fixture(options);
  await assert.rejects(readVisibleCareer(db,id(2),{id:id(1),accountType:role},new AbortController().signal));
 }
 const ctrl=new AbortController();ctrl.abort();const {db,calls}=fixture();
 await assert.rejects(readVisibleCareer(db,id(2),{id:id(1),accountType:"player"},ctrl.signal));assert.equal(calls.length,0);
});
test("career display keeps the release gate, current account and foreground checks",()=>{
 const ui=readFileSync(new URL("../components/PlayerCareer.tsx",import.meta.url),"utf8");
 assert.match(ui,/if \(!courtsideFeatures\.careerStatistics\) return/);
 assert.match(ui,/if \(!foreground \|\| !accountMatches\) return/);
 assert.match(ui,/snapshot\?\.scope === scope/);
 assert.match(ui,/These are not game averages/);
});

test("career reads tolerate same-session token rotation but not a replacement session",async()=>{
 const sid='55555555-5555-4555-8555-555555555555', otherSid='66666666-6666-4666-8666-666666666666';
 const jwt=(session_id,serial)=>'header.'+Buffer.from(JSON.stringify({session_id,serial})).toString('base64url')+'.fixture';
 for(const [next,ok] of [[jwt(sid,1),true],[jwt(otherSid,1),false]]){
  let reads=0;
  const db=createClient("https://fixture.supabase.co","fixture",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async()=>Response.json([])}});
  db.auth.getSession=async()=>({error:null,data:{session:{user:{id:id(1)},access_token:++reads===1?jwt(sid,0):next}}});
  const run=()=>readVisibleCareer(db,id(1),{id:id(1),accountType:"player"},new AbortController().signal);
  if(ok)assert.deepEqual((await run()).rows,[]);else await assert.rejects(run(),/Career access unavailable/);
 }
});

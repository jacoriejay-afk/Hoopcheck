import {test} from "node:test";
import assert from "node:assert/strict";
import {parseRosterRows,requestVerifiedRoster} from "../src/native/verifiedClubRoster.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),owner=id(1),affiliation=id(2),team=id(3);
const row={affiliation_id:affiliation,team_id:team,team_name:"Club",relationship:"current",verified:true,shared:true,dispute_status:"none"};
function fixture({changed=false,ack={id:affiliation,shared:true},rows=[row],cancel=false}={}){
 let reads=0;const calls=[],controller=new AbortController();
 const session=()=>({data:{session:{user:{id:owner},access_token:changed&&++reads>=3?"changed":"fixture"}},error:null});
 const client={auth:{getSession:async()=>session(),getUser:async token=>{assert.equal(token,"fixture");return {data:{user:{id:owner}},error:null};}},rpc(name,args){
  assert.equal(name,"club_roster_execute");calls.push(args);
  return {setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer fixture");return this;},abortSignal(signal){assert.equal(signal,controller.signal);if(cancel)controller.abort();return Promise.resolve({data:args.p_action==="mine"||args.p_action==="club"?rows:ack,error:null});}};
 }};
 return {client,calls,controller,run:op=>requestVerifiedRoster(client,owner,op,controller.signal,true)};
}
test("strict roster projection rejects extra private data and duplicates",()=>{
 assert.deepEqual(parseRosterRows([row],"player"),[row]);
 assert.throws(()=>parseRosterRows([{...row,evidence_url:"private"}],"player"));
 assert.throws(()=>parseRosterRows([row,row],"player"));
 assert.deepEqual(parseRosterRows([{affiliation_id:affiliation,player_name:"Player"}],"club"),[{affiliation_id:affiliation,player_name:"Player"}]);
 assert.throws(()=>parseRosterRows([{affiliation_id:affiliation,player_name:"Player",owner_id:owner}],"club"));
});
test("sharing confirms the same affiliation through caller-bound RPC and readback",async()=>{
 const f=fixture();assert.deepEqual(await f.run({action:"share",id:affiliation}),[row]);
 assert.deepEqual(f.calls,[{p_action:"share",p_id:affiliation,p_reason:null},{p_action:"mine",p_id:null,p_reason:null}]);
});
test("dispute must withdraw sharing and return pending",async()=>{
 const f=fixture({ack:{id:id(8),status:"pending"},rows:[{...row,shared:false,dispute_status:"pending"}]});
 assert.equal((await f.run({action:"dispute",id:affiliation,reason:"Incorrect affiliation"}))[0].dispute_status,"pending");
 const g=fixture({ack:{id:id(8),status:"pending"}});await assert.rejects(g.run({action:"dispute",id:affiliation,reason:"Incorrect affiliation"}));assert.equal(g.calls.length,2);
});
test("changed session, cancelled request, wrong ACK and held flag fail without repeating mutation",async()=>{
 for(const f of [fixture({changed:true}),fixture({cancel:true}),fixture({ack:{id:id(9),shared:true}})]){await assert.rejects(f.run({action:"share",id:affiliation}));assert.equal(f.calls.length,1);}
 const f=fixture();await assert.rejects(requestVerifiedRoster(f.client,owner,{action:"mine"},f.controller.signal,false));assert.equal(f.calls.length,0);
});

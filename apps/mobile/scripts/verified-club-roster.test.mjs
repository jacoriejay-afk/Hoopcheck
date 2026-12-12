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


test("affiliation changes require exact persisted consent and dispute evidence across surfaces",async()=>{
 const {confirmAffiliationChange}=await import("../src/native/verifiedClubRoster.ts");
 for(const [action,ack,confirmed] of [["share",{id:affiliation,shared:true},row],["unshare",{id:affiliation,shared:false},{...row,shared:false}],["dispute",{id:id(8),status:"pending"},{...row,shared:false,dispute_status:"pending"}]]){
  assert.equal(confirmAffiliationChange(ack,[confirmed],action,affiliation),true);
  assert.equal(confirmAffiliationChange(ack,[],action,affiliation),false);
  assert.equal(confirmAffiliationChange(ack,[confirmed,confirmed],action,affiliation),false);
  assert.equal(confirmAffiliationChange({...ack,extra:"private"},[confirmed],action,affiliation),false);
 }
 assert.equal(confirmAffiliationChange({id:affiliation,shared:true},[{...row,verified:false}],"share",affiliation),false);
 assert.equal(confirmAffiliationChange({id:affiliation,shared:true},[{...row,relationship:"former"}],"share",affiliation),false);
 assert.equal(confirmAffiliationChange({id:id(8),status:"pending"},[{...row,dispute_status:"pending"}],"dispute",affiliation),false);
 const {readFileSync}=await import("node:fs");const web=readFileSync(new URL("../../../components/VerifiedClubRoster.tsx",import.meta.url),"utf8");
 assert.match(web,/confirmAffiliationChange\(ack,parseRosterRows\(data,"player"\),action,id\)/);
 assert.match(web,/await bounded\(\(\)=>supabase.rpc/);
});
test("roster projection refuses malformed status values and case-variant duplicate IDs",()=>{
 const a={...row,affiliation_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"};
 assert.throws(()=>parseRosterRows([a,{...a,affiliation_id:a.affiliation_id.toUpperCase()}],"player"));
 assert.throws(()=>parseRosterRows([{...row,dispute_status:["none"]}],"player"));
});

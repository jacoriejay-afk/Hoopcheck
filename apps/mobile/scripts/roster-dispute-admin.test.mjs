import {test} from "node:test";
import assert from "node:assert/strict";
import {parseRosterDisputes,confirmRosterDisputeDecision,requestRosterDisputes} from "../src/native/rosterDisputeAdmin.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const owner=id(1),row={affiliation_id:id(2),dispute_id:id(3),owner_id:id(4),team_name:"Club",reason:"Incorrect affiliation"};
function fixture({before=[row],after=[],ack={id:row.dispute_id,status:"rejected"},deny=false,rotate=false,cancel=false}={}){
 const c=new AbortController(),calls=[];let reads=0,queues=0;
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:rotate&&++reads>=3?"rotated":"token"}},error:null}),
 getUser:async token=>({data:{user:{id:owner}},error:token==="token"?null:Error("wrong bearer")})},
 rpc(name,args){assert.equal(name,"club_roster_execute");calls.push(args);return {
 setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer token");return this;},
 abortSignal(signal){assert.equal(signal,c.signal);if(cancel)c.abort();return Promise.resolve({data:args.p_action==="queue"?(queues++===0?before:after):ack,error:deny?Error("denied"):null});}
 };}};
 return {calls,c,client,run:op=>requestRosterDisputes(client,owner,op,c.signal,true)};
}
test("private administrator queue is exact, bounded and rejects private extras or duplicates",()=>{
 assert.deepEqual(parseRosterDisputes([row]),[row]);
 for(const bad of [[{...row,private_email:"secret"}],[row,row],[{...row,reason:""}],Array(101).fill(row)])assert.throws(()=>parseRosterDisputes(bad));
 assert.equal(confirmRosterDisputeDecision({id:row.dispute_id,status:"upheld"},[],"uphold",row.dispute_id),true);
 assert.equal(confirmRosterDisputeDecision({id:row.dispute_id,status:"rejected"},[row],"reject",row.dispute_id),false);
});
test("native administrator decisions read before mutation and refresh the exact pending queue",async()=>{
 for(const action of ["uphold","reject"]){
  const f=fixture({ack:{id:row.dispute_id,status:action==="uphold"?"upheld":"rejected"}});
  assert.deepEqual(await f.run({action,id:row.dispute_id}),[]);
  assert.deepEqual(f.calls.map(x=>[x.p_action,x.p_id,x.p_reason]),[["queue",null,null],[action,row.dispute_id,null],["queue",null,null]]);
 }
 const f=fixture();assert.deepEqual(await f.run({action:"queue"}),[row]);assert.equal(f.calls.length,1);
});
test("denied, held, stale, self-review and changed sessions never submit a decision",async()=>{
 for(const f of [fixture({deny:true}),fixture({rotate:true}),fixture({cancel:true}),fixture({before:[]}),fixture({before:[{...row,owner_id:owner}]})]){
  await assert.rejects(f.run({action:"reject",id:row.dispute_id}));assert.equal(f.calls.length,1);
 }
 const f=fixture();await assert.rejects(requestRosterDisputes(f.client,owner,{action:"queue"},f.c.signal,false));assert.equal(f.calls.length,0);
});
test("uncertain or contradictory mutation receipts fail without replay",async()=>{
 for(const f of [fixture({ack:{id:id(99),status:"rejected"}}),fixture({after:[row]}),fixture({ack:{id:row.dispute_id,status:"upheld"}})]){
  await assert.rejects(f.run({action:"reject",id:row.dispute_id}));assert.equal(f.calls.filter(x=>x.p_action==="reject").length,1);
 }
});

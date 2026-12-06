import {test} from "node:test";
import assert from "node:assert/strict";
import {submitGroupSafetyAction} from "../src/native/hoopGroupsSafety.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const op={owner:id(1),space:id(2),channel:id(3),post:id(4),author:id(5),action:"report",reason:"Spam"};
function fixture({denied=false,changedAt=0,duplicate=false,wrongReceipt=false}={}){
 const calls=[],c=new AbortController();let checks=0;
 const client={from(table){
  let write=false;
  const q={select(){return q;},eq(){return q;},insert(value){write=true;calls.push(["write",table,value]);return q;},setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer exact");return q;},abortSignal(s){assert.equal(s,c.signal);return q;},maybeSingle(){return Promise.resolve({error:null,data:table==="hoop_group_members"?(denied?null:{space_id:op.space}):table==="hoop_group_channels"?{id:op.channel,space_id:op.space}:table==="hoop_group_posts"?{id:op.post,author_id:op.author,channel_id:op.channel,moderation_status:"approved"}:table==="hoop_group_reports"?{post_id:wrongReceipt?id(9):op.post,reporter_id:op.owner}:{blocker_id:op.owner,blocked_id:wrongReceipt?id(9):op.author}});},then(resolve){assert.equal(write,true);return Promise.resolve({error:duplicate?{code:"23505"}:null}).then(resolve);}};
  return q;
 }};
 return {calls,run:(action=op)=>submitGroupSafetyAction(client,action,"Bearer exact",c.signal,async()=>++checks!==changedAt)};
}
test("reports and blocks require exact current visible post and owner-scoped readback",async()=>{
 for(const action of ["report","block"]){const f=fixture();await f.run({...op,action});assert.equal(f.calls.length,1);assert.equal(f.calls[0][1],action==="report"?"hoop_group_reports":"hoop_group_blocks");}
});
test("denied membership, changed session and foreign/self action cannot dispatch",async()=>{
 for(const f of [fixture({denied:true}),fixture({changedAt:2})]){await assert.rejects(f.run());assert.equal(f.calls.length,0);}
 const f=fixture();await assert.rejects(f.run({...op,author:op.owner}));assert.equal(f.calls.length,0);
});
test("duplicate reconciliation is allowed only with matching durable receipt",async()=>{
 await fixture({duplicate:true}).run();
 await assert.rejects(fixture({duplicate:true,wrongReceipt:true}).run());
 await assert.rejects(fixture({changedAt:3}).run());
});

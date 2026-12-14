import {test} from "node:test";
import assert from "node:assert/strict";
import {prepareGroupSend,submitGroupSend} from "../src/native/hoopGroupsSend.ts";
const owner="11111111-1111-4111-8111-111111111111",channel="22222222-2222-4222-8222-222222222222",id="33333333-3333-4333-8333-333333333333";
const message=prepareGroupSend(null,owner,channel," hello ",()=>id);
function fixture(){
 let stored=null,insertions=0,deny=false,lose=false;
 const db={from:table=>{
  assert.equal(table,"hoop_group_posts");let mode="read",body;
  const filters={};
  const q={select:()=>q,eq:(k,v)=>{filters[k]=v;return q;},setHeader:(k,v)=>{assert.equal(k,"Authorization");assert.equal(v,"Bearer token");return q;},abortSignal:()=>q,
  maybeSingle:async()=>{assert.deepEqual(filters,{id,author_id:owner,channel_id:channel});return deny?{error:true}:{data:stored,error:null};},
  insert:value=>{mode="insert";body=value;return q;},then:(resolve,reject)=>{assert.equal(mode,"insert");insertions++;if(!stored)stored=body;if(lose){lose=false;return Promise.reject(Error("network")).then(resolve,reject);}return Promise.resolve({error:null}).then(resolve,reject);}};
  return q;
 }};
 return{db,count:()=>insertions,deny:()=>{deny=true;},lose:()=>{lose=true;},replace:v=>{stored=v;}};
}
const signal=()=>new AbortController().signal;
test("same scoped draft keeps its cryptographic ID; changed draft cannot reuse it",()=>{
 assert.equal(prepareGroupSend(message,owner,channel,"hello",()=>assert.fail()),message);
 assert.notEqual(prepareGroupSend(message,owner,channel,"changed",()=>owner),message);
 assert.throws(()=>prepareGroupSend(null,"bad",channel,"hello",()=>id));
});
test("retry after an interrupted insert reconciles existing primary key without a second insert",async()=>{
 const f=fixture();f.lose();
 await assert.rejects(submitGroupSend(f.db,message,"Bearer token",signal()),/network/);
 await submitGroupSend(f.db,message,"Bearer token",signal());
 assert.equal(f.count(),1);
});
test("denied read or mismatched row cannot acknowledge or submit",async()=>{
 const f=fixture();f.deny();await assert.rejects(submitGroupSend(f.db,message,"Bearer token",signal()));assert.equal(f.count(),0);
 const g=fixture();g.replace({id,channel_id:channel,author_id:owner,body:"different",moderation_status:"approved"});
 await assert.rejects(submitGroupSend(g.db,message,"Bearer token",signal()),/identity mismatch/);assert.equal(g.count(),0);
 const abort=new AbortController();abort.abort();await assert.rejects(submitGroupSend(g.db,message,"Bearer token",abort.signal));assert.equal(g.count(),0);
});

test("oversized drafts, duplicate regenerated IDs and self-replies are rejected before transport",()=>{
 assert.throws(()=>prepareGroupSend(null,owner,channel,"x".repeat(1201),()=>assert.fail()),/Invalid message/);
 assert.throws(()=>prepareGroupSend(message,owner,channel,"changed",()=>id),/Invalid message ID/);
 assert.throws(()=>prepareGroupSend(null,owner,channel,"reply",()=>id,id),/Invalid message ID/);
 assert.equal(prepareGroupSend(null,owner,channel,"x".repeat(1200),()=>id).body.length,1200);
});
test("cancellation settles ignored aborts during preflight, insert and confirmation without another write",async()=>{
 for(const stage of ["preflight","insert","confirmation"]){
  let reads=0,writes=0,enter,release;
  const entered=new Promise(resolve=>{enter=resolve;});
  const stall=()=>{enter();return new Promise(resolve=>{release=resolve;});};
  const db={from:()=>{
   const q={select:()=>q,eq:()=>q,setHeader:()=>q,abortSignal:()=>q,
    maybeSingle:async()=>{reads++;return (stage==="preflight"&&reads===1)||(stage==="confirmation"&&reads===2)?stall():{data:null,error:null};},
    insert:()=>{writes++;return q;},
    then:(yes,no)=>(stage==="insert"?stall():Promise.resolve({error:null})).then(yes,no)};
   return q;
  }};
  const controller=new AbortController();
  const operation=submitGroupSend(db,message,"Bearer token",controller.signal);
  await entered;controller.abort();
  await assert.rejects(operation,/Message confirmation cancelled/);
  release({data:null,error:null});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(writes,stage==="preflight"?0:1);
  assert.equal(reads,stage==="confirmation"?2:1);
 }
});


test("invalid and oversized group bearer credentials fail before reading or inserting",async()=>{
 for(const bearer of ["Bearer ","Bearer two tokens","Bearer "+"x".repeat(16385)]){
  let calls=0;
  await assert.rejects(submitGroupSend({from(){calls++;throw Error("Unexpected transport");}},message,bearer,signal()),/Invalid message request/);
  assert.equal(calls,0);
 }
});


test("UUID casing cannot bypass self-reply or retry identifier protections",async()=>{
 const letterId="abcdefab-1234-4abc-8abc-abcdefabcdef";
 const previous=prepareGroupSend(null,owner,channel,"Original",()=>letterId);
 assert.throws(()=>prepareGroupSend(previous,owner,channel,"Changed",()=>letterId.toUpperCase()),/Invalid message ID/);
 assert.throws(()=>prepareGroupSend(null,owner,channel,"Reply",()=>letterId.toUpperCase(),letterId),/Invalid message ID/);
 let calls=0;const db={from(){calls++;throw Error("Unexpected transport");}};
 await assert.rejects(submitGroupSend(db,{...previous,replyTo:letterId.toUpperCase()},"Bearer token",signal()),/Invalid message request/);
 await assert.rejects(submitGroupSend(db,previous,null,signal()),/Invalid message request/);
 assert.equal(calls,0);
});

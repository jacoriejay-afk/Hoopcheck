import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRevocableCertifiedDmBinaryResponse,receiveRevocableCertifiedDmBinary} from "../lib/hoopchat/private-dm-certified-binary.mjs";
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const sha=b=>createHash("sha256").update(b).digest("hex"),url="https://fixture-binary.vercel.app/api/internal/dm-media-machine-backend";
const fixture=(size=131073,expires=Date.now()+15000)=>{
 const bytes=Buffer.alloc(size,59),proof={permit_id:id(1),attachment_id:id(2),scan_id:id(3),slot:"source",id:id(4),version:"v1",mime:"video/mp4",size,sha256:sha(bytes),read_epoch:"3",read_receipt_id:id(5)};
 return {bytes,proof,expires,scope:{stream_id:id(6),stream_epoch:"7",read_receipt_id:id(5),expires}};
};
const answer=(r,n)=>({...r,allowed:true,receipt_id:id(n)});
const producer=(f,authorize,more={})=>createRevocableCertifiedDmBinaryResponse({readProof:f.proof,committedProof:{...f.proof},bytes:f.bytes,streamScope:f.scope,expires:f.expires,authorize,...more});
const receiver=(r,f,confirm,more={})=>{Object.defineProperty(r,"url",{value:url});return receiveRevocableCertifiedDmBinary(r,f.proof,{url,expires:f.expires,streamScope:f.scope,confirm,...more})};
test("fresh exact authorization per demanded chunk, terminal and receiver; no prefetch",async()=>{
 const f=fixture(),calls=[];const r=producer(f,async q=>{calls.push([q.phase,q.offset,q.end]);return answer(q,100+calls.length)});
 assert.ok(r);await Promise.resolve();assert.deepEqual(calls,[]);f.bytes.fill(0);
 let confirmed=0;const b=await receiver(r,f,async q=>{confirmed++;assert.equal(q.phase,"receive");assert.equal(q.end,f.proof.size);return answer(q,900)});
 assert.equal(confirmed,1);assert.deepEqual(calls,[["chunk",0,65536],["chunk",65536,131072],["chunk",131072,131073],["complete",131073,131073]]);
 assert.equal(sha(b),f.proof.sha256);b.fill(0);
});
test("revocation after first admitted chunk refuses next and never closes as success",async()=>{
 const f=fixture(),calls=[];const r=producer(f,q=>{calls.push(q.phase);return calls.length===1?answer(q,100):null});
 const reader=r.body.getReader();assert.equal((await reader.read()).value.length,65536);
 await assert.rejects(reader.read(),/held/);assert.deepEqual(calls,["chunk","chunk"]);reader.releaseLock();
});
test("missing or drifted stream/proof/authorization fields cannot release first byte",async()=>{
 const f=fixture();assert.equal(producer(f,null),null);assert.equal(producer(f,q=>answer(q,100),{streamScope:{...f.scope,stream_epoch:"bogus"}}),null);
 for(const mutate of [
  d=>({...d,allowed:false}),d=>({...d,scope:{...d.scope,stream_epoch:"8"}}),
  d=>({...d,proof:{...d.proof,read_epoch:"4"}}),d=>({...d,offset:1}),
  d=>({...d,end:1}),d=>({...d,phase:"complete"}),d=>({...d,receipt_id:"not-uuid"})
 ]){
  const r=producer(f,q=>mutate(answer(q,100))),reader=r.body.getReader();await assert.rejects(reader.read(),/held/);reader.releaseLock();
 }
});
test("one-use receipt is not reusable for another chunk; terminal denial never delivers classifier bytes",async()=>{
 const f=fixture();let n=0;const r=producer(f,q=>{n++;return answer(q,100)});
 let confirm=0;assert.equal(await receiver(r,f,q=>{confirm++;return answer(q,200)}),null);assert.equal(n,2);assert.equal(confirm,0);
 const g=fixture(69);let i=0;const s=producer(g,q=>q.phase==="complete"?null:answer(q,++i+100));
 assert.equal(await receiver(s,g,q=>{confirm++;return answer(q,201)}),null);assert.equal(confirm,0);
});
test("terminal consumer confirmation required; refusal, mismatched epoch and stalled final authorization hold",async()=>{
 for(const confirm of [null,()=>null,q=>({...answer(q,200),scope:{...q.scope,stream_epoch:"8"}})]){
  const f=fixture(69);let n=0;assert.equal(await receiver(producer(f,q=>answer(q,100+ ++n)),f,confirm),null);
 }
 const f=fixture(69,Date.now()+100);let n=0;
 assert.equal(await receiver(producer(f,q=>answer(q,100+ ++n)),f,()=>new Promise(()=>{})),null);
});
test("cancellation aborts pending authorization, late result never releases bytes",async()=>{
 const f=fixture(69);let release,signal,entered;
 const ready=new Promise(resolve=>{entered=resolve});
 const r=producer(f,(q,ctx)=>{signal=ctx.signal;entered();return new Promise(resolve=>{release=()=>resolve(answer(q,100))})});
 const reader=r.body.getReader(),pending=reader.read();await ready;await reader.cancel();assert.equal(signal.aborted,true);release();assert.equal((await pending).done,true);reader.releaseLock();
});
test("stalled producer authorization times out and classifier is not called",async()=>{
 const f=fixture(69,Date.now()+100),r=producer(f,()=>new Promise(()=>{}));let confirmed=0;
 assert.equal(await receiver(r,f,q=>{confirmed++;return answer(q,100)}),null);assert.equal(confirmed,0);
});

import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {DM_CERTIFIED_BINARY_MAX,createCertifiedDmBinaryResponse,receiveCertifiedDmBinary} from "../lib/hoopchat/private-dm-certified-binary.mjs";
const sha=b=>createHash("sha256").update(b).digest("hex"),id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const url="https://fixture-binary.vercel.app/api/internal/dm-media-machine-backend";
const bind=r=>{Object.defineProperty(r,"url",{value:url});return r};
const make=(size=69,mime="image/png")=>{const bytes=Buffer.alloc(size,37);return{bytes,proof:{permit_id:id(1),attachment_id:id(2),scan_id:id(3),slot:"source",id:id(4),version:"v1",mime,size,sha256:sha(bytes),read_epoch:"3",read_receipt_id:id(5)}}};
const end=()=>Date.now()+15000;
const stream=(f,expires=end(),now=Date.now)=>createCertifiedDmBinaryResponse({readProof:f.proof,committedProof:{...f.proof},bytes:f.bytes,expires,now});
const read=(r,p,expires=end(),now=Date.now,target=url)=>receiveCertifiedDmBinary(bind(r),p,{url:target,expires,now});
const response=(body,size,more={})=>new Response(body,{headers:{"Content-Type":"application/octet-stream","Content-Length":String(size),"Cache-Control":"no-store",...more}});
test("maximum 100 MiB response streamed, exact independently verified bytes, caller mutation cannot alter owned snapshot",async()=>{
 const f=make(DM_CERTIFIED_BINARY_MAX,"video/mp4"),r=stream(f);assert.ok(r);
 f.bytes.fill(0);const b=await read(r,f.proof);assert.equal(b?.length,DM_CERTIFIED_BINARY_MAX);assert.equal(b[0],37);assert.equal(sha(b),f.proof.sha256);b.fill(0);
});
test("all eleven committed proof fields and digest required before first byte",()=>{
 const f=make();
 for(const k of Object.keys(f.proof)){
  const changed={...f.proof,[k]:k==="size"?68:k==="sha256"?"a".repeat(64):"bad"};
  assert.equal(createCertifiedDmBinaryResponse({readProof:f.proof,committedProof:changed,bytes:f.bytes,expires:end()}),null,k);
 }
 assert.equal(createCertifiedDmBinaryResponse({readProof:f.proof,committedProof:{...f.proof,extra:true},bytes:f.bytes,expires:end()}),null);
 assert.equal(stream({...f,bytes:Buffer.alloc(69,0)}),null);
 assert.equal(stream({...f,proof:{...f.proof,size:DM_CERTIFIED_BINARY_MAX+1}}),null);
 assert.equal(stream(f,Date.now()-1),null);
});
test("source and rendition exact slot identities preserved",async()=>{
 for(const slot of ["source","rendition"]){const f=make();f.proof.slot=slot;const b=await read(stream(f),f.proof);assert.equal(sha(b),f.proof.sha256);b.fill(0)}
});
test("wrong digest, truncated/overlong stream and unsupported response metadata hold",async()=>{
 const f=make();
 for(const r of [response(Buffer.alloc(69,0),69),response(Buffer.alloc(68,37),69),response(Buffer.alloc(70,37),69),response(f.bytes,68),response(f.bytes,69,{"Content-Encoding":"gzip"}),response(f.bytes,69,{"Cache-Control":"public"}),response(f.bytes,69,{"Content-Type":"image/png"})]){
  assert.equal(await read(r,f.proof),null);
  if(!r.body.locked&&!r.bodyUsed)await r.body.cancel();
 }
});
test("wrong origin, route, redirect, expired receive and source abort hold",async()=>{
 const f=make();
 for(const target of ["https://other.vercel.app/api/internal/dm-media-machine-backend","https://hoopcheck.vercel.app/api/internal/dm-media-machine-backend",url+"?x=y",url+"/other"]){
  const r=stream(f);assert.equal(await read(r,f.proof,end(),Date.now,target),null);await r.body.cancel();
 }
 const r=stream(f);Object.defineProperty(r,"redirected",{value:true});assert.equal(await read(r,f.proof),null);await r.body.cancel();
 const e=stream(f);assert.equal(await read(e,f.proof,Date.now()-1),null);await e.body.cancel();
 let t=1000;const large=make(131072),exp=t+2000,s=stream(large,exp,()=>t),reader=s.body.getReader();
 assert.equal((await reader.read()).done,false);t=exp;await assert.rejects(async()=>{for(;;){if((await reader.read()).done)break}});reader.releaseLock();
});
test("stalled read respects deadline, cancellation is supported",async()=>{
 const f=make(),body=new ReadableStream({pull(){return new Promise(()=>{})}});
 assert.equal(await read(response(body,69),f.proof,Date.now()+30),null);
 const canceled=stream(f);await canceled.body.cancel();
});

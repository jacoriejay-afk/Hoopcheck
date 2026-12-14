import assert from "node:assert/strict";
import {test} from "node:test";
import {validateMediaManifest} from "../apps/mobile/src/native/accountExportMedia.ts";
import {readApprovedOriginalMedia,readApprovedOriginalRange,readBoundedOriginalResponse,validMediaLocator} from "../lib/server/account-export-media.ts";
const id="11111111-1111-4111-8111-111111111111",object="22222222-2222-4222-8222-222222222222";
const locator={id,object_id:object,bucket:"hoopfeed-private-images",path:"owner/original.jpg",version:"v1",bytes:4,expires_at:new Date(Date.now()+60000).toISOString()};
test("approved original bytes require matching current locator before and after read",async()=>{
 let reads=0,resolves=0,checks=0;
 const file=await readApprovedOriginalMedia(id,async()=>{resolves++;return locator;},async(l)=>{reads++;assert.ok(Object.isFrozen(l));return new Blob(["data"]);},async()=>{checks++;return true;},new AbortController().signal);
 assert.equal(await file.text(),"data");assert.equal(reads,1);assert.equal(resolves,2);assert.equal(checks,3);
});
test("path injection, unapproved buckets, wrong object identity, and oversize responses are rejected",()=>{
 for(const bad of [{...locator,path:"owner/../private"},{...locator,path:"/other"},{...locator,path:"owner\\other"},{...locator,bucket:"team-logos"},{...locator,id:object},{...locator,bytes:134217729},{...locator,expires_at:new Date(0).toISOString()}])assert.throws(()=>validMediaLocator(bad,id));
});
test("changed version, cancellation, wrong size, and account change prevent delivery",async()=>{
 for(const mode of ["version","cancel","size","account"]){
  const ctrl=new AbortController();let n=0,checks=0;
  await assert.rejects(readApprovedOriginalMedia(id,async()=>{n++;return mode==="version"&&n===2?{...locator,version:"v2"}:locator;},async()=>{if(mode==="cancel")ctrl.abort();return new Blob([mode==="size"?"bad":"data"]);},async()=>{checks++;return mode!=="account"||checks<3;},ctrl.signal));
 }
});

test("bounded media ranges require exact provider status, strong version tag and byte count",async()=>{
 const item={...locator,bytes:4194304};const tag='"fixture-etag"';
 const good=async()=>new Response(new Uint8Array(2097152),{status:206,headers:{"content-range":"bytes 0-2097151/4194304","content-length":"2097152",etag:tag}});
 const part=await readApprovedOriginalRange(id,0,null,async()=>item,good,async()=>true,new AbortController().signal);
 assert.equal(part.buffer.byteLength,2097152);assert.equal(part.etag,tag);
 for(const response of [()=>new Response("bad",{status:200}),()=>new Response("bad",{status:206,headers:{"content-range":"bytes 0-2097151/4194304","content-length":"2097152",etag:'W/"weak"'}}),()=>new Response("bad",{status:206,headers:{"content-range":"bytes 0-2097151/4194304","content-length":"2097152",etag:tag}})]){
  await assert.rejects(readApprovedOriginalRange(id,0,null,async()=>item,async()=>response(),async()=>true,new AbortController().signal));
 }
 await assert.rejects(readApprovedOriginalRange(id,2097152,null,async()=>item,good,async()=>true,new AbortController().signal));
});

test("single downloads enforce exact streaming length and stop after timeout or oversize",async()=>{
 const signal=new AbortController().signal;
 const headers={"content-length":"4"};
 assert.equal(await (await readBoundedOriginalResponse(new Response("data",{headers}),4,signal)).text(),"data");
 for(const r of [new Response("data"),new Response("toolong",{headers}),new Response("no",{headers}),new Response("data",{headers:{...headers,"content-encoding":"gzip"}})]){
  await assert.rejects(readBoundedOriginalResponse(r,4,signal));
 }
 let cancelled=false;
 const controller=new AbortController();
 const stream=new ReadableStream({cancel(){cancelled=true;}});
 const request=readBoundedOriginalResponse(new Response(stream,{headers}),4,controller.signal);
 controller.abort();
 await assert.rejects(request);assert.equal(cancelled,true);
});

test("review-required media manifests disclose neither partial inventory nor a fabricated empty success",()=>{
 const blocked={id,complete:false,state:"review_required",items:[],next_after:null,pending_count:0,denied_count:0};
 assert.deepEqual(validateMediaManifest(blocked,id,null),blocked);
 for(const altered of [{...blocked,items:[{id:object,bytes:4}]},{...blocked,next_after:object},{...blocked,pending_count:1},{...blocked,denied_count:1},{...blocked,complete:true}]){
  assert.throws(()=>validateMediaManifest(altered,id,null));
 }
 const stillPreparing=validateMediaManifest({id,complete:false,state:"pending_inventory",items:[],next_after:null},id,null);
 assert.equal(stillPreparing.pending_count,0);
 assert.equal(stillPreparing.denied_count,0);
});

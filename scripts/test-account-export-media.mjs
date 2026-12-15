import assert from "node:assert/strict";
import {test} from "node:test";
import {downloadExportMediaToSink,loadExportMedia,validateMediaManifest} from "../apps/mobile/src/native/accountExportMedia.ts";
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

test("range refuses encoded responses with otherwise exact headers and body size",async()=>{
 const item={...locator,bytes:4};
 const headers={"content-range":"bytes 0-3/4","content-length":"4",etag:'"fixture-etag"',"content-encoding":"gzip"};
 await assert.rejects(readApprovedOriginalRange(id,0,null,async()=>item,async()=>new Response(new Uint8Array(4),{status:206,headers}),async()=>true,new AbortController().signal));
});

test("cancel stops a stalled range read before any trailing locator or delivery",async()=>{
 const controller=new AbortController();
 const signal=controller.signal;
 const headers={"content-range":"bytes 0-3/4","content-length":"4",etag:'"fixture-etag"'};
 let cancelled=false,resolutions=0,reads=0;
 const stream=new ReadableStream({
  pull(){reads++;},
  cancel(){cancelled=true;return new Promise(()=>{});},
 },{highWaterMark:0});
 // Run the abort only once the helper has dispatched its provider read and
 // is awaiting a new chunk. An unresponsive cancel hook cannot block it.
 let timeout;
 const guard=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error("fixture timed out")),250);});
 const result=readApprovedOriginalRange(id,0,null,async()=>{resolutions++;return locator;},async()=>{
  setTimeout(()=>controller.abort(),5);
  return new Response(stream,{status:206,headers});
 },async()=>true,signal);
 try{await assert.rejects(Promise.race([result,guard]),{message:"Media size mismatch."});}
 finally{clearTimeout(timeout);}
 assert.equal(cancelled,true);
 assert.equal(resolutions,1);
 assert.ok(reads>0);
});

test("approval expiring during the last pre-read verification stops both provider transports",async(t)=>{
 let now=Date.now();
 const soon={...locator,expires_at:new Date(now+20).toISOString()};
 t.mock.method(Date,"now",()=>now);
 for(const run of [readApprovedOriginalMedia,readApprovedOriginalRange]){
  now=Date.parse(soon.expires_at)-20;
  let verifications=0,reads=0;
  const verify=async()=>{if(++verifications===2)now+=20;return true;};
  const read=async()=>{reads++;throw Error("Provider must not be called");};
  const signal=new AbortController().signal;
  await assert.rejects(run===readApprovedOriginalMedia?run(id,async()=>soon,read,verify,signal):run(id,0,null,async()=>soon,read,verify,signal),{message:"Media expired."});
  assert.equal(reads,0);
 }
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

test("export manifest and bytes require a non-redirected first-party response URL",async()=>{
 const origin="https://hoopcheck.online", endpoint=origin+"/api/account/export-media",signal=new AbortController().signal;
 const manifest={id,complete:false,state:"prepared",items:[{id:object,bytes:4}],next_after:null,pending_count:0,denied_count:0};
 const good={ok:true,status:200,url:endpoint,redirected:false,headers:new Headers({"content-type":"application/octet-stream","content-length":"4"}),
  json:async()=>manifest,arrayBuffer:async()=>new Uint8Array([1,2,3,4]).buffer};
 let writes=0;
 const fetcher=(result)=>async(url,init)=>{assert.equal(url,endpoint);assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");return result;};
 assert.deepEqual(await loadExportMedia(origin,"fixture",id,null,signal,fetcher(good)),manifest);
 await downloadExportMediaToSink(origin,"fixture",id,manifest.items[0],signal,()=>{writes++;},async()=>{},()=>{},fetcher(good));
 assert.equal(writes,1);
 for(const mismatch of [{url:""},{url:"https://other.invalid/api/account/export-media"},{redirected:true}]){
  const send=fetcher({...good,...mismatch,json:async()=>assert.fail("read JSON before origin proof"),arrayBuffer:async()=>assert.fail("read media before origin proof")});
  await assert.rejects(loadExportMedia(origin,"fixture",id,null,signal,send),{message:"Media unavailable."});
  await assert.rejects(downloadExportMediaToSink(origin,"fixture",id,manifest.items[0],signal,()=>{writes++;},async()=>{},()=>{},send),{message:"Media unavailable."});
 }
 assert.equal(writes,1);
});

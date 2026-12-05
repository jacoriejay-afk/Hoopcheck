import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createMuxTestIngest,verifyMuxIngestEvent} from "../lib/hoopreels/mux-ingest.mjs";
const reservation="00000000-0000-4000-8000-000000000001",tag="hc-test:"+reservation;
const uploadId="upload_fixture_1",assetId="asset_fixture_1",playbackId="playback_fixture_1";
const env={HOOPREELS_MUX_TEST_INGEST_ENABLED:"true",MUX_TOKEN_ID:"fixture-id",MUX_TOKEN_SECRET:"fixture-secret"};
const upload={id:uploadId,status:"waiting",timeout:600,test:true,new_asset_settings:{passthrough:tag,test:true,playback_policies:["signed"]},url:"https://storage.googleapis.com/video-storage-us-east1-uploads/"+uploadId+"?upload_id=fixture&Signature=fixture"};
const json=data=>Response.json({data});
test("test ingest is explicit, signed-only and bounded, with no automatic retry",async()=>{
 let calls=0;
 assert.throws(()=>createMuxTestIngest({env:{...env,HOOPREELS_MUX_TEST_INGEST_ENABLED:"false"}}));
 const p=createMuxTestIngest({env,fetcher:async(url,options)=>{
  calls++;assert.equal(url,"https://api.mux.com/video/v1/uploads");assert.equal(options.method,"POST");assert.equal(options.redirect,"error");
  const body=JSON.parse(options.body);assert.equal(body.test,true);assert.equal(body.timeout,600);
  assert.deepEqual(body.new_asset_settings.playback_policies,["signed"]);assert.equal(body.new_asset_settings.passthrough,tag);
  assert.equal(body.new_asset_settings.master_access,"none");return json(upload);
 }});
 assert.equal((await p.create(reservation)).uploadId,uploadId);assert.equal(calls,1);
 await assert.rejects(p.create("foreign identifier"));assert.equal(calls,1);
 for(const patch of [{url:"https://attacker.invalid/"+uploadId},{url:upload.url.replace("Signature=fixture","foo=bar")},{id:"wrong_upload"},{new_asset_settings:{passthrough:"wrong"}},{test:false},{new_asset_settings:{...upload.new_asset_settings,test:false}},{new_asset_settings:{...upload.new_asset_settings,playback_policies:["public"]}}]){
  const other=createMuxTestIngest({env,fetcher:async()=>json({...upload,...patch})});
  await assert.rejects(other.create(reservation));
 }
 let attempts=0;
 const uncertain=createMuxTestIngest({env,fetcher:async()=>{attempts++;throw Error("network");}});
 await assert.rejects(uncertain.create(reservation));assert.equal(attempts,1);
});
test("provider ready is moderation pending, never public or production playback",async()=>{
 const base={id:assetId,passthrough:tag,test:true,status:"ready",duration:7,playback_ids:[{id:playbackId,policy:"signed"}]};
 let asset=base;
 const p=createMuxTestIngest({env,fetcher:async(url)=>url.endsWith("/"+uploadId)?json({...upload,status:"asset_created",asset_id:assetId}):json(asset)});
 assert.deepEqual(await p.status(reservation,uploadId),{state:"requires_moderation",assetId,playbackId,duration:7});
 for(const patch of [{test:false},{passthrough:"wrong"},{duration:11},{playback_ids:[{id:playbackId,policy:"public"}]},{id:"wrong_asset"}]){
  asset={...base,...patch};await assert.rejects(p.status(reservation,uploadId));
 }
 asset={...base,status:"preparing"};assert.deepEqual(await p.status(reservation,uploadId),{state:"processing"});
});
test("raw webhook signature, timestamp and size must be valid",()=>{
 const secret="fixture-secret-not-production",t=1700000000,now=t*1000;
 const raw=Buffer.from(JSON.stringify({id:reservation,type:"video.asset.ready",data:{id:assetId}}));
 const sig=createHmac("sha256",secret).update(t+".").update(raw).digest("hex"),header="t="+t+",v1="+sig;
 assert.equal(verifyMuxIngestEvent(raw,header,secret,now).id,reservation);
 for(const [body,h,s,n] of [[Buffer.concat([raw,Buffer.from(" ")]),header,secret,now],[raw,header,secret,now+300001],[raw,header,"wrong-secret-long-enough",now],[raw,header+",t="+t,secret,now],[Buffer.alloc(128*1024+1),header,secret,now]])assert.throws(()=>verifyMuxIngestEvent(body,h,s,n));
});
test("overlarge and non-success provider responses fail closed",async()=>{
 for(const response of [()=>new Response("x".repeat(128*1024+1)),()=>new Response("{}",{status:503}),()=>new Response("{}",{headers:{"content-length":"999999"}})]){
  const p=createMuxTestIngest({env,fetcher:async()=>response()});await assert.rejects(p.create(reservation));
 }
});

test("test upload cancellation requires a matching private test reservation and exact provider acknowledgement",async()=>{
 const base={...upload,test:true,new_asset_settings:{...upload.new_asset_settings,test:true,playback_policies:["signed"]}};
 let observed=base,ack={...base,status:"cancelled"},calls=[];
 const p=createMuxTestIngest({env,fetcher:async(url,opts)=>{
  calls.push([url,opts.method]);return json(opts.method==="PUT"?ack:observed);
 }});
 const path="https://api.mux.com/video/v1/uploads/"+uploadId;
 assert.deepEqual(await p.cancel(reservation,uploadId),{state:"cancelled"});
 assert.deepEqual(calls,[[path,"GET"],[path+"/cancel","PUT"]]);
 for(const patch of [{id:"foreign_upload"},{test:false,new_asset_settings:{...base.new_asset_settings,test:false}},
   {new_asset_settings:{...base.new_asset_settings,passthrough:"foreign"}},
   {new_asset_settings:{...base.new_asset_settings,playback_policies:["public"]}},
   {status:"asset_created",asset_id:assetId},{asset_id:assetId}]){
  observed={...base,...patch};calls=[];await assert.rejects(p.cancel(reservation,uploadId));
  assert.deepEqual(calls,[[path,"GET"]]);
 }
 observed={...base,status:"cancelled"};calls=[];
 assert.deepEqual(await p.cancel(reservation,uploadId),{state:"cancelled"});
 assert.deepEqual(calls,[[path,"GET"]]);
 observed=base;ack={...base,status:"waiting"};calls=[];
 await assert.rejects(p.cancel(reservation,uploadId));
 assert.equal(calls.length,2,"Do not retry ambiguous cancellation");
});

// The hostname here is synthetic, not a claim that Mux uses this name in
// production. The operator must review the actual provider-returned hostname.
test("new Mux upload URLs require a reviewed exact hostname and private test settings",async()=>{
 const hostname="fixture-uploads.mux.com",url="https://"+hostname+"/opaque/upload?token=fixture";
 const approved={...env,HOOPREELS_MUX_REVIEWED_UPLOAD_HOSTS:hostname};
 const p=(config,value)=>createMuxTestIngest({env:config,fetcher:async()=>json({...upload,url:value})});
 assert.equal((await p(approved,url).create(reservation)).uploadUrl,url);
 await assert.rejects(p(env,url).create(reservation));
 for(const value of ["https://"+hostname+".evil.example/x","https://another.mux.com/x","https://"+hostname+"@evil.example/x","http://"+hostname+"/x","https://"+hostname+":8443/x","https://"+hostname+"/","#bad"])await assert.rejects(p(approved,value).create(reservation));
 for(const host of ["*.mux.com","mux.com","api.mux.com","fixture.mux.com.evil.example","fixture.mux.com/","https://fixture.mux.com"])assert.throws(()=>p({...env,HOOPREELS_MUX_REVIEWED_UPLOAD_HOSTS:host},url));
});

test("direct fixture transfer sends bounded bytes once without forwarding Mux API credentials",async()=>{
 const bytes=Buffer.from("000000006674797069736f6d","hex"),calls=[];
 const p=createMuxTestIngest({env,fetcher:async(url,options)=>{
  calls.push([url,options]);
  return new Response(null,{status:200});
 }});
 const grant={uploadId,uploadUrl:upload.url,expiresInSeconds:600};
 assert.deepEqual(await p.transferFixture(grant,bytes),{state:"transfer_acknowledged"});
 assert.equal(calls.length,1);assert.equal(calls[0][0],upload.url);
 const opts=calls[0][1];
 assert.equal(opts.method,"PUT");assert.equal(opts.redirect,"error");
 assert.deepEqual(opts.headers,{"Content-Type":"video/mp4","Content-Length":String(bytes.length)});
 assert.deepEqual(opts.body,bytes);
 for(const bad of [{...grant,uploadUrl:"https://attacker.invalid/upload"},{...grant,uploadId:"another_upload"},{...grant,expiresInSeconds:601}])await assert.rejects(p.transferFixture(bad,bytes));
 await assert.rejects(p.transferFixture(grant,Buffer.alloc(10485761)));
 assert.equal(calls.length,1);
 for(const status of [308,401,429,500]){
  let n=0;const q=createMuxTestIngest({env,fetcher:async()=>{n++;return new Response(null,{status});}});
  await assert.rejects(q.transferFixture(grant,bytes));assert.equal(n,1);
 }
});

// Server-only Mux ingest transport. No route, automatic retry or public playback.
// Test assets only until durable owner-bound reservations, byte/duration limits,
// budget, cleanup and moderation acceptance are connected.
import {createHmac,timingSafeEqual} from "node:crypto";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=/^[A-Za-z0-9_-]{8,120}$/;
const max=128*1024;
const fail=()=>Error("Mux ingest unavailable or unconfirmed");
const origin="https://api.synthetic.invalid";
export async function boundedJson(r){
 if(!r.ok||r.redirected||!r.body){await r.body?.cancel().catch(()=>{});throw fail();}
 const length=r.headers.get("content-length");
 if(length!==null&&(!/^[0-9]+$/.test(length)||Number(length)>max)){await r.body.cancel().catch(()=>{});throw fail();}
 const reader=r.body.getReader(),parts=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;
 if(!(value instanceof Uint8Array)||value.length>max-n){await reader.cancel().catch(()=>{});throw fail();}
 n+=value.length;parts.push(value);}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));
 }finally{reader.releaseLock();}
}
// Mux announced the transition from Google Storage to mux.com subdomains.
// https://www.synthetic.invalid/docs/changelog/direct-upload-domain-change
// Keep the legacy exact path proof; accept new opaque URLs only on a reviewed
// exact upload hostname supplied by the operator, never a caller or wildcard.
export function safeUploadUrl(value,uploadId,reviewedHosts){
 if(typeof value!=="string"||value.length>8192||/\s/.test(value))return false;
 try{
  const u=new URL(value);
  if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash)return false;
  if(u.hostname==="storage.synthetic.invalid")return /^\/video-storage-[a-z0-9-]+-uploads\//.test(u.pathname)&&u.pathname.split("/").length===3&&u.pathname.split("/")[2]===uploadId&&
   Boolean(u.searchParams.get("upload_id"))&&Boolean(u.searchParams.get("Signature")||u.searchParams.get("X-Goog-Signature"));
  // The authenticated provider response binds the opaque URL to its upload ID.
  // Do not parse or rebuild its signed path/query, or allow a non-upload host.
  return reviewedHosts.has(u.hostname)&&u.pathname!=="/"&&u.pathname.length>1;
 }catch{return false;}
}
function testUploadSettings(data,passthrough){
 const settings=data?.new_asset_settings;
 return settings?.passthrough===passthrough&&
  (data.test===true||settings.test===true)&&data.test!==false&&settings.test!==false&&
  Array.isArray(settings.playback_policies)&&settings.playback_policies.length===1&&settings.playback_policies[0]==="signed";
}
function opaqueTag(reservation){if(typeof reservation!=="string"||!uuid.test(reservation))throw fail();return "hc-test:"+reservation.toLowerCase();}
export function createMuxTestIngest({env=process.env,fetcher=fetch}={}){
 if(env.HOOPREELS_MUX_TEST_INGEST_ENABLED!=="true")throw fail();
 const rawHosts=env.HOOPREELS_MUX_REVIEWED_UPLOAD_HOSTS??"";
 if(typeof rawHosts!=="string"||rawHosts.length>1024)throw fail();
 const reviewedHosts=new Set(rawHosts?rawHosts.split(","):[]);
 if(reviewedHosts.size>10||[...reviewedHosts].some(host=>! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+synthetic\.invalid$/.test(host)||["api.synthetic.invalid","stream.synthetic.invalid","image.synthetic.invalid","www.synthetic.invalid","dashboard.synthetic.invalid"].includes(host)))throw fail();
 const token=env.MUX_TOKEN_ID,secret=env.MUX_TOKEN_SECRET;
 if(typeof token!=="string"||typeof secret!=="string"||!token||!secret||token.length>512||secret.length>512||/[\s:]/.test(token)||/\s/.test(secret))throw fail();
 const authorization="Basic "+Buffer.from(token+":"+secret).toString("base64");
 async function request(path,method="GET",body){
  const response=await fetcher(origin+path,{method,headers:{Authorization:authorization,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
  const payload=await boundedJson(response);
  if(!payload||typeof payload!=="object"||!payload.data||typeof payload.data!=="object"||Array.isArray(payload.data))throw fail();
  return payload.data;
 }
 return {
  // One provider operation. Caller must reserve the attempt durably first and
  // reconcile uncertain POST outcomes rather than creating another upload.
  async create(reservation){
   const passthrough=opaqueTag(reservation);
   const data=await request("/video/v1/uploads","POST",{timeout:600,cors_origin:"https://app.synthetic.invalid",test:true,
    new_asset_settings:{playback_policies:["signed"],video_quality:"basic",max_resolution_tier:"1080p",master_access:"none",test:true,passthrough}});
   if(typeof data.id!=="string"||!id.test(data.id)||data.status!=="waiting"||data.timeout!==600||
      !testUploadSettings(data,passthrough)||!safeUploadUrl(data.url,data.id,reviewedHosts))throw fail();
   return {uploadId:data.id,uploadUrl:data.url,expiresInSeconds:600};
  },
  // One bounded direct PUT for the previously reserved, reviewed synthetic
  // fixture. The authenticated upload URL is the only credential sent.
  // No chunk retry, redirect, response-body logging or publication.
  async transferFixture(grant,bytes){
   if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>10485760||
      typeof grant?.uploadId!=="string"||!id.test(grant.uploadId)||
      grant.expiresInSeconds!==600||!safeUploadUrl(grant.uploadUrl,grant.uploadId,reviewedHosts))throw fail();
   let response;
   try{
    response=await fetcher(grant.uploadUrl,{method:"PUT",headers:{"Content-Type":"video/mp4","Content-Length":String(bytes.length)},
      body:bytes,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
    if(response.redirected||![200,201,204].includes(response.status))throw fail();
    // A successful transfer is not an asset-ready or moderation receipt.
    return {state:"transfer_acknowledged"};
   }catch{throw fail();}
   finally{await response?.body?.cancel().catch(()=>{});}
  },
  // Explicit reconciliation only, using the durable reservation's known
  // upload ID. Never cancel a foreign upload or guess an ID after a lost POST.
  // If an asset was created concurrently, leave it for separate reviewed cleanup.
  async cancel(reservation,uploadId){
   const passthrough=opaqueTag(reservation);
   if(typeof uploadId!=="string"||!id.test(uploadId))throw fail();
   const path="/video/v1/uploads/"+uploadId;
   const owned=d=>d.id===uploadId&&testUploadSettings(d,passthrough);
   const d=await request(path);
   if(!owned(d))throw fail();
   if(d.status==="cancelled"||d.status==="timed_out"){
    if(d.asset_id!=null)throw fail();
    return {state:"cancelled"};
   }
   if(d.status!=="waiting"||d.asset_id!=null)throw fail();
   const cancelled=await request(path+"/cancel","PUT",{});
   if(!owned(cancelled)||cancelled.status!=="cancelled"||cancelled.asset_id!=null)throw fail();
   return {state:"cancelled"};
  },
  async status(reservation,uploadId){
   const passthrough=opaqueTag(reservation);
   if(typeof uploadId!=="string"||!id.test(uploadId))throw fail();
   const d=await request("/video/v1/uploads/"+uploadId);
   if(d.id!==uploadId||!testUploadSettings(d,passthrough))throw fail();
   if(d.status==="asset_created"){
    if(typeof d.asset_id!=="string"||!id.test(d.asset_id))throw fail();
    const a=await request("/video/v1/assets/"+d.asset_id);
    if(a.id!==d.asset_id||a.passthrough!==passthrough||a.test!==true)throw fail();
    if(a.status==="preparing")return {state:"processing"};
    if(a.status==="errored")return {state:"failed"};
    if(a.status!=="ready"||typeof a.duration!=="number"||!Number.isFinite(a.duration)||a.duration<=0||a.duration>10||
       !Array.isArray(a.playback_ids)||a.playback_ids.length!==1||a.playback_ids[0]?.policy!=="signed"||!id.test(a.playback_ids[0]?.id??""))throw fail();
    // No signed URL, no approval, no catalog insertion.
    return {state:"requires_moderation",assetId:a.id,playbackId:a.playback_ids[0].id,duration:a.duration};
   }
   if(d.status==="waiting")return {state:"waiting"};
   if(["errored","cancelled","timed_out"].includes(d.status))return {state:"failed"};
   throw fail();
  }
 };
}
// Authenticate raw event bytes before JSON parsing. The returned event is only
// evidence for reconciliation, never a publication decision. Durable event-ID
// deduplication and matching reservation/asset are required by the future route.
export function verifyMuxIngestEvent(raw,header,secret,now=Date.now()){
 if(!(raw instanceof Uint8Array)||raw.length===0||raw.length>max||typeof header!=="string"||header.length>2048||
 typeof secret!=="string"||secret.length<16||secret.length>4096||!Number.isFinite(now))throw fail();
 const fields=header.split(",").map(s=>s.trim()),times=fields.filter(s=>s.startsWith("t=")),signatures=fields.filter(s=>s.startsWith("v1=")).map(s=>s.slice(3));
 if(times.length!==1||!/^t=[0-9]{1,12}$/.test(times[0])||!signatures.length||signatures.length>8||signatures.some(s=>!/^[0-9a-f]{64}$/i.test(s)))throw fail();
 const stamp=times[0].slice(2),time=Number(stamp)*1000;
 if(!Number.isSafeInteger(time)||Math.abs(now-time)>300000)throw fail();
 const expected=createHmac("sha256",secret).update(stamp+".").update(raw).digest();
 if(!signatures.some(s=>timingSafeEqual(expected,Buffer.from(s,"hex"))))throw fail();
 const event=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
 if(!event||typeof event.id!=="string"||!uuid.test(event.id)||typeof event.type!=="string"||event.type.length>120||!event.data||typeof event.data!=="object"||Array.isArray(event.data))throw fail();
 return event;
}

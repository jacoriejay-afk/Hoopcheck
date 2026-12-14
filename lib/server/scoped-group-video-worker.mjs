// Dedicated approved worker host only. No public upload grant.
import {createHash} from "node:crypto";
import {scopedVideoSourcePath,videoSourceBucket} from "./scoped-group-video-source.mjs";
import {boundedJson,safeUploadUrl} from "../hoopreels/mux-ingest.mjs";
import {inspectVideoBytes} from "../../scripts/run-story-video-inspection.mjs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const providerId=/^[A-Za-z0-9_-]{8,120}$/;
const hash=/^[0-9a-f]{64}$/;
const MAX=50*1024*1024;
const fail=()=>Error("Group video worker unavailable or requires reconciliation");
const validId=v=>typeof v==="string"&&providerId.test(v);
const digest=b=>createHash("sha256").update(b).digest("hex");
const enabled=env=>env.HOOPCHECK_SCOPED_VIDEO_WORKER_ENABLED==="true"&&env.HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED==="true";
export function createScopedGroupVideoProvider({env=process.env,fetcher=fetch}={}){
 if(env.HOOPCHECK_SCOPED_VIDEO_WORKER_ENABLED!=="true"||env.HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED!=="true")throw fail();
 const token=env.MUX_TOKEN_ID,secret=env.MUX_TOKEN_SECRET;
 if(!token||!secret||token.length>512||secret.length>512||/[\s:]/.test(token)||/\s/.test(secret))throw fail();
 const raw=env.HOOPCHECK_SCOPED_VIDEO_REVIEWED_UPLOAD_HOSTS??"";
 if(typeof raw!=="string"||raw.length>1024)throw fail();
 const hosts=new Set(raw?raw.split(","):[]);
 if(hosts.size>10||[...hosts].some(h=>! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+mux\.com$/.test(h)||["api.mux.com","stream.mux.com","image.mux.com","www.mux.com","dashboard.mux.com"].includes(h)))throw fail();
 const auth="Basic "+Buffer.from(token+":"+secret).toString("base64");
 const request=(path,method="GET",body)=>fetcher("https://api.mux.com"+path,{method,headers:{Authorization:auth,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
 async function req(path,method="GET",body){
  const response=await request(path,method,body);
  const r=await boundedJson(response);
  if(!r?.data||typeof r.data!=="object"||Array.isArray(r.data))throw fail();
  return r.data;
 }
 const matchUpload=(u,post)=>u?.new_asset_settings?.passthrough==="hc-group-video:"+post&&
  (u.test===undefined||u.test===false)&&(u.new_asset_settings.test===undefined||u.new_asset_settings.test===false)&&
  Array.isArray(u.new_asset_settings.playback_policies)&&u.new_asset_settings.playback_policies.length===1&&u.new_asset_settings.playback_policies[0]==="signed";
 return {
  async create(post){
   if(!uuid.test(post))throw fail();
   const u=await req("/video/v1/uploads","POST",{timeout:600,cors_origin:"https://hoopcheck.online",test:false,new_asset_settings:{passthrough:"hc-group-video:"+post,playback_policies:["signed"],video_quality:"basic",max_resolution_tier:"1080p",master_access:"none",test:false}});
   if(!validId(u.id)||u.status!=="waiting"||u.timeout!==600||!matchUpload(u,post)||!safeUploadUrl(u.url,u.id,hosts))throw fail();
   return {uploadId:u.id,url:u.url};
  },
  async transfer(grant,bytes,contentType){
   if(!validId(grant?.uploadId)||!safeUploadUrl(grant.url,grant.uploadId,hosts)||!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX||contentType!=="video/mp4")throw fail();
   let r;
   try{r=await fetcher(grant.url,{method:"PUT",headers:{"Content-Type":contentType,"Content-Length":String(bytes.length)},body:bytes,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(120000)});
    if(r.redirected||![200,201,204].includes(r.status))throw fail();
    return true;
   }finally{await r?.body?.cancel().catch(()=>{});}
  },
  async asset(post,uploadId){
   if(!uuid.test(post)||!validId(uploadId))throw fail();
   const u=await req("/video/v1/uploads/"+uploadId);
   if(u.id!==uploadId||!matchUpload(u,post))throw fail();
   if(u.status==="waiting")return null;
   if(u.status!=="asset_created"||!validId(u.asset_id))throw fail();
   const a=await req("/video/v1/assets/"+u.asset_id);
   if(a.id!==u.asset_id||a.passthrough!=="hc-group-video:"+post||(a.test!==undefined&&a.test!==false))throw fail();
   if(a.status==="preparing")return null;
   const p=a.playback_ids;
   if(a.status!=="ready"||typeof a.duration!=="number"||!Number.isFinite(a.duration)||a.duration<=0||a.duration>60||!Array.isArray(p)||p.length!==1||!validId(p[0]?.id)||p[0].policy!=="signed")throw fail();
   return {assetId:a.id,playbackId:p[0].id};
  },
  async moderate(assetId){
   if(!validId(assetId))throw fail();
   const job=await req("/robots/v1/jobs/moderate","POST",{parameters:{asset_id:assetId,thresholds:{sexual:0.3,violence:0.4},sampling_interval:5,max_samples:13,on_flagged:{action:"delete_playback_ids"}}});
   if(!validId(job.id)||job.workflow!=="moderate"||job.parameters?.asset_id!==assetId||job.parameters?.on_flagged?.action!=="delete_playback_ids"||!["pending","running","processing","completed"].includes(job.status))throw fail();
   return job.id;
  },
  async moderation(assetId,jobId){
   if(!validId(assetId)||!validId(jobId))throw fail();
   const j=await req("/robots/v1/jobs/moderate/"+jobId);
   if(j.id!==jobId||j.workflow!=="moderate"||j.parameters?.asset_id!==assetId||j.parameters?.on_flagged?.action!=="delete_playback_ids")throw fail();
   if(["pending","running","processing"].includes(j.status))return null;
   if(j.status!=="completed"||typeof j.outputs?.exceeds_threshold!=="boolean")throw fail();
   return j.outputs.exceeds_threshold?"flagged":"human_review";
  },
  async remove(mediaId,uploadId,assetId){
   if(env.HOOPCHECK_SCOPED_MEDIA_CLEANUP_ACCEPTED!=="true"||!uuid.test(mediaId)||!validId(uploadId)||(assetId!==null&&!validId(assetId)))throw fail();
   const uploadPath="/video/v1/uploads/"+uploadId;
   const upload=await req(uploadPath);
   if(upload.id!==uploadId||!matchUpload(upload,mediaId))throw fail();
   if(upload.asset_id==null&&assetId===null){
    if(["cancelled","timed_out","errored"].includes(upload.status))return true;
    if(upload.status!=="waiting")throw fail();
    const cancelled=await req(uploadPath+"/cancel","PUT");
    if(cancelled.id===uploadId&&matchUpload(cancelled,mediaId)&&cancelled.status==="cancelled"&&cancelled.asset_id==null)return true;
    throw fail();
   }
   if(upload.status!=="asset_created"||!validId(upload.asset_id)||(assetId!==null&&assetId!==upload.asset_id))throw fail();
   const assetPath="/video/v1/assets/"+upload.asset_id;
   const before=await request(assetPath);
   if(before.status===404&&!before.redirected){await before.body?.cancel().catch(()=>{});return true;}
   const {data:asset}=await boundedJson(before)??{};
   if(asset?.id!==upload.asset_id||asset.passthrough!=="hc-group-video:"+mediaId||(asset.test!==undefined&&asset.test!==false))throw fail();
   const removed=await request(assetPath,"DELETE");
   try{if(removed.redirected||removed.status!==204)throw fail();}finally{await removed.body?.cancel().catch(()=>{});}
   const after=await request(assetPath);
   try{if(after.redirected||after.status!==404)throw fail();}finally{await after.body?.cancel().catch(()=>{});}
   return true;
  }
 };
}

const exact=(v,keys)=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
async function work(client,mediaId){
 if(typeof mediaId!=="string"||!uuid.test(mediaId))throw fail();
 const r=await client.rpc("fan_group_scoped_video_work",{p_media:mediaId}),v=r.data;
 if(r.error)throw fail();if(v===null)return null;
 if(!exact(v,["mediaId","submissionId","groupId","authorId","directory","byteCount","sha256","state","uploadId","assetId","playbackId","moderationId"])||v.mediaId!==mediaId||![v.mediaId,v.submissionId,v.groupId,v.authorId].every(x=>typeof x==="string"&&uuid.test(x))||!["men","women"].includes(v.directory)||!Number.isSafeInteger(v.byteCount)||v.byteCount<12||v.byteCount>MAX||typeof v.sha256!=="string"||!hash.test(v.sha256)||!["reserved","creating","issued","transferring","transferred","moderation_creating","moderation_submitted","human_review","flagged"].includes(v.state)||[v.uploadId,v.assetId,v.playbackId,v.moderationId].some(x=>x!==null&&!validId(x)))throw fail();
 return Object.freeze({...v});
}
async function ack(client,v,expected,next,value=null,extra=null){
 const r=await client.rpc("fan_group_scoped_video_advance",{p_media:v.mediaId,p_group:v.groupId,p_author:v.authorId,p_submission:v.submissionId,p_sha:v.sha256,p_expected:expected,p_next:next,p_value:value,p_extra:extra});
 if(r.error||r.data!==true)throw fail();
}
export async function runScopedGroupVideoUpload({client,mediaId,bytes,env=process.env,provider,inspect=inspectVideoBytes}){
 if(!enabled(env))throw fail();
 const v=await work(client,mediaId);if(!v||v.state!=="reserved")return "held";
 if(!Buffer.isBuffer(bytes)||bytes.length!==v.byteCount||digest(bytes)!==v.sha256)throw fail();
 const input=Buffer.from(bytes),facts=await inspect(input,"video/mp4");
 if(facts?.state!=="verified"||facts.sha256!==v.sha256||!Number.isSafeInteger(facts.duration_ms)||facts.duration_ms<1||facts.duration_ms>60000||!Number.isSafeInteger(facts.width)||!Number.isSafeInteger(facts.height)||facts.width<1||facts.height<1||Math.max(facts.width,facts.height)>1920||Math.min(facts.width,facts.height)>1080||typeof facts.audio!=="boolean"||digest(input)!==v.sha256)throw fail();
 const mux=provider??createScopedGroupVideoProvider({env});
 await ack(client,v,"reserved","creating");
 const grant=await mux.create(v.mediaId);if(!validId(grant?.uploadId))throw fail();
 await ack(client,v,"creating","issued",grant.uploadId);
 await ack(client,v,"issued","transferring");
 if(await mux.transfer(grant,input,"video/mp4")!==true)throw fail();
 await ack(client,v,"transferring","transferred");
 return "transferred";
}
export async function reconcileScopedGroupVideo({client,mediaId,env=process.env,provider}){
 if(!enabled(env))throw fail();
 const v=await work(client,mediaId);if(!v||!["transferring","transferred","moderation_submitted"].includes(v.state))return "held";
 const mux=provider??createScopedGroupVideoProvider({env});
 if(v.state==="transferring"||v.state==="transferred"){
  if(!validId(v.uploadId))throw fail();
  const a=await mux.asset(v.mediaId,v.uploadId);if(a===null)return "processing";
  if(!validId(a?.assetId)||!validId(a?.playbackId))throw fail();
  // Recover a lost PUT receipt only from the bound ready asset. Never replay the PUT.
  if(v.state==="transferring")await ack(client,v,"transferring","transferred");
  await ack(client,v,"transferred","moderation_creating",a.assetId,a.playbackId);
  const job=await mux.moderate(a.assetId);if(!validId(job))throw fail();
  await ack(client,v,"moderation_creating","moderation_submitted",job);
  return "moderation_submitted";
 }
 if(!validId(v.assetId)||!validId(v.moderationId)||!validId(v.playbackId)||!validId(v.uploadId))throw fail();
 // Flagged moderation can remove playback IDs, so poll the bound job first.
 const state=await mux.moderation(v.assetId,v.moderationId);if(state===null)return "processing";
 if(!["human_review","flagged"].includes(state))throw fail();
 if(state==="human_review"){const a=await mux.asset(v.mediaId,v.uploadId);if(!a||a.assetId!==v.assetId||a.playbackId!==v.playbackId)throw fail();}
 await ack(client,v,"moderation_submitted",state);
 return state;
}

 // Read only from the independently configured exact private project and path.
 // Never follow a caller-provided URL or read an unbounded provider response.
export async function downloadScopedGroupVideo(v,env=process.env,fetcher=fetch,signal){
 if(!enabled(env)||env.HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED!=="true"||!Number.isSafeInteger(v?.byteCount)||v.byteCount<12||v.byteCount>MAX||typeof v.sha256!=="string"||!hash.test(v.sha256))throw fail();
 const origin=env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!origin||origin!==env.HOOPCHECK_APPROVED_GROUP_VIDEO_PROJECT_URL||!key||/\s/.test(key))throw fail();
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash||!/^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname))throw fail();
 url.pathname="/storage/v1/object/authenticated/"+videoSourceBucket+"/"+scopedVideoSourcePath(v);
 const r=await fetcher(url.toString(),{headers:{Authorization:"Bearer "+key,apikey:key,"Accept-Encoding":"identity"},cache:"no-store",redirect:"error",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000)});
 const length=r.headers.get("content-length");
 if(!r.ok||r.redirected||!r.body||r.headers.get("content-type")?.split(";")[0]!=="video/mp4"||(r.headers.has("content-encoding")&&r.headers.get("content-encoding")!=="identity")||(length!==null&&(!/^\d+$/.test(length)||Number(length)!==v.byteCount))){await r.body?.cancel().catch(()=>{});throw fail();}
 const reader=r.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>v.byteCount||size>MAX){await reader.cancel();throw fail();}chunks.push(Buffer.from(value));}}
 finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks,size);
 if(size!==v.byteCount||digest(bytes)!==v.sha256)throw fail();
 return bytes;
}
export async function processScopedGroupVideoSource({client,mediaId,env=process.env,provider,inspect=inspectVideoBytes,download=downloadScopedGroupVideo}){
 if(!enabled(env)||env.HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED!=="true")throw fail();
 const v=await work(client,mediaId);if(!v||v.state!=="reserved")return "held";
 const ready=async()=>{const r=await client.rpc("fan_group_scoped_video_source_ready",{p_media:mediaId});if(r.error)throw fail();return r.data===true;};
 if(!await ready())return "held";
 const bytes=await download(v,env);
 if(!await ready())return "held";
 return runScopedGroupVideoUpload({client,mediaId,bytes,env,provider,inspect});
}

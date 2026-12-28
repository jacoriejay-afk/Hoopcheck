// Dedicated one-job protected operator. No scheduler, automatic retries,
// public entry point or implicit provider/storage access. Source default off.
import {cleanupStorageReel} from "../lib/hoopreels/storage-reel-cleanup.mjs";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {prepareStorageReel,reviewStorageReel} from "../lib/hoopreels/storage-reel-processing.mjs";
import {validateReelLease} from "../lib/hoopreels/reel-source-lease.mjs";
import {isolatedProjectOrigin,isolatedProjectRef,isolatedWorkerBindingMatches} from "../lib/server/isolated-worker-project.mjs";
import {productionProjectOrigin,productionProjectRef,productionWorkerBindingMatches} from "../lib/server/production-worker-project.mjs";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{64}$/;
const hash=b=>createHash("sha256").update(b).digest("hex");
const canonical=v=>hash(Buffer.from(JSON.stringify(v)));
const bucket="hoopfeed-private-videos",MOD="https://api.openai.com/v1/moderations";
const error=()=>Error("Storage Reel operation held");
const max=50*1024*1024;

async function bytesOf(response,limit){
 if(!response?.ok||response.redirected||!response.body||!Number.isSafeInteger(limit)||limit<1||limit>max)throw error();
 const length=response.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw error();
 const reader=response.body.getReader(),parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw error();parts.push(Buffer.from(value));}
 return Buffer.concat(parts,size);
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}

export async function runStorageReelWorker({mode,postId,fence,env=process.env,createClient,request=fetch,prepare=prepareStorageReel,review=reviewStorageReel}={}){
 if(mode==="cleanup"?env.HOOPREELS_STORAGE_CLEANUP_ENABLED!=="true":env.HOOPREELS_STORAGE_WORKER_ENABLED!=="true")return "disabled";
 if(!["prepare","scan","cleanup","process","next"].includes(mode)||(mode!=="next"&&!UUID.test(postId??""))||(mode==="next"&&postId)||(mode==="scan"||mode==="cleanup")&&!UUID.test(fence??""))throw error();
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY,apiKey=env.OPENAI_API_KEY;
 const pinned=origin===isolatedProjectOrigin&&isolatedWorkerBindingMatches(origin,isolatedProjectRef,key)||
  env.HOOPREELS_STORAGE_PRODUCTION_APPROVED==="true"&&origin===productionProjectOrigin&&productionWorkerBindingMatches(origin,productionProjectRef,key);
 if(!pinned||origin!==env.HOOPREELS_STORAGE_APPROVED_ORIGIN||
   (["scan","process","next"].includes(mode)&&(typeof apiKey!=="string"||!apiKey||apiKey.length>512||/\s/.test(apiKey))))throw error();
 const currentConfig=()=>{
  if((mode==="cleanup"?env.HOOPREELS_STORAGE_CLEANUP_ENABLED!=="true":env.HOOPREELS_STORAGE_WORKER_ENABLED!=="true")||env.NEXT_PUBLIC_SUPABASE_URL!==origin||env.SUPABASE_SERVICE_ROLE_KEY!==key||
    env.HOOPREELS_STORAGE_APPROVED_ORIGIN!==origin||env.OPENAI_API_KEY!==apiKey||
    (origin===productionProjectOrigin&&env.HOOPREELS_STORAGE_PRODUCTION_APPROVED!=="true"))throw error();
 };
 currentConfig();
 const make=createClient??(await import("@supabase/supabase-js")).createClient;
 const db=make(origin,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},global:{fetch:(url,options)=>request(url,{...options,redirect:"error",signal:AbortSignal.timeout(30000)})}});
 if(mode==="next"||mode==="process"){
  if(mode==="next"){
   currentConfig();const next=await db.rpc("next_storage_reel");currentConfig();
   if(next.error)throw error();if(next.data===null)return "idle";
   if(!UUID.test(next.data??""))throw error();postId=next.data;
  }
  const stored=await runStorageReelWorker({mode:"prepare",postId,env,createClient,request,prepare,review});
  if(stored?.state!=="stored"||stored.postId!==postId||!UUID.test(stored.fence??""))return "held";
  return runStorageReelWorker({mode:"scan",postId,fence:stored.fence,env,createClient,request,prepare,review});
 }
 if(mode==="cleanup")return cleanupStorageReel({client:db,postId,fence,assertCurrent:async()=>currentConfig(),enabled:true});
 const cfg=await db.storage.getBucket(bucket);currentConfig();
 if(cfg.error||cfg.data?.public!==false||(cfg.data?.versioningStatus??cfg.data?.versioning_status)!=="DISABLED"||!cfg.data?.allowed_mime_types?.includes("video/mp4")||!cfg.data?.allowed_mime_types?.includes("image/jpeg")||!Number.isSafeInteger(cfg.data?.file_size_limit)||cfg.data.file_size_limit<max)throw error();
 const call=async(action,data={},f=fence)=>{
  currentConfig();const r=await db.rpc("storage_reel_worker",{p_action:action,p_post:postId,p_fence:f??null,p_data:data});currentConfig();
  if(r.error)throw error();return r.data;
 };
 const read=async(path,size,mime,digest)=>{
  currentConfig();if(!Number.isSafeInteger(size)||size<1||size>max||!SHA.test(digest))throw error();
  const url=origin+"/storage/v1/object/authenticated/"+bucket+"/"+path;
  const response=await request(url,{method:"GET",headers:{Authorization:"Bearer "+key,apikey:key,"Accept-Encoding":"identity"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)});
  if(response.url!==url||response.headers.get("content-type")?.split(";")[0]!==mime||![null,"identity"].includes(response.headers.get("content-encoding")))throw error();
  const data=await bytesOf(response,size);currentConfig();if(data.length!==size||hash(data)!==digest){data.fill(0);throw error();}return data;
 };
 const check=async(scope,states)=>{
  const r=await call("current",{},scope.fence);
  return !!r&&states.includes(r.state)&&r.post_id===scope.post_id&&r.owner_id===scope.owner_id&&r.fence===scope.fence&&
    r.source_id===scope.source_id&&r.source_sha256===scope.source_sha256&&
    (!scope.video_id||(r.video_id===scope.video_id&&r.video_version===scope.video_version&&r.thumbnail_id===scope.thumbnail_id&&r.thumbnail_version===scope.thumbnail_version));
 };
 let input,out,video,thumbnail;
 try{
  if(mode==="prepare"){
   const claim=await call("claim",{},null);if(!claim)return "held";
   const lease=validateReelLease(claim,postId);fence=lease.fence;
   const bound={post_id:lease.post_id,owner_id:lease.owner_id,fence,source_id:lease.source_id,source_sha256:lease.approved_sha256};
   if(!await check(bound,["claimed"]))throw error();
   input=await read(lease.source_reference.slice(bucket.length+1),lease.source_bytes,lease.content_type,lease.approved_sha256);
   const prepared=await prepare({postId,lease,bytes:input,assertCurrent:()=>check(bound,["claimed"])});
   if(prepared.state!=="prepared"||prepared.publication_authorized!==false)throw error();
   out=prepared;
   const e=out.evidence;
   if(e.source_sha256!==lease.approved_sha256||hash(out.encoded)!==e.video_sha256||hash(out.thumbnail)!==e.thumbnail_sha256)throw error();
   if(await call("begin_store",{...e,evidence_sha256:out.evidence_sha256})!==true)throw error();
   const prefix="reel-processed/"+lease.owner_id+"/"+postId+"/"+fence+"/";
   for(const [name,bytes,mime,digest] of [["video.mp4",out.encoded,"video/mp4",e.video_sha256],["thumbnail.jpg",out.thumbnail,"image/jpeg",e.thumbnail_sha256]]){
    if(!await check(bound,["storing"]))throw error();
    const r=await db.storage.from(bucket).upload(prefix+name,bytes,{contentType:mime,cacheControl:"0",upsert:false});currentConfig();
    if(r.error||r.data?.path!==prefix+name)throw error();
    const readback=await read(prefix+name,bytes.length,mime,digest);readback.fill(0);
   }
   if(await call("stored",{video_sha256:e.video_sha256,thumbnail_sha256:e.thumbnail_sha256})!==true)throw error();
   // Explicit returned fence is needed for the separate scan invocation.
   return {state:"stored",postId,fence};
  }
  const receipt=await call("claim_scan");if(!receipt)return "held";
  if(receipt.post_id!==postId||receipt.fence!==fence||!UUID.test(receipt.owner_id??"")||!UUID.test(receipt.scan_id??"")||
    !await check(receipt,["scanning"]))throw error();
  const prefix="reel-processed/"+receipt.owner_id+"/"+postId+"/"+fence+"/";
  video=await read(prefix+"video.mp4",receipt.video_bytes,"video/mp4",receipt.video_sha256);
  thumbnail=await read(prefix+"thumbnail.jpg",receipt.thumbnail_bytes,"image/jpeg",receipt.thumbnail_sha256);
  const result=await review({receipt,video,thumbnail,assertCurrent:()=>check(receipt,["scanning"]),review:async(input,scope)=>{
   if(input.model!=="omni-moderation-latest"||input.input?.type!=="image_url"||scope.input_sha256!==input.input_sha256||
      !await check(receipt,["scanning"]))throw error();
   const scope_sha256=canonical(scope),grant={scan_id:receipt.scan_id,sequence:scope.sequence,input_sha256:input.input_sha256,scope_sha256};
   if(await call("burn",grant)!==true||!await check(receipt,["scanning"]))throw error();
   currentConfig();
   const r=await request(MOD,{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify({model:input.model,input:[input.input]}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
   if(r.url!==MOD||r.status!==200||r.headers.get("content-type")?.split(";")[0]!=="application/json")throw error();
   const raw=await bytesOf(r,128*1024);
   const j=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)),providerHash=hash(raw);
   raw.fill(0);
   if(typeof j.id!=="string"||!/^modr[-_][A-Za-z0-9_-]{1,180}$/.test(j.id)||typeof j.model!=="string"||
      !/^omni-moderation-(?:latest|\d{4}-\d{2}-\d{2})$/.test(j.model)||!Array.isArray(j.results)||j.results.length!==1||
      typeof j.results[0]?.flagged!=="boolean"||!await check(receipt,["scanning"]))throw error();
   const state=j.results[0].flagged?"review":"no_signal",receipt_sha256=canonical({...grant,state,providerHash,providerId:j.id,model:j.model});
   if(await call("settle",{...grant,state,receipt_sha256})!==true)throw error();
   return {state,input_sha256:input.input_sha256,scope_sha256,receipt_sha256};
  }});
  if(!result.evidence_sha256||result.publication_authorized!==false)return "held";
  const decision=await call("finish",{scan_id:receipt.scan_id,state:result.state,evidence_sha256:result.evidence_sha256});
  return ["approved","flagged","held"].includes(decision)?decision:"held";
 }finally{input?.fill(0);out?.encoded?.fill(0);out?.thumbnail?.fill(0);video?.fill(0);thumbnail?.fill(0);}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{const result=await runStorageReelWorker({mode:process.argv[2],postId:process.argv[3],fence:process.argv[4]});console.log("storage_reel_worker: "+JSON.stringify(result));}
 catch{console.error("storage_reel_worker: held or requires reconciliation");process.exitCode=2;}
}

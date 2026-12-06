import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {runConfiguredVerificationWorkerOnce} from "../lib/native2/verification-video-worker.mjs";

const unavailable=()=>Error("Verification worker configuration unavailable");
const pinned=/^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/;
const projectPattern=/^[a-z0-9]{20}$/;
const MAX_VIDEO_BYTES=50*1024*1024;
const MAX_CONTROL_BYTES=1024*1024;

// Bound the actual decoded response stream before the SDK buffers a Blob.
// Content-Length is only an early rejection hint, never proof of size.
export async function boundedStorageResponse(response,maxBytes=MAX_VIDEO_BYTES){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_VIDEO_BYTES)throw unavailable();
 const declared=response.headers.get("content-length");
 if(declared!==null&&(!/^[0-9]+$/.test(declared)||!Number.isSafeInteger(Number(declared))||Number(declared)>maxBytes)){
  await response.body?.cancel().catch(()=>{});
  throw unavailable();
 }
 if(!response.body)return response;
 let count=0;
 const body=response.body.pipeThrough(new TransformStream({
  transform(chunk,controller){
   if(!(chunk instanceof Uint8Array)||chunk.byteLength>maxBytes-count)throw unavailable();
   count+=chunk.byteLength;
   controller.enqueue(chunk);
  },
 }));
 return new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers});
}

// Explicit operator invocation only. Do not run on web startup, CI or a cron
// until the pinned images, screening policy and host have been accepted.
export async function runVerificationWorkerCommand({
 env=process.env, inspect=execFileSync,
 createAdmin=async(url,key,options)=>{
  const {createClient}=await import("@supabase/supabase-js");
  return createClient(url,key,options);
 },
 worker=runConfiguredVerificationWorkerOnce
}={}){
 if(env.HOOPCHECK_VERIFICATION_WORKER_ENABLED!=="true")throw unavailable();
 const ref=env.HOOPCHECK_VERIFICATION_WORKER_PROJECT_REF;
 const url=env.NEXT_PUBLIC_SUPABASE_URL;
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 const validationImage=env.HOOPCHECK_VERIFICATION_VALIDATOR_IMAGE;
 const safetyImage=env.HOOPCHECK_VERIFICATION_SAFETY_IMAGE;
 if(!projectPattern.test(ref??"")||url!=="https://"+ref+".supabase.co"||
    typeof key!=="string"||key.length>8192||!pinned.test(validationImage??"")||
    !pinned.test(safetyImage??"")||validationImage===safetyImage||
    validationImage.split("@")[1]===safetyImage.split("@")[1])throw unavailable();
 // A local shape check is not authentication. The server verifies this key.
 // Keep the legacy service JWT contract required by the existing worker RPCs.
 try{
  const parts=key.split(".");
  if(parts.length!==3||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))throw unavailable();
  const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
  if(claims.role!=="service_role"||claims.ref!==ref)throw unavailable();
  const ids=new Set();
  for(const image of [validationImage,safetyImage]){
   const raw=inspect("docker",["image","inspect","--format",'{"id":{{json .Id}},"digests":{{json .RepoDigests}}}',image],
    {encoding:"utf8",timeout:10000,maxBuffer:16384,stdio:["ignore","pipe","pipe"]});
   const {id,digests}=JSON.parse(raw);
   if(typeof id!=="string"||!/^sha256:[a-f0-9]{64}$/.test(id)||
      !Array.isArray(digests)||!digests.includes(image)||ids.has(id))throw unavailable();
   ids.add(id);
  }
 }catch{throw unavailable();}
 const admin=await createAdmin(url,key,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{
   async fetch(input,init){
    const requestUrl=new URL(input instanceof Request?input.url:input);
    if(requestUrl.origin!==url)throw unavailable();
    const timeout=AbortSignal.timeout(30000);
    const callerSignal=init?.signal??(input instanceof Request?input.signal:undefined);
    const signal=callerSignal?AbortSignal.any([callerSignal,timeout]):timeout;
    const response=await fetch(input,{...init,redirect:"error",signal});
    const method=(init?.method??(input instanceof Request?input.method:"GET")).toUpperCase();
    // Successful object downloads must never exceed the media ceiling,
    // regardless of chunking, absent length or incorrect metadata.
    if(method==="GET"&&response.ok&&requestUrl.pathname.startsWith("/storage/v1/object/")){
     return boundedStorageResponse(response);
    }
    // All remaining RPC, metadata and error bodies are small control messages.
    // Apply the same streaming ceiling before an SDK attempts JSON buffering.
    return boundedStorageResponse(response,MAX_CONTROL_BYTES);
   },
  },
 });
 const result=await worker({admin,validationImage,safetyImage,enabled:true});
 if(!["idle","pending_review","requires_reconciliation"].includes(result?.state))throw unavailable();
 return {state:result.state};
}

// Finite queue drain for the approved dedicated host. Each call rechecks
// configuration and leases a fresh job. An ambiguous job halts the batch;
// neither a failed claim nor an unconfirmed finalization is retried.
export async function runVerificationWorkerBatch({env=process.env,...options}={}){
 const raw=env.HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS??"1";
 if(typeof raw!=="string"||! /^[1-5]$/.test(raw))throw unavailable();
 const limit=Number(raw);
 let processed=0;
 for(let i=0;i<limit;i++){
  const {state}=await runVerificationWorkerCommand({...options,env});
  if(state==="idle")return {state,processed};
  if(state==="requires_reconciliation")return {state,processed};
  processed++;
 }
 return {state:"limit_reached",processed};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const result=process.env.HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS===undefined?await runVerificationWorkerCommand():await runVerificationWorkerBatch();
  process.stdout.write(JSON.stringify(result)+"\n");
  if(result.state==="requires_reconciliation")process.exitCode=2;
 }catch{
  // No provider response, raw video, paths, identifiers or credential logs.
  process.stderr.write("Verification worker unavailable. Check approved host configuration.\n");
  process.exitCode=1;
 }
}

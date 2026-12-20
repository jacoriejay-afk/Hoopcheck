// Review-only, isolated Mux HTTP transport. No global fetch/env/default token.
import { cleanupPartialDirectMux } from "./direct-mux-partial-cleanup.mjs";
import { cleanupWithdrawnDirectReelMux } from "./direct-reel-mux-withdrawal.mjs";

const host = "https://api.mux.com";
const id = /^[A-Za-z0-9_-]{8,120}$/;
const robot = /^rjob_[A-Za-z0-9_-]{3,115}$/;
const maxBytes = 256 * 1024;
const limit = 25;
const maxPages = 4;
const statuses = new Set(["pending","processing","completed","errored","cancelled"]);
const failure = () => new Error("Isolated Mux cleanup evidence unavailable");
const plain = value => value !== null && typeof value === "object" && !Array.isArray(value);
function exact(value, pattern=id) {
 if (typeof value !== "string" || !pattern.test(value)) throw failure();
 return value;
}
async function boundedJson(res) {
 if (!/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? "")) throw failure();
 const len=res.headers.get("content-length");
 if (len!==null && (!/^\d+$/.test(len)||Number(len)>maxBytes)) throw failure();
 const reader=res.body?.getReader();
 if (!reader) throw failure();
 try {
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0, text="";
  while (true) {
   const {done,value}=await reader.read();
   if (done) break;
   bytes+=value.byteLength;
   if (bytes>maxBytes) throw failure();
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 } finally { void reader.cancel().catch(()=>{}); }
}
function isolatedMuxTransport({authorizedEnvironmentId, authorization, request}={}) {
 // supplied by trusted operator configuration only, not by app/DB row input.
 if (typeof authorizedEnvironmentId!=="string"||!authorizedEnvironmentId.trim()||
     typeof authorization!=="string"||!/^Basic [A-Za-z0-9+/]+=*$/.test(authorization)||
     typeof request!=="function") throw failure();
 async function call(path, method="GET", statuses=[200]) {
  const url=host+path;
  try {
   const response=await request(url,{method,redirect:"error",cache:"no-store",
     signal:AbortSignal.timeout(10_000),headers:{authorization,accept:"application/json"}});
   if (response?.redirected||response?.url!==url||!statuses.includes(response.status)) throw failure();
   if (response.status===204) {
    if (response.body!==null) throw failure();
    return {status:204};
   }
   return {status:response.status,json:await boundedJson(response)};
  } catch { throw failure(); }
 }
 return {call,authorizedEnvironmentId};
}
async function verifyIdentity(call, authorizedEnvironmentId) {
 const checked=(await call("/system/v1/whoami")).json?.data;
 if (!plain(checked)||checked.organization_name!=="HoopCheck"||
     checked.environment_name!=="HoopCheck Test"||checked.environment_type!=="development"||
     checked.environment_id!==authorizedEnvironmentId||!Array.isArray(checked.permissions)||
     !["video:read","video:write"].every(p=>checked.permissions.includes(p))) throw failure();
 return checked.environment_id;
}
export async function verifyIsolatedDirectMuxIdentity(config) {
 const {call,authorizedEnvironmentId}=isolatedMuxTransport(config);
 return verifyIdentity(call,authorizedEnvironmentId);
}
async function createIsolatedDirectReelMuxCleanupHttp(config) {
 const {call,authorizedEnvironmentId}=isolatedMuxTransport(config);
 const projectBinding=await verifyIdentity(call,authorizedEnvironmentId);
 const deletionObservations=new Set();
 const ownedReads=new Set();
 const data = async (path, expected, method) => {
  const result=(await call(path,method)).json?.data;
  if (!plain(result)||result.id!==expected) throw failure();
  return result;
 };
 const up=u=>"/video/v1/uploads/"+exact(u);
 const asset=a=>"/video/v1/assets/"+exact(a);
 return Object.freeze({
  exactIdentityV1:true, testAssetsOnly:true, projectBinding, readOnlyV1:true, isolatedCleanupV1:true,
  async listTestUploads(ref) {
   if(typeof ref!=="string"||!/^hc-reel-direct:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ref))throw failure();
   const matches=[],seen=new Set();
   for(let page=1;page<=maxPages;page++){
    const query=new URLSearchParams({limit:String(limit),page:String(page)});
    const batch=(await call("/video/v1/uploads?"+query)).json?.data;
    if(!Array.isArray(batch)||batch.length>limit)throw failure();
    if(!batch.length)return {environment:projectBinding,complete:true,matches};
    for(const item of batch){
     if(!plain(item)||seen.has(exact(item.id))||!plain(item.new_asset_settings))throw failure();
     seen.add(item.id);
     const settings=item.new_asset_settings;
     if(settings.passthrough!==ref)continue;
     matches.push({id:item.id,passthrough:ref,test:settings.test===true&&(item.test===undefined||item.test===true)});
    }
   }
   throw failure();
  },
  getUpload:u=>data(up(u),u),
  cancelUpload:u=>data(up(u)+"/cancel",u,"PUT"),
  getModeration:r=>data("/robots/v1/jobs/moderate/"+exact(r,robot),r),
  cancelJob:r=>data("/robots/v1/jobs/"+exact(r,robot)+"/cancel",r,"POST"),
  async listAllAssetJobs(a) {
   exact(a);
   const jobs=[], seen=new Set();
   for (let page=1;page<=maxPages;page++) {
    const query=new URLSearchParams({asset_id:a,limit:String(limit),page:String(page)});
    const batch=(await call("/robots/v1/jobs?"+query)).json?.data;
    if (!Array.isArray(batch)||batch.length>limit) throw failure();
    // One successful empty page terminates the documented page/limit traversal.
    if (!batch.length) return {asset_id:a,complete:true,jobs};
    for (const job of batch) {
     if (!plain(job)||seen.has(exact(job.id,robot))||typeof job.workflow!=="string"||
         !statuses.has(job.status)||(job.asset_id!==undefined&&job.asset_id!==a)) throw failure();
     seen.add(job.id);
     jobs.push({id:job.id,workflow:job.workflow,status:job.status});
    }
   }
   throw failure();
  },
  async getAsset(a) {
   const {status,json}=await call(asset(a),"GET",[200,404]);
   if (status===404) {
    // A same-run exact read and 204 deletion acknowledgement must precede even
    // a structured provider not-found. Lost/retried acknowledgements hold.
    const error=json?.error;
    if (!deletionObservations.has(a)||error?.type!=="not_found"||
        !Array.isArray(error.messages)||!error.messages.length||
        !error.messages.every(message=>typeof message==="string"&&message.trim())) throw failure();
    deletionObservations.delete(a);
    return {id:a,state:"absent_confirmed"};
   }
   const result=json?.data;
   if (!plain(result)||result.id!==a||result.test!==true) throw failure();
   ownedReads.add(a);
   return result;
  },
  async observePriorAssetAbsence(a) {
   const {status,json}=await call(asset(a),"GET",[200,404]);
   const error=json?.error;
   // The orchestrator must have a durable pre-delete witness before this read
   // is meaningful. A generic proxy or empty-body 404 is not evidence.
   return status===404&&error?.type==="not_found"&&Array.isArray(error.messages)&&
    error.messages.length>0&&error.messages.every(m=>typeof m==="string"&&m.trim()) ?
     {id:a,state:"absent_confirmed"} : null;
  },
  async deleteAsset(a) {
   if (!ownedReads.delete(a)) throw failure();
   await call(asset(a),"DELETE",[204]);
   deletionObservations.add(a);
   return {id:a,state:"delete_acknowledged"};
  }
 });
}

// Expose the fenced orchestration only; callers never get a general-purpose
// delete or cancel method. Provider HTTP failures hold rather than disclosing
// a provider body, auth header, playback URL, or ID.
export async function cleanupIsolatedDirectReelMuxHttp({reelId,db,...config}={}) {
 if (db?.withdrawalFenceV1!==true) return {state:"held_requires_reconciliation"};
 let mux;
 try { mux=await createIsolatedDirectReelMuxCleanupHttp(config); }
 catch { return {state:"held_requires_reconciliation"}; }
 return cleanupWithdrawnDirectReelMux({reelId,db,mux});
}

// No raw provider methods are exported; both paths use the same checked Test
// credentials and deny redirects/unexpected paths or response shapes.
export async function cleanupIsolatedPartialDirectMuxHttp({binding,lease,db,...config}={}) {
 if(db?.partialCleanupV1!==true||binding?.environment!==config.authorizedEnvironmentId)
  return {state:"held_requires_reconciliation"};
 let mux;
 try { mux=await createIsolatedDirectReelMuxCleanupHttp(config); }
 catch { return {state:"held_requires_reconciliation"}; }
 return cleanupPartialDirectMux({binding,lease,db,mux});
}

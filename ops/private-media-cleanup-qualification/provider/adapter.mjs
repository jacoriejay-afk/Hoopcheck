// Protected Test only. No default credentials, permit creation or dispatch.
import {createClient as supabaseClient} from "@supabase/supabase-js";
import {qualify} from "../runner.mjs";

const project="oibsppyngtbfaitlxlvl";
const origin="https://"+project+".supabase.co";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const buckets=new Set(["hoop-dm-media","hoopchat-group-private"]);
const unavailable=()=>new Error("Private media qualification held");
const requireProof=x=>{if(!x)throw unavailable();};
const same=(a,b)=>a&&b&&["bucket","path","id","version","ownerId","runId","kind"].every(k=>a[k]===b[k]);

function validKey(key){
 if(typeof key!=="string"||key.length>8192)return false;
 try{
  const parts=key.split(".");
  if(parts.length!==3||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))return false;
  const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
  // The provider independently verifies the signature. This check prevents
  // accidentally pointing a different project's credential at the Test host.
  return claims.role==="service_role"&&claims.ref===project;
 }catch{return false;}
}
function validObject(o){
 return o&&buckets.has(o.bucket)&&(o.kind==="linked"||o.kind==="orphan")&&uuid.test(o.id)&&uuid.test(o.ownerId)&&uuid.test(o.runId)&&
  typeof o.version==="string"&&/^[A-Za-z0-9._:-]{1,256}$/.test(o.version)&&
  typeof o.path==="string"&&o.path.length<=1024&&!/[\\\x00-\x1f\x7f]/.test(o.path)&&
  o.path.split("/").every(s=>s&&s!=="."&&s!=="..");
}

// The caller must obtain these values from the reviewed protected workflow.
// The SQL permit is independently pinned to the same run, fence and revision.
export function createPrivateMediaAdapter({projectOrigin,serviceKey,runId,fence,revision,githubRun,fetchImpl=fetch}={}){
 requireProof(projectOrigin===origin&&validKey(serviceKey)&&uuid.test(runId)&&uuid.test(fence)&&
  typeof revision==="string"&&/^[a-f0-9]{40}$/.test(revision)&&
  typeof githubRun==="string"&&/^[1-9][0-9]{0,19}$/.test(githubRun)&&typeof fetchImpl==="function");
 const scopedFetch=(input,init={})=>{
  const url=new URL(typeof input==="string"||input instanceof URL?input:input.url);
  requireProof(url.origin===origin);
  const timeout=AbortSignal.timeout(15000);
  return fetchImpl(input,{...init,redirect:"error",cache:"no-store",
   signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout});
 };
 const client=supabaseClient(origin,serviceKey,{global:{fetch:scopedFetch},
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 async function rpc(action,o){
  const {data,error}=await client.rpc("hc_private_media_qual_control",{
   p_action:action,p_run:runId,p_fence:fence,p_revision:revision,p_github_run:githubRun,
   p_bucket:o?.bucket??null,p_path:o?.path??null,p_id:o?.id??null,p_version:o?.version??null
  });
  requireProof(!error&&data&&typeof data==="object"); return data;
 }
 function binding(b){
  requireProof(b?.project===project&&uuid.test(b.ownerId)&&b.runId===runId&&b.fence===fence);
 }
 function object(b,o){
  binding(b);requireProof(validObject(o)&&o.ownerId===b.ownerId&&o.runId===runId);
 }
 async function list(o){
  const r=await client.storage.from(o.bucket).listV2({prefix:o.path,exactMatch:true,
   noncurrentVersions:"include",deleteMarkers:"include",limit:2,with_delimiter:false});
  requireProof(!r.error&&r.data?.hasNext===false&&!r.data.nextCursor&&
   Array.isArray(r.data.objects)&&Array.isArray(r.data.folders)&&r.data.folders.length===0);
  return r.data.objects;
 }
 async function providerIdentity(o){
  const bucket=await client.storage.getBucket(o.bucket);
  requireProof(!bucket.error&&bucket.data?.id===o.bucket&&bucket.data.public===false);
  const entries=await list(o);
  requireProof(entries.length===1);
  const e=entries[0];
  requireProof((e.key??e.name)===o.path&&e.id===o.id&&e.version===o.version&&
   e.archived_at==null&&e.is_delete_marker===false);
  const info=await client.storage.from(o.bucket).info(o.path,{versionId:o.version});
  const i=info.data;
  requireProof(!info.error&&i?.id===o.id&&i.version===o.version&&i.bucketId===o.bucket&&
   (i.name===o.path||i.name===o.path.split("/").at(-1))&&
   i.archivedAt==null&&i.isDeleteMarker===false);
 }
 return Object.freeze({
  async consumePermit(){return rpc("consume");},
  async assertFence(b){binding(b);return rpc("assert");},
  async inventory(b){binding(b);return rpc("inventory");},
  async readIdentity(b,bucket,path){
   binding(b);requireProof(buckets.has(bucket)&&typeof path==="string");
   const o=await rpc("read",{bucket,path});object(b,o);await providerIdentity(o);return o;
  },
  async removeExact(b,o){
   object(b,o);
   // Record intent durably before the provider call. The database trigger
   // permits only this exact version while the unexpired permit is active.
   await providerIdentity(o);
   const prepared=await rpc("prepare",o);requireProof(same(prepared,o));
   const fenceProof=await rpc("assert");
   requireProof(fenceProof.current&&fenceProof.frozen&&fenceProof.writersDrained&&fenceProof.exclusive);
   const r=await client.storage.from(o.bucket).remove([{path:o.path,versionId:o.version}]);
   requireProof(!r.error&&Array.isArray(r.data)&&r.data.length===1&&
    r.data[0].id===o.id&&r.data[0].version===o.version);
   return {removed:true,id:o.id,version:o.version};
  },
  async independentAbsence(b,o){
   object(b,o);
   // Storage listing and the independently maintained SQL catalog must agree.
   requireProof((await list(o)).length===0);
   return rpc("absence",o);
  },
  async verifyInventoryAbsent(b){binding(b);return rpc("verify");},
  async close(){return rpc("close");}
 });
}

// No automatic retry. Any uncertain result keeps the durable fence and
// journal for protected operator reconciliation. External grants and workflow
// permissions must be independently restored before releasing shared Test.
export async function runPrivateMediaQualification(options){
 const adapter=createPrivateMediaAdapter(options);
 let result;
 try { result=await qualify(adapter); }
 finally {
  // Failure closes the temporary RPC grant but retains the fence and journal.
  // An unreachable close requires independent operator recovery.
  const closure=await adapter.close();
  requireProof(closure.closed===true);
  if(result)requireProof(closure.retired===true);
 }
 return result;
}

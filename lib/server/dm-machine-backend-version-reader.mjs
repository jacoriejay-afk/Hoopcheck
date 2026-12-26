// Review-only tiny synthetic exact-version fallback for the trusted backend.
// No default network, Storage token, caller URL/path, provider key, auth hook,
// custom role, worker service-role key, DSN or activation. Trusted server
// fetchStorage closure binds the existing server-only credential and exact
// isolated origin. All bytes are bounded and buffered; no response to the
// approved private classifier worker until independent DB confirmation has
// atomically persisted the exact server-computed SHA-256 and unchanged epoch.
import {createHash} from "node:crypto";
const ORIGIN="https://oibsppyngtbfaitlxlvl.supabase.co";
const BUCKET="hoop-dm-media",MAX=4096;
const KNOWN_SYNTHETIC_SHA="2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20",KNOWN_SYNTHETIC_SIZE=69;
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const version=/^[A-Za-z0-9._:-]{1,256}$/;
const epoch=/^(0|[1-9][0-9]{0,18})$/;
const hex=/^[a-f0-9]{64}$/;
const fields=["bucket","attachment_id","scan_id","owner_id","peer_id","conversation_id","object_id","version","path","slot","kind","expectedSize","expected_sha256","maxBytes","expires","state","archived_at","is_delete_marker","is_versioned","public","size","mime","etag","permit_id","capability_id","fence","epoch","permit_expires_at"];
const inputFields=["capability_id","attachment_id","scan_id"];
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const same=(a,b,keys)=>object(a)&&object(b)&&keys.every(k=>a[k]===b[k]);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const validInput=x=>object(x)&&Object.keys(x).length===inputFields.length&&inputFields.every(k=>Object.hasOwn(x,k)&&uuid.test(x[k]??""));
function proofMatches(p,s,phase,t){
 return object(p)&&fields.every(k=>Object.hasOwn(p,k))&&Object.keys(p).length===fields.length+2&&same(p,s,inputFields)&&
 p.permit_state===phase&&(phase==="reserved"?p.sha256===null:hex.test(p.sha256??""))&&
 [p.owner_id,p.peer_id,p.conversation_id,p.object_id,p.permit_id,p.fence].every(x=>uuid.test(x??""))&&p.owner_id!==p.peer_id&&
 epoch.test(p.epoch??"")&&version.test(p.version??"")&&
 p.bucket===BUCKET&&p.slot==="source"&&p.kind==="photo"&&p.mime==="image/png"&&p.maxBytes===MAX&&
 p.path===p.conversation_id+"/"+p.owner_id+"/"+p.attachment_id+"/tiny.png"&&
 p.state==="claimed"&&p.archived_at===null&&p.is_delete_marker===false&&p.is_versioned===false&&p.public===false&&
 p.size===KNOWN_SYNTHETIC_SIZE&&p.expectedSize===p.size&&p.expected_sha256===KNOWN_SYNTHETIC_SHA&&typeof p.etag==="string"&&p.etag.length>0&&p.etag.length<=256&&
 integer(p.expires,t+1,t+300000)&&integer(p.permit_expires_at,t+1,Math.min(t+30000,p.expires));
}
function urlFor(p,info){
 const path=p.path.split("/").map(encodeURIComponent).join("/");
 const url=new URL("/storage/v1/object/"+(info?"info/":"")+"authenticated/"+BUCKET+"/"+path,ORIGIN);
 url.searchParams.set("versionId",p.version);
 return url.toString();
}
function infoMatches(i,p){
 return object(i)&&i.id===p.object_id&&i.name===p.path&&i.version===p.version&&i.bucket_id===BUCKET&&
 i.archived_at===null&&i.is_delete_marker===false&&i.is_versioned===false&&
 i.size===p.size&&i.content_type===p.mime&&i.etag===p.etag&&(i.content_encoding===null||i.content_encoding==="identity");
}
async function bounded(response,limit){
 if(!response.body||typeof response.body.getReader!=="function")return null;
 const reader=response.body.getReader(),chunks=[];let length=0,bytes=null;
 try{
  while(true){const r=await reader.read();if(r.done)break;
   if(!(r.value instanceof Uint8Array)||r.value.byteLength>limit-length)return null;
   chunks.push(Buffer.from(r.value));length+=r.value.byteLength;}
  bytes=Buffer.concat(chunks,length);return bytes;
 }finally{
  for(const chunk of chunks)chunk.fill(0);
  try{await reader.cancel()}catch{}
  reader.releaseLock();
 }
}
// Trusted injected closures: beginExact and completeExact are owner-private
// capability RPC wrappers with one-use/epoch/current-snapshot guards.
// retireExact burns matching failed/unknown scope. fetchStorage MUST use
// only the existing protected backend credential, verify exact origin, add
// auth internally and deny redirects. This function is never a worker-facing
// downloader or generic proxy; input is internal, already verified capability
// identity only; no caller path/version/url/media, even in trusted closures.
export function createDmMachineBackendVersionReader({enabled=false,projectOrigin,fetchStorage,beginExact,completeExact,retireExact,now=Date.now}={}){
 if(enabled!==true||projectOrigin!==ORIGIN||![fetchStorage,beginExact,completeExact,retireExact].every(f=>typeof f==="function"))return null;
 const attempted=new Set();let busy=false;
 return async function read(input){
  if(busy||!validInput(input)||attempted.has(input.capability_id))return null;
  const s=Object.freeze(Object.fromEntries(inputFields.map(k=>[k,input[k]])));
  attempted.add(s.capability_id);busy=true;
  let bytes=null,controller=null,timer=null,started=false,done=false;
  try{
   started=true;const reserved=await beginExact(s);
   if(!proofMatches(reserved,s,"reserved",now()))return null;
   const p=Object.freeze({...reserved});
   const deadline=Math.min(p.expires,p.permit_expires_at);
   const remaining=deadline-now();if(remaining<=0)return null;
   controller=new AbortController();timer=setTimeout(()=>controller.abort(),remaining);
   async function fetchExact(isInfo){
    if(now()>=deadline)throw Error("Held exact backend read");
    const u=urlFor(p,isInfo);
    const r=await fetchStorage(u,{method:"GET",headers:Object.freeze({"Accept-Encoding":"identity"}),redirect:"error",cache:"no-store",signal:controller.signal});
    if(!r||r.status!==200||r.redirected===true||r.url!==u)throw Error("Held exact backend read");
    const enc=r.headers.get("content-encoding");
    if(enc&&enc!=="identity")throw Error("Held exact backend read");
    return r;
   }
   const info=await fetchExact(true);
   if(info.headers.get("content-type")?.split(";")[0]!=="application/json")return null;
   const meta=await bounded(info,16384);if(!meta)return null;
   let parsed;try{parsed=JSON.parse(meta.toString("utf8"))}finally{meta.fill(0)}
   if(!infoMatches(parsed,p))return null;
   const body=await fetchExact(false);
   if(body.headers.get("content-type")?.split(";")[0]!==p.mime||body.headers.get("etag")!==p.etag||body.headers.get("content-length")!==String(p.size)){
    try{await body.body?.cancel()}catch{}return null;
   }
   bytes=await bounded(body,p.size);
   if(!bytes||bytes.length!==p.size||now()>=deadline)return null;
   const sha256=createHash("sha256").update(bytes).digest("hex");
   if(sha256!==p.expected_sha256)return null;
   const confirmed=await completeExact(Object.freeze({permit_id:p.permit_id,fence:p.fence,epoch:p.epoch,sha256,size:bytes.length}));
   if(!proofMatches(confirmed,s,"confirmed",now())||!same(confirmed,p,fields)||confirmed.sha256!==sha256||now()>=deadline)return null;
   // Return only after authoritative independent epoch/snapshot/digest
   // commit; the trusted HTTPS server owns and must clear this buffer when
   // its bounded binary response completes. No signed URL or token exists.
   const result={proof:Object.freeze({...confirmed}),bytes};bytes=null;done=true;return result;
  }catch{return null}
  finally{
   if(timer)clearTimeout(timer);controller?.abort();bytes?.fill(0);
   if(started&&!done){try{await retireExact(s)}catch{/* ambiguous outcome: never replay */}}
   busy=false;
  }
 };
}

// Inert binary transport primitive for a future immutable DM broker.
// No network, provider, classifier, credentials, route or runtime gate.
// Caller MUST authenticate, independently commit the exact read proof under
// reviewed writer/retention fences, and bind that proof and the deadline to
// the protected one-use request. This module is not an authorization layer.
import {createHash} from "node:crypto";
export const DM_CERTIFIED_BINARY_MAX=104857600;
const CHUNK=64*1024,WINDOW=300000;
const KEYS=["permit_id","attachment_id","scan_id","slot","id","version","mime","size","sha256","read_epoch","read_receipt_id"];
const IDS=["permit_id","attachment_id","scan_id","id","read_receipt_id"];
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX=/^[a-f0-9]{64}$/;
const VERSION=/^[A-Za-z0-9._:-]{1,256}$/;
const EPOCH=/^(0|[1-9][0-9]{0,18})$/;
const MIMES=new Set(["image/jpeg","image/png","image/webp","video/mp4","video/webm","video/quicktime","audio/mpeg","audio/mp4","audio/aac","audio/ogg","audio/webm"]);
function valid(p){
 return p!==null&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===KEYS.length&&KEYS.every(k=>Object.hasOwn(p,k))&&
  IDS.every(k=>typeof p[k]==="string"&&UUID.test(p[k]))&&["source","rendition"].includes(p.slot)&&
  typeof p.version==="string"&&VERSION.test(p.version)&&MIMES.has(p.mime)&&Number.isSafeInteger(p.size)&&p.size>0&&p.size<=DM_CERTIFIED_BINARY_MAX&&
  typeof p.sha256==="string"&&HEX.test(p.sha256)&&typeof p.read_epoch==="string"&&EPOCH.test(p.read_epoch);
}
const sha=b=>createHash("sha256").update(b).digest("hex");
function remaining(expires,now){
 try{const t=now();return Number.isSafeInteger(t)&&Number.isSafeInteger(expires)&&expires>t&&expires-t<=WINDOW?expires-t:0}catch{return 0}
}
function exactUrl(url){
 if(typeof url!=="string")return false;
 try{
  const u=new URL(url);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.href===url&&
   u.pathname==="/api/internal/dm-media-machine-backend"&&
   (u.hostname==="hoopcheck.online"||(/^[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/.test(u.hostname)&&u.hostname!=="hoopcheck.vercel.app"));
 }catch{return false}
}
// Response owns its own snapshot; never stream directly from an unverified
// provider body. The caller retains/wipes its input. Wipe owned memory on all
// terminal outcomes, including expired transfer and cancellation. HTTP
// buffering/duration/egress and actual provider proof still need hosted review.
export function createCertifiedDmBinaryResponse({readProof,committedProof,bytes,expires,now=Date.now}={}){
 if(!valid(readProof)||!valid(committedProof)||KEYS.some(k=>readProof[k]!==committedProof[k])||
  !Buffer.isBuffer(bytes)||bytes.length!==committedProof.size||!remaining(expires,now))return null;
 const p=Object.freeze({...committedProof}),owned=Buffer.from(bytes);
 if(sha(owned)!==p.sha256||!remaining(expires,now)){owned.fill(0);return null}
 let offset=0,terminal=false,timer;
 const wipe=()=>{if(!terminal){terminal=true;clearTimeout(timer);owned.fill(0)}};
 try{
  const body=new ReadableStream({
   start(c){timer=setTimeout(()=>{if(!terminal){wipe();try{c.error(Error("held"))}catch{}}},remaining(expires,now));timer.unref?.()},
   pull(c){
    if(terminal)return;
    if(!remaining(expires,now)){wipe();c.error(Error("held"));return}
    if(offset===owned.length){wipe();c.close();return}
    const end=Math.min(offset+CHUNK,owned.length);
    // Copy each chunk rather than expose a view of the soon-zeroed buffer.
    const chunk=new Uint8Array(owned.subarray(offset,end));offset=end;c.enqueue(chunk);
   },cancel(){wipe()}
  });
  return new Response(body,{status:200,headers:{"Content-Type":"application/octet-stream","Content-Length":String(p.size),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{wipe();return null}
}
// Worker returns nothing to the classifier until the entire bounded response
// has been independently hashed. Expected proof MUST come from authenticated
// one-use broker context, not arbitrary response metadata. No network call here.
export async function receiveCertifiedDmBinary(response,proof,{url,expires,now=Date.now}={}){
 if(!valid(proof)||!exactUrl(url)||!remaining(expires,now)||response?.status!==200||response.redirected||response.url!==url||
  response.headers?.get("content-type")!=="application/octet-stream"||response.headers?.get("content-length")!==String(proof.size)||
  response.headers?.get("cache-control")!=="no-store"||response.headers?.get("content-encoding")!==null||!response.body?.getReader){
  try{if(response?.body&&!response.body.locked)void response.body.cancel().catch(()=>{})}catch{}return null;
 }
 const p=Object.freeze({...proof}),output=Buffer.alloc(p.size),hash=createHash("sha256");let reader,timer,offset=0,complete=false;
 try{
  reader=response.body.getReader();
  const stopped=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),remaining(expires,now))});
  for(;;){
   if(!remaining(expires,now))return null;
   const r=await Promise.race([reader.read(),stopped]);if(!r||!remaining(expires,now))return null;
   if(r.done)break;
   if(!(r.value instanceof Uint8Array)||!r.value.byteLength||r.value.byteLength>p.size-offset)return null;
   output.set(r.value,offset);hash.update(output.subarray(offset,offset+r.value.byteLength));offset+=r.value.byteLength;
  }
  if(offset!==p.size||hash.digest("hex")!==p.sha256||!remaining(expires,now))return null;
  complete=true;return output;
 }catch{return null}
 finally{clearTimeout(timer);if(!complete)output.fill(0);if(reader){try{void reader.cancel().catch(()=>{})}catch{}try{reader.releaseLock()}catch{}}}
}


// Review-only sibling transport. No route imports this path. The supplied
// callbacks must obtain independently committed, exact stream authorization
// from a trusted host; matching fields alone are NOT authorization evidence.
const STREAM_KEYS=["stream_id","stream_epoch","read_receipt_id","expires"];
function checkedStream(proof,scope,expires,now){
 if(!valid(proof)||!scope||typeof scope!=="object"||Array.isArray(scope)||
  Object.keys(scope).length!==STREAM_KEYS.length||!STREAM_KEYS.every(k=>Object.hasOwn(scope,k))||
  typeof scope.stream_id!=="string"||!UUID.test(scope.stream_id)||
  typeof scope.stream_epoch!=="string"||!EPOCH.test(scope.stream_epoch)||
  scope.read_receipt_id!==proof.read_receipt_id||scope.expires!==expires||!remaining(expires,now))return null;
 return Object.freeze({...scope});
}
function requestFor(proof,scope,phase,offset,end){
 return Object.freeze({proof,scope,phase,offset,end});
}
function sameDecision(d,r,receipts){
 return d!==null&&typeof d==="object"&&!Array.isArray(d)&&Object.keys(d).length===7&&
  ["allowed","proof","scope","phase","offset","end","receipt_id"].every(k=>Object.hasOwn(d,k))&&d.allowed===true&&
  valid(d.proof)&&KEYS.every(k=>d.proof[k]===r.proof[k])&&d.scope!==null&&typeof d.scope==="object"&&
  Object.keys(d.scope).length===STREAM_KEYS.length&&STREAM_KEYS.every(k=>Object.hasOwn(d.scope,k)&&d.scope[k]===r.scope[k])&&
  d.phase===r.phase&&d.offset===r.offset&&d.end===r.end&&typeof d.receipt_id==="string"&&UUID.test(d.receipt_id)&&!receipts.has(d.receipt_id);
}
// Race an authorization read against the absolute stream deadline and abort.
// The callback receives a signal and must itself be cancellation-aware; late
// completion is ignored and cannot release bytes. No automatic retry.
async function boundedDecision(authorize,request,expires,now,signal,receipts){
 const delay=remaining(expires,now);if(!delay||signal.aborted)return false;
 let timer,onAbort;
 try{
  const stopped=new Promise(resolve=>{
   onAbort=()=>resolve(null);signal.addEventListener("abort",onAbort,{once:true});
   timer=setTimeout(()=>resolve(null),delay);
  });
  const result=await Promise.race([Promise.resolve().then(()=>signal.aborted?null:authorize(request,{signal})),stopped]);
  if(signal.aborted||!remaining(expires,now)||!sameDecision(result,request,receipts))return false;
  receipts.add(result.receipt_id);return true;
 }catch{return false}
 finally{clearTimeout(timer);if(onAbort)signal.removeEventListener("abort",onAbort)}
}
// Each demanded chunk requires a fresh exact read authorization. No prefetch.
// A successful final-byte authorization is not a drain fence: the trusted
// host must serialize revocation against any already-admitted chunk and prove
// terminal drain. This process never authorizes a chunk after a refusal.
export function createRevocableCertifiedDmBinaryResponse({readProof,committedProof,streamScope,bytes,authorize,expires,now=Date.now}={}){
 if(typeof authorize!=="function"||!valid(readProof)||!valid(committedProof)||KEYS.some(k=>readProof[k]!==committedProof[k])||
  !Buffer.isBuffer(bytes)||bytes.length!==committedProof.size)return null;
 const p=Object.freeze({...committedProof}),scope=checkedStream(p,streamScope,expires,now);if(!scope)return null;
 const owned=Buffer.from(bytes);if(sha(owned)!==p.sha256||!remaining(expires,now)){owned.fill(0);return null}
 const controller=new AbortController(),receipts=new Set();let offset=0,terminal=false,timer;
 const wipe=()=>{if(!terminal){terminal=true;clearTimeout(timer);controller.abort();owned.fill(0);receipts.clear()}};
 try{
  const body=new ReadableStream({
   start(c){timer=setTimeout(()=>{if(!terminal){wipe();try{c.error(Error("held"))}catch{}}},remaining(expires,now));timer.unref?.()},
   async pull(c){
    if(terminal)return;
    try{
     const phase=offset===p.size?"complete":"chunk",end=phase==="complete"?offset:Math.min(offset+CHUNK,p.size);
     const accepted=await boundedDecision(authorize,requestFor(p,scope,phase,offset,end),expires,now,controller.signal,receipts);
     if(terminal)return;
     if(!accepted||!remaining(expires,now)){wipe();c.error(Error("held"));return}
     if(phase==="complete"){wipe();c.close();return}
     const chunk=new Uint8Array(owned.subarray(offset,end));offset=end;c.enqueue(chunk);
    }catch{if(!terminal){wipe();try{c.error(Error("held"))}catch{}}}
   },cancel(){wipe()}
  },{highWaterMark:0});
  return new Response(body,{status:200,headers:{"Content-Type":"application/octet-stream","Content-Length":String(p.size),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{wipe();return null}
}
// Never hand received bytes to a classifier before its independent exact
// terminal authorization. Refusal, stale epoch, timeout or malformed receipt
// wipes the verified local buffer; no fallback to the unguarded transport.
export async function receiveRevocableCertifiedDmBinary(response,proof,{streamScope,confirm,url,expires,now=Date.now}={}){
 if(typeof confirm!=="function"||!valid(proof)){
  try{if(response?.body&&!response.body.locked)void response.body.cancel().catch(()=>{})}catch{}return null;
 }
 const p=Object.freeze({...proof}),scope=checkedStream(p,streamScope,expires,now);
 if(!scope){try{if(response?.body&&!response.body.locked)void response.body.cancel().catch(()=>{})}catch{}return null}
 const bytes=await receiveCertifiedDmBinary(response,p,{url,expires,now});if(!bytes)return null;
 const controller=new AbortController();let complete=false;
 try{
  const accepted=await boundedDecision(confirm,requestFor(p,scope,"receive",0,p.size),expires,now,controller.signal,new Set());
  if(!accepted||!remaining(expires,now))return null;
  complete=true;return bytes;
 }finally{controller.abort();if(!complete)bytes.fill(0)}
}

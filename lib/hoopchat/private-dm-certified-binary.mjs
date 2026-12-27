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

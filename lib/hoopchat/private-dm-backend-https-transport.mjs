import {createHash} from "node:crypto";
import {prepareDmOidcWorkerBinding} from "./dm-machine-oidc-contract.mjs";
import {runPrivateDmMediaScan} from "./private-dm-machine-worker.mjs";
// Isolated worker transport only. No DB_URL, service_role, API key, or signer
// is accepted. A trusted operator supplies three short-lived opaque signed
// capabilities; the trusted server and its atomic DB register authenticate them.
const HOST=/^[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX=/^[a-f0-9]{64}$/;
const UUID_RE=x=>typeof x==="string"&&UUID.test(x);
const MAX=16384;
function claims(token,phase,now){
 if(typeof token!=="string"||token.length>1017||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token))return null;
 try{
  const encoded=token.split(".")[0],bytes=Buffer.from(encoded,"base64url"),d=JSON.parse(bytes.toString("utf8"));
  if(bytes.toString("base64url")!==encoded||JSON.stringify(d)!==bytes.toString("utf8")||!Array.isArray(d)||d.length!==10||
     d[0]!==2||d[1]!=="hoopcheck/isolated-private-dm-machine/v1"||d[2]!=="oibsppyngtbfaitlxlvl"||
     !UUID_RE(d[3])||!UUID_RE(d[4])||d[5]!==phase||typeof d[6]!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(d[6])||
     !Number.isSafeInteger(d[7])||!Number.isSafeInteger(d[8])||d[7]>now||d[8]<=now||d[8]-d[7]>300000)return null;
  return {permit:d[3],attachment:d[4],expires:d[8],origin:d[9]};
 }catch{return null;}
}
async function bounded(response,url){
 if(!response||!response.ok||response.redirected||response.url!==url||
   response.headers?.get("content-type")?.split(";")[0]!=="application/json"||!response.body)return null;
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{
  while(true){const r=await reader.read();if(r.done)break;
   if(!(r.value instanceof Uint8Array)||r.value.length>MAX-size){await reader.cancel();return null;}
   chunks.push(Buffer.from(r.value));size+=r.value.length;}
  const b=Buffer.concat(chunks);try{return JSON.parse(b.toString("utf8"));}finally{b.fill(0);}
 }catch{return null;}finally{for(const c of chunks)c.fill(0);reader.releaseLock();}
}
export function createIsolatedDmBackendHttpsMachineTransport({enabled=false,origin,capabilities,fetchImpl,now=Date.now}={}){
 if(enabled!==true||typeof fetchImpl!=="function"||typeof origin!=="string"||origin!==process.env.HOOPCHECK_DM_MACHINE_PREVIEW_ORIGIN)return null;
 let parsed;try{parsed=new URL(origin);}catch{return null;}
 if(parsed.protocol!=="https:"||!HOST.test(parsed.hostname)||parsed.origin!==origin||parsed.username||parsed.password||parsed.port||
    parsed.pathname!=="/"||parsed.search||parsed.hash||parsed.hostname==="hoopcheck.vercel.app")return null;
 if(!capabilities||typeof capabilities!=="object"||Object.keys(capabilities).length!==3)return null;
 const phases=["claim","confirm","finish"],t=now();
 const tokens=Object.fromEntries(phases.map(p=>[p,capabilities[p]]));
 const rows=phases.map(p=>claims(tokens[p],p,t));
 if(rows.some(x=>!x)||rows.some(x=>x.permit!==rows[0].permit||x.attachment!==rows[0].attachment||x.expires!==rows[0].expires||x.origin!==origin))return null;
 const scope=rows[0];return createBoundBackendTransport(scope,phase=>{const token=tokens[phase];tokens[phase]=null;return token?{Authorization:"Bearer "+token}:null;},fetchImpl,now);
}
// OIDC does not grant media access itself. Operator receives only exact phase
// hashes and pins the existing atomic permit before invoking run(). A missing
// classifier stops in runPrivateDmMediaScan before claim. Production target
// admission is intended, but the current backend data route remains isolated.
export function createDmBackendOidcMachineWorker({enabled=false,target,origin,permit,attachment,revision,token,approval,classifyLocal,fetchImpl,now=Date.now}={}){
 if(enabled!==true||typeof fetchImpl!=="function"||typeof classifyLocal!=="function"||!approval||origin!==process.env.HOOPCHECK_DM_MACHINE_WORKER_ORIGIN)return null;
 const binding=prepareDmOidcWorkerBinding({enabled,target,origin,permit,attachment,revision,token,now});
 if(!binding)return null;
 const transport=createBoundBackendTransport(binding.proof,phase=>binding.headers(phase),fetchImpl,now);
 let ran=false;
 return Object.freeze({proof:binding.proof,async run(){if(ran)return "held";ran=true;
  return scanOverIsolatedDmBackendHttps(attachment,{runScan:runPrivateDmMediaScan,transport,approval,classifyLocal,now});}});
}
function createBoundBackendTransport(scope,authForPhase,fetchImpl,now){
 const used=new Set(),url=scope.origin+"/api/internal/dm-media-machine-backend";
 let scanId,confirmSucceeded=false,readProof=null,ownedBytes=null;
 async function send(phase,body){
  if(used.has(phase)||now()>=scope.expires)return null;
  // Never repeat a request after an unknown or failed outcome.
  used.add(phase);const headers=authForPhase(phase);if(!headers)return null;
  try{
   const response=await fetchImpl(url,{method:"POST",redirect:"error",cache:"no-store",credentials:"omit",
    signal:AbortSignal.timeout(Math.min(20000,scope.expires-now())),headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
   return await bounded(response,url);
  }catch{return null;}
 }
 return Object.freeze({
  async claim(attachment){
   if(attachment!==scope.attachment)return null;
   const c=await send("claim",{});
   if(!c||c.state!=="claimed"||c.attachment_id!==attachment||!UUID_RE(c.scan_id)||!HEX.test(c.challenge??""))return null;
   const p=c.backend_read;
   if(p?.permit_id!==scope.permit||p.attachment_id!==attachment||p.scan_id!==c.scan_id||p.slot!=="source"||
      p.id!==c.source_id||p.version!==c.source_version||p.size!==c.size_bytes||!Number.isSafeInteger(p.size)||p.size<=0||p.size>4096||
      !HEX.test(p.sha256??"")||typeof p.bytes_b64!=="string"||p.bytes_b64.length>5500)return null;
   const bytes=Buffer.from(p.bytes_b64,"base64");
   if(bytes.toString("base64")!==p.bytes_b64||bytes.length!==p.size||createHash("sha256").update(bytes).digest("hex")!==p.sha256){bytes.fill(0);return null;}
   const {backend_read:_,...safe}=c;
   readProof={...p,owner_id:c.owner_id,path:c.storage_path};delete readProof.bytes_b64;ownedBytes=bytes;
   scanId=c.scan_id;return safe;
  },
  async readExact(request){
   const p=readProof,bytes=ownedBytes;readProof=null;ownedBytes=null;
   if(!bytes)return null;
   if(!p||request.attachment_id!==p.attachment_id||request.scan_id!==p.scan_id||request.owner_id!==p.owner_id||
      request.object_id!==p.id||request.version!==p.version||request.path!==p.path||request.slot!=="source"||
      request.kind!=="photo"||request.expectedSize!==p.size||now()>=scope.expires){bytes.fill(0);return null;}
   return {bucket:"hoop-dm-media",owner_id:p.owner_id,object_id:p.id,version:p.version,path:p.path,mime:p.mime,size:p.size,bytes};
  },
  close(){if(ownedBytes)ownedBytes.fill(0);ownedBytes=null;readProof=null;},
  async confirm(scan){
   if(!scanId||scan!==scanId)return false;
   confirmSucceeded=(await send("confirm",{scan_id:scan}))?.state==="confirmed";
   return confirmSucceeded;
  },
  async finish(scan,signed){
   if(!scanId||scan!==scanId||!confirmSucceeded||!signed||typeof signed!=="object")return null;
   const r=await send("finish",{scan_id:scan,receipt:signed.receipt,signature:signed.signature});
   return ["clean","held","rejected"].includes(r?.state)?r.state:null;
  }
 });
}

// Compose with #1799's existing real local scanner without loading any legacy
// DB transport. runScan must be the reviewed runPrivateDmMediaScan entrypoint.
// readExact is Orion's separately reviewed true version-bound signed Storage
// reader; no fallback and no provider token issuer are supplied here.
export async function scanOverIsolatedDmBackendHttps(attachmentId,{runScan,transport,approval,classifyLocal,now=Date.now}={}){
 if(typeof runScan!=="function"||typeof classifyLocal!=="function"||!transport||
    typeof transport.readExact!=="function"||typeof transport.claim!=="function"||typeof transport.confirm!=="function"||typeof transport.finish!=="function")return "held";
 let claimed=null,signed=null,confirmed=false;
 const bridge={
  async claim(id){claimed=await transport.claim(id);return claimed;},
  async finish(evidence){
   if(!claimed||!confirmed||!signed||evidence.scan_id!==claimed.scan_id)return false;
   return await transport.finish(claimed.scan_id,signed)===evidence.decision;
  }
 };
 try{
  return await runScan(attachmentId,{approval,transport:bridge,readExact:scope=>{
   if(!claimed||claimed.scan_id!==scope.scan_id)throw Error("held");
   return transport.readExact(scope);
  },now,nonce:()=>claimed?.challenge,
   classifyLocal:async request=>{
    if(!claimed||claimed.scan_id!==request.scan_id||!await transport.confirm(request.scan_id))throw Error("held");
    confirmed=true;signed=await classifyLocal(request);return signed;
   }});
 }catch{return "held";}finally{signed=null;claimed=null;transport.close?.();}
}

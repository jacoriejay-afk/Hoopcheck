// Separate default-dark synthetic backend-only path. No fallback into the
// signed-reader path and no worker-facing master key, JWT or raw DB URL.
import {createHash} from "node:crypto";
import {dmMachineBrokerConfiguration,verifyDmMachineCapability,boundedDmMachineJson} from "./dm-machine-capability.mjs";
import {DM_MACHINE_OIDC_HEADER} from "./dm-machine-oidc-header.mjs";
import {verifyDmMachineOidcAdmission} from "./dm-machine-oidc-admission.mjs";
import {verifyBackendCertifiedDmReceipt} from "./dm-machine-backend-certified-receipt.mjs";
const EXACT="/api/internal/dm-media-machine-backend";
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX=/^[a-f0-9]{64}$/;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const sha=x=>createHash("sha256").update(x).digest("hex");
const hold=(status=409)=>({status,state:{state:"held"}});
export function backendCertifiedDmConfiguration(env){
 const oidc=env.HOOPCHECK_DM_MACHINE_BACKEND_OIDC_ENABLED==="true";
 if(env.HOOPCHECK_DM_MACHINE_BACKEND_ENABLED!=="true"||env.HOOPCHECK_DM_MACHINE_BROKER_ENABLED==="true"||
    (!oidc&&env.HOOPCHECK_DM_MACHINE_BACKEND_CAPABILITY_KEY===env.HOOPCHECK_DM_MACHINE_CAPABILITY_KEY)||
    (oidc&&(!!env.HOOPCHECK_DM_MACHINE_BACKEND_CAPABILITY_KEY||!/^[a-f0-9]{40}$/.test(env.HOOPCHECK_DM_MACHINE_OIDC_REVISION??"")||env.HOOPCHECK_DM_MACHINE_OIDC_REVISION!==env.VERCEL_GIT_COMMIT_SHA))||
    !UUID.test(env.HOOPCHECK_DM_MACHINE_BACKEND_ATTACHMENT_ID??"")||
    !HEX.test(env.HOOPCHECK_DM_MACHINE_BACKEND_PROVIDER_PROOF_SHA256??"")||env.HOOPCHECK_DM_MACHINE_BACKEND_FIXTURE_SHA256!=="2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20")return null;
 const c=dmMachineBrokerConfiguration({...env,HOOPCHECK_DM_MACHINE_BROKER_ENABLED:"true",
  HOOPCHECK_DM_MACHINE_CAPABILITY_KEY:env.HOOPCHECK_DM_MACHINE_BACKEND_CAPABILITY_KEY,
  HOOPCHECK_DM_MACHINE_STORAGE_ONLY_PROOF_SHA256:env.HOOPCHECK_DM_MACHINE_BACKEND_PROVIDER_PROOF_SHA256},{oidc});
 return c&&Object.freeze({...c,backendCertified:true,oidc,oidcRevision:oidc?env.HOOPCHECK_DM_MACHINE_OIDC_REVISION:null,attachment:env.HOOPCHECK_DM_MACHINE_BACKEND_ATTACHMENT_ID,fixtureSha:env.HOOPCHECK_DM_MACHINE_BACKEND_FIXTURE_SHA256});
}
// readExactCertified is a separately trusted implementation and must return
// only the independently atomic-consumed exact-version bytes/proof. No worker
// input supplies path, owner, digest, version, provider identity or epoch.
export async function handleBackendCertifiedDmBroker(request,env,dbFactory,readExactCertified,now=Date.now,oidcFetch=fetch){
 const config=backendCertifiedDmConfiguration(env);
 if(!config||typeof readExactCertified!=="function")return {status:404,state:{state:"disabled"}};
 if(!config.oidc&&request.headers.has(DM_MACHINE_OIDC_HEADER))return {status:401,state:{state:"unauthorized"}};
 // OIDC mode replaces the worker capability secret, not the exact private
 // media scope. This backend remains isolated-only until the real production
 // per-attachment writer/retention/classifier contract is separately complete.
 const cap=config.oidc?await verifyDmMachineOidcAdmission(request,{target:"isolated",origin:config.previewOrigin,revision:config.oidcRevision,fetchImpl:oidcFetch,now}):
   verifyDmMachineCapability(config.capabilityKey,request.headers.get("authorization"),now());
 if(!cap||cap.attachment!==config.attachment||cap.origin!==config.previewOrigin||request.url!==config.previewOrigin+EXACT)return {status:401,state:{state:"unauthorized"}};
 const body=await boundedDmMachineJson(request);
 if(!body||!exact(body,cap.phase==="claim"?[]:cap.phase==="confirm"?["scan_id"]:["scan_id","receipt","signature"])||
    (cap.phase!=="claim"&&!UUID.test(body.scan_id??"")))return {status:400,state:{state:"invalid"}};
 if(now()>=cap.expires)return {status:401,state:{state:"unauthorized"}};
 let bytes=null;
 try{
  const db=dbFactory(config.origin,config.serviceKey);
  const rpc=async(name,args)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error("held");return data;};
  const base={p_permit_id:cap.permit,p_attachment_id:cap.attachment,p_token_sha256:cap.hash,
    p_provider_proof_sha256:config.storageProof,p_issued_ms:cap.issued,p_expires_ms:cap.expires};
  if(cap.phase==="claim"){
   const c=await rpc("hoop_dm_backend_machine_claim",base);
   if(c?.state!=="claimed"||c.attachment_id!==cap.attachment||c.kind!=="photo"||!UUID.test(c.scan_id??"")||!UUID.test(c.owner_id??"")||
      !HEX.test(c.challenge??"")||!UUID.test(c.source_id??"")||typeof c.source_version!=="string"||c.source_version.length>256||
      c.rendition_id!==null||c.rendition_version!==null||c.rendition_path!==null||
      !Number.isSafeInteger(c.size_bytes)||c.size_bytes!==69||!Number.isFinite(Date.parse(c.expires_at))||Date.parse(c.expires_at)<=now())return hold();
   const result=await readExactCertified(Object.freeze({permit_id:cap.permit,attachment_id:cap.attachment,scan_id:c.scan_id,
     owner_id:c.owner_id,object_id:c.source_id,version:c.source_version,path:c.storage_path,kind:"photo",slot:"source",
     expectedSize:c.size_bytes,maxBytes:4096,expires:Math.min(cap.expires,Date.parse(c.expires_at))}),rpc);
   if(!exact(result,["proof","bytes"])||!Buffer.isBuffer(result.bytes))return hold();
   bytes=result.bytes;
   const raw=result.proof;
   if(raw?.permit_state!=="confirmed"||raw.bucket!=="hoop-dm-media"||raw.owner_id!==c.owner_id||raw.path!==c.storage_path)return hold();
   const p={permit_id:raw.capability_id,attachment_id:raw.attachment_id,scan_id:raw.scan_id,slot:raw.slot,id:raw.object_id,version:raw.version,mime:raw.mime,size:raw.size,sha256:raw.sha256,read_epoch:raw.epoch,read_receipt_id:raw.permit_id};
   if(!exact(p,["permit_id","attachment_id","scan_id","slot","id","version","mime","size","sha256","read_epoch","read_receipt_id"])||
     p.permit_id!==cap.permit||p.attachment_id!==cap.attachment||p.scan_id!==c.scan_id||p.slot!=="source"||
     p.id!==c.source_id||p.version!==c.source_version||p.mime!=="image/png"||
     p.size!==c.size_bytes||bytes.length!==p.size||p.sha256!==config.fixtureSha||p.sha256!==sha(bytes)||!(/^(0|[1-9][0-9]{0,18})$/).test(p.read_epoch??"")||!UUID.test(p.read_receipt_id??"")||
     now()>=cap.expires)return hold();
   // Independently rederive the committed proof before releasing the bytes.
   const committed=await rpc("hoop_dm_backend_machine_read_proof",{p_permit_id:cap.permit,p_attachment_id:cap.attachment,p_scan_id:c.scan_id,
    p_provider_proof_sha256:config.storageProof,p_issued_ms:cap.issued,p_expires_ms:cap.expires});
   if(!exact(committed,Object.keys(p))||Object.keys(p).some(k=>p[k]!==committed[k])||now()>=cap.expires)return hold();
   const keys=["state","evidence_contract","attachment_id","scan_id","kind","owner_id","storage_path","source_id","source_version","rendition_path","rendition_id","rendition_version","size_bytes","duration_seconds","expires_at","challenge"];
   return {status:200,state:{...Object.fromEntries(keys.map(k=>[k,c[k]])),backend_read:{...p,bytes_b64:bytes.toString("base64")}}};
  }
  const args={...base,p_scan_id:body.scan_id};
  if(cap.phase==="confirm"){
   return await rpc("hoop_dm_backend_machine_confirm",args)===true?{status:200,state:{state:"confirmed"}}:hold();
  }
  const ctx=await rpc("hoop_dm_backend_machine_begin_finish",args);
  if(ctx?.permit_id!==cap.permit||ctx?.attachment_id!==cap.attachment||ctx?.scan_id!==body.scan_id||!UUID.test(ctx.fence??""))return hold();
  const result=ctx.objects?.[0]?.sha256===config.fixtureSha?verifyBackendCertifiedDmReceipt(config,ctx,cap,body.scan_id,{receipt:body.receipt,signature:body.signature},now()):null;
  const completed=await rpc("hoop_dm_backend_machine_complete_finish",{p_permit_id:cap.permit,p_attachment_id:cap.attachment,p_scan_id:body.scan_id,
   p_fence:ctx.fence,p_provider_proof_sha256:config.storageProof,p_issued_ms:cap.issued,p_expires_ms:cap.expires,p_decision:result?.decision??null,p_evidence_sha256:result?.evidence_sha256??null});
  return result&&completed===result.decision?{status:200,state:{state:result.decision}}:hold();
 }catch{return hold(503);}finally{if(Buffer.isBuffer(bytes))bytes.fill(0);}
}

// Source-only secure internal worker boundary. No token issuance HTTP route.
import {createHash,createHmac,createPublicKey,randomBytes,timingSafeEqual,verify} from "node:crypto";
import {isolatedProjectOrigin,isolatedProjectRef,isolatedWorkerBindingMatches} from "./isolated-worker-project.mjs";
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX=/^[a-f0-9]{64}$/;
const VERSION=/^[A-Za-z0-9._:-]{1,256}$/;
const PHASES=["claim","confirm","finish"];
const MAX_TTL=300000, MAX_BYTES=104857600;
const audience="hoopcheck/isolated-private-dm-machine/v1";
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const uuid=x=>typeof x==="string"&&UUID.test(x);
const hex=x=>typeof x==="string"&&HEX.test(x);
const version=x=>typeof x==="string"&&VERSION.test(x);
const sha=x=>createHash("sha256").update(x).digest("hex");
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const b64=(x,len)=>typeof x==="string"&&/^[A-Za-z0-9_-]+$/.test(x)&&Buffer.from(x,"base64url").length===len&&Buffer.from(x,"base64url").toString("base64url")===x;
const mac=(key,encoded)=>createHmac("sha256",key).update(audience+"\0").update(encoded).digest();
const approvedOrigin=x=>typeof x==="string"&&/^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/.test(x)&&x!=="https://hoopcheck.vercel.app";
const payload=(permit,attachment,phase,nonce,iat,exp,origin)=>[2,audience,isolatedProjectRef,permit,attachment,phase,nonce,iat,exp,origin];
const tokenHash=token=>sha(audience+"\0token\0"+token);
const deny=()=>null;

// For a separately authorized trusted operator only. No database mutation or
// HTTP issuing route supplied here. Store hashes, never raw tokens, in one
// independently reviewed exact capability row; pass the three tokens to one worker.
export function issueDmMachineCapabilityBundle({key,permit,attachment,origin,now=Date.now(),expires,random=randomBytes}){
 if(!Buffer.isBuffer(key)||key.length!==32||!uuid(permit??"")||!uuid(attachment??"")||!approvedOrigin(origin)||
    !integer(now,0,Number.MAX_SAFE_INTEGER)||!integer(expires,now+1,now+MAX_TTL))return deny();
 const answer={};const hashes={};const used=new Set();
 for(const phase of PHASES){
  const nonce=random(32);
  if(!Buffer.isBuffer(nonce)||nonce.length!==32)return deny();
  const encodedNonce=nonce.toString("base64url");
  if(used.has(encodedNonce))return deny();used.add(encodedNonce);
  const encoded=Buffer.from(JSON.stringify(payload(permit,attachment,phase,encodedNonce,now,expires,origin))).toString("base64url");
  const token=encoded+"."+mac(key,encoded).toString("base64url");
  answer[phase]=token;hashes[phase]=tokenHash(token);
 }
 return Object.freeze({permit,attachment,expires,origin,tokens:Object.freeze(answer),hashes:Object.freeze(hashes)});
}

export function verifyDmMachineCapability(key,authorization,now=Date.now()){
 if(!Buffer.isBuffer(key)||key.length!==32||typeof authorization!=="string"||authorization.length>1024||
    !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(authorization)||!Number.isSafeInteger(now))return deny();
 const token=authorization.slice(7),[encoded,sig]=token.split(".");
 if(!b64(sig,32)||!timingSafeEqual(Buffer.from(sig,"base64url"),mac(key,encoded)))return deny();
 const bytes=Buffer.from(encoded,"base64url");if(bytes.toString("base64url")!==encoded)return deny();
 try{
  const d=JSON.parse(bytes.toString("utf8"));
  if(!Array.isArray(d)||d.length!==10||d[0]!==2||d[1]!==audience||d[2]!==isolatedProjectRef||
     !uuid(d[3]??"")||!uuid(d[4]??"")||!PHASES.includes(d[5])||!b64(d[6],32)||
     !integer(d[7],0,now)||!integer(d[8],now+1,d[7]+MAX_TTL)||
     !approvedOrigin(d[9])||JSON.stringify(payload(d[3],d[4],d[5],d[6],d[7],d[8],d[9]))!==bytes.toString("utf8"))return deny();
  return Object.freeze({permit:d[3],attachment:d[4],phase:d[5],issued:d[7],expires:d[8],origin:d[9],hash:tokenHash(token)});
 }catch{return deny();}
}

export function dmMachineBrokerConfiguration(env,{oidc=false}={}){
 // Exact Test preview only; no prod, custom hosts, service-key fallback or
 // configuration derived from HTTP. Supabase independently verifies JWT.
 if(env.HOOPCHECK_DM_MACHINE_BROKER_ENABLED!=="true"||env.VERCEL_ENV!=="preview"||env.VERCEL_TARGET_ENV!=="preview"||
    !approvedOrigin(env.HOOPCHECK_DM_MACHINE_PREVIEW_ORIGIN)||env.HOOPCHECK_DM_MACHINE_PREVIEW_ORIGIN!=="https://"+env.VERCEL_URL||
    !hex(env.HOOPCHECK_DM_MACHINE_STORAGE_ONLY_PROOF_SHA256??"")||
    !isolatedWorkerBindingMatches(env.NEXT_PUBLIC_SUPABASE_URL,env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF,env.SUPABASE_SERVICE_ROLE_KEY)||
    (!oidc&&!b64(env.HOOPCHECK_DM_MACHINE_CAPABILITY_KEY,32))||
    (oidc&&!!env.HOOPCHECK_DM_MACHINE_CAPABILITY_KEY)||
    !hex(env.HOOPCHECK_DM_MACHINE_POLICY_SHA256??"")||!hex(env.HOOPCHECK_DM_MACHINE_MODEL_SHA256??"")||
    !hex(env.HOOPCHECK_DM_MACHINE_CLASSIFIER_KEY_SHA256??"")||
    typeof env.HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY!=="string"||env.HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY.length>2048||
    !/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\r?\n?$/.test(env.HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY))return deny();
 try{
  const key=createPublicKey(env.HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY);
  if(key.asymmetricKeyType!=="ed25519"||sha(key.export({type:"spki",format:"der"}))!==env.HOOPCHECK_DM_MACHINE_CLASSIFIER_KEY_SHA256)return deny();
  return Object.freeze({origin:isolatedProjectOrigin,previewOrigin:env.HOOPCHECK_DM_MACHINE_PREVIEW_ORIGIN,storageProof:env.HOOPCHECK_DM_MACHINE_STORAGE_ONLY_PROOF_SHA256,serviceKey:env.SUPABASE_SERVICE_ROLE_KEY,capabilityKey:oidc?null:Buffer.from(env.HOOPCHECK_DM_MACHINE_CAPABILITY_KEY,"base64url"),
    policy:env.HOOPCHECK_DM_MACHINE_POLICY_SHA256,model:env.HOOPCHECK_DM_MACHINE_MODEL_SHA256,keyDigest:env.HOOPCHECK_DM_MACHINE_CLASSIFIER_KEY_SHA256,key});
 }catch{return deny();}
}

export async function boundedDmMachineJson(request){
 if(request.headers.get("content-type")?.split(";")[0]!=="application/json"||!request.body)return deny();
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^[0-9]{1,5}$/.test(length)||Number(length)>16384))return deny();
 const reader=request.body.getReader();const chunks=[];let size=0;
 try{
  while(true){const part=await reader.read();if(part.done)break;
   if(!(part.value instanceof Uint8Array)||part.value.length>16384-size){await reader.cancel();return deny();}
   chunks.push(Buffer.from(part.value));size+=part.value.length;}
  if(length!==null&&Number(length)!==size)return deny();
  const raw=Buffer.concat(chunks,size);try{return JSON.parse(raw.toString("utf8"));}finally{raw.fill(0);}
 }catch{return deny();}finally{for(const chunk of chunks)chunk.fill(0);reader.releaseLock();}
}

// The SQL begin phase returns only server-readable current, consumed Storage
// proof identities and a one-use fence. The worker cannot choose any of them.
export function verifyDmMachineReceipt(config,ctx,cap,scan,result,now=Date.now()){
 if(!exact(ctx,["permit_id","attachment_id","scan_id","fence","kind","policy_sha256","model_sha256","key_sha256","challenge","expires","objects"])||
    ctx.permit_id!==cap.permit||ctx.attachment_id!==cap.attachment||ctx.scan_id!==scan||!uuid(ctx.fence??"")||
    !hex(ctx.challenge??"")||ctx.policy_sha256!==config.policy||ctx.model_sha256!==config.model||ctx.key_sha256!==config.keyDigest||
    !integer(ctx.expires,now+1,cap.expires)||!["photo","video","voice"].includes(ctx.kind)||
    !Array.isArray(ctx.objects)||ctx.objects.length<1||ctx.objects.length>2||ctx.objects[0]?.slot!=="source"||
    (ctx.objects.length===2&&(ctx.objects[1]?.slot!=="rendition"||ctx.objects[1]?.id===ctx.objects[0]?.id))||!exact(result,["receipt","signature"])||
    typeof result.signature!=="string"||!/^[A-Za-z0-9+/]{86}==$/.test(result.signature))return deny();
 const r=result.receipt;
 if(!exact(r,["scope","policy_sha256","model_sha256","attachment_id","scan_id","challenge","objects"])||
    r.scope!=="private-dm-local"||r.policy_sha256!==config.policy||r.model_sha256!==config.model||
    r.attachment_id!==cap.attachment||r.scan_id!==scan||r.challenge!==ctx.challenge||!Array.isArray(r.objects)||r.objects.length!==ctx.objects.length)return deny();
 const decisions=[];
 const objects=[];
 for(let i=0;i<ctx.objects.length;i++){
  const o=ctx.objects[i],x=r.objects[i];
  if(!exact(o,["slot","id","version","mime","size"])||!uuid(o.id??"")||!version(o.version??"")||
    !integer(o.size,1,MAX_BYTES)||typeof o.mime!=="string"||
    !exact(x,["slot","id","version","mime","size","sha256","decoded_all","visual","audio"])||
    Object.keys(o).some(k=>o[k]!==x[k])||!hex(x.sha256??"")||typeof x.decoded_all!=="boolean"||
    !["clear","flagged","incomplete","not_applicable"].includes(x.visual)||
    !["clear","flagged","incomplete","not_applicable","no_audio"].includes(x.audio))return deny();
  if(ctx.kind==="photo"&&(x.visual==="not_applicable"||x.audio!=="not_applicable"))return deny();
  if(ctx.kind==="voice"&&(x.visual!=="not_applicable"||["not_applicable","no_audio"].includes(x.audio)))return deny();
  if(ctx.kind==="video"&&(x.visual==="not_applicable"||x.audio==="not_applicable"))return deny();
  decisions.push(x.visual==="flagged"||x.audio==="flagged"?"rejected":!x.decoded_all||x.visual==="incomplete"||x.audio==="incomplete"?"held":"clean");
  objects.push({slot:o.slot,id:o.id,version:o.version,mime:o.mime,size:o.size,sha256:x.sha256,decoded_all:x.decoded_all,visual:x.visual,audio:x.audio});
 }
 const canonical={scope:r.scope,policy_sha256:r.policy_sha256,model_sha256:r.model_sha256,attachment_id:r.attachment_id,scan_id:r.scan_id,challenge:r.challenge,objects};
 const sig=Buffer.from(result.signature,"base64");
 if(sig.length!==64||sig.toString("base64")!==result.signature||!verify(null,Buffer.from(JSON.stringify(canonical)),config.key,sig))return deny();
 return {decision:decisions.includes("rejected")?"rejected":decisions.includes("held")?"held":"clean",
   evidence_sha256:sha(Buffer.from(JSON.stringify({receipt:canonical,signature:result.signature,key_sha256:config.keyDigest})))};
}

// Fixed RPC names only. Capability authentication precedes RPC construction.
// Never retry a missing, rejected, or ambiguous response. No logs.
export async function handleDmMachineBroker(request,env,dbFactory,now=Date.now){
 const config=dmMachineBrokerConfiguration(env);if(!config)return {status:404,state:{state:"disabled"}};
 const cap=verifyDmMachineCapability(config.capabilityKey,request.headers.get("authorization"),now());
 if(!cap||cap.origin!==config.previewOrigin||request.url!==config.previewOrigin+"/api/internal/dm-media-machine")return {status:401,state:{state:"unauthorized"}};
 const body=await boundedDmMachineJson(request);
 if(!body||!exact(body,cap.phase==="claim"?[]:cap.phase==="confirm"?["scan_id"]:["scan_id","receipt","signature"])||
   (cap.phase!=="claim"&&!uuid(body.scan_id??"")))return {status:400,state:{state:"invalid"}};
 if(now()>=cap.expires)return {status:401,state:{state:"unauthorized"}};
 try{
  const db=dbFactory(config.origin,config.serviceKey);
  const rpc=async(name,args)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error("held");return data;};
  const base={p_permit_id:cap.permit,p_attachment_id:cap.attachment,p_token_sha256:cap.hash,p_storage_proof_sha256:config.storageProof,p_issued_ms:cap.issued,p_expires_ms:cap.expires};
  if(cap.phase==="claim"){
   const claim=await rpc("hoop_dm_machine_broker_claim_v2",base);
   if(!plain(claim)||claim.state!=="claimed"||claim.attachment_id!==cap.attachment||!uuid(claim.scan_id??"")||!hex(claim.challenge??""))return {status:409,state:{state:"held"}};
   // Whitelist exact claim fields only. Never relay arbitrary SQL fields.
   const keys=["state","evidence_contract","attachment_id","scan_id","kind","owner_id","storage_path","source_id","source_version","rendition_path","rendition_id","rendition_version","size_bytes","duration_seconds","expires_at","challenge","reader_subject","reader_session_id"];
   const out=Object.fromEntries(keys.map(k=>[k,claim[k]]));
   if(out.evidence_contract!=="immutable-dm-v2"||!uuid(out.reader_subject??"")||!uuid(out.reader_session_id??""))return {status:409,state:{state:"held"}};
   return {status:200,state:out};
  }
  const args={...base,p_scan_id:body.scan_id};
  if(cap.phase==="confirm"){
   const result=await rpc("hoop_dm_machine_broker_confirm_v2",args);
   return result===true?{status:200,state:{state:"confirmed"}}:{status:409,state:{state:"held"}};
  }
  const ctx=await rpc("hoop_dm_machine_broker_begin_finish_v2",args);
  if(!plain(ctx)||!uuid(ctx.fence??"")||ctx.permit_id!==cap.permit||ctx.attachment_id!==cap.attachment||ctx.scan_id!==body.scan_id)
    return {status:409,state:{state:"held"}};
  const receipt=verifyDmMachineReceipt(config,ctx,cap,body.scan_id,{receipt:body.receipt,signature:body.signature},now());
  // An invalid signed receipt consumes the finish phase but never manufactures
  // evidence. Complete with NULL closes the attempt without machine approval.
  const completed=await rpc("hoop_dm_machine_broker_complete_finish_v2",{p_permit_id:cap.permit,p_attachment_id:cap.attachment,p_scan_id:body.scan_id,
    p_fence:ctx.fence,p_storage_proof_sha256:config.storageProof,p_issued_ms:cap.issued,p_expires_ms:cap.expires,p_decision:receipt?.decision??null,p_evidence_sha256:receipt?.evidence_sha256??null});
  return receipt&&completed===receipt.decision?{status:200,state:{state:receipt.decision}}:{status:409,state:{state:"held"}};
 }catch{return {status:503,state:{state:"held"}};}
}

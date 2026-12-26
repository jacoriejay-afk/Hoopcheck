// Private DM machine scan orchestration for the immutable #1799 contract.
// No provider, classifier, secret, CLI, scheduler, or network route is bundled.
// The trusted local host must supply a reviewed, version-bound Storage reader
// and a pinned, privacy-approved local policy classifier. Do not substitute a
// public media API or treat technical decode as content moderation.
import {createHash,createPublicKey,verify} from "node:crypto";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hex=/^[0-9a-f]{64}$/;
const version=/^[A-Za-z0-9._:-]{1,256}$/;
const file=/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX=104857600;
const kinds={photo:["image/jpeg","image/png","image/webp"],video:["video/mp4","video/webm","video/quicktime"],voice:["audio/mpeg","audio/mp4","audio/aac","audio/ogg","audio/webm"]};
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const json=doc=>Buffer.from(JSON.stringify(doc),"utf8");
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exactKeys=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const safeSize=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX;
const pathParts=(path,owner,attachment)=>{
 if(typeof path!=="string"||path.length>256||path.includes(".."))return null;
 const [thread,who,which,name,...rest]=path.split("/");
 return rest.length===0&&uuid.test(thread??"")&&who===owner&&which===attachment&&file.test(name??"")?[thread,who,which,name]:null;
};
function validateClaim(raw,attachmentId,now){
 if(!plain(raw)||raw.state!=="claimed"||raw.evidence_contract!=="immutable-dm-v2"||raw.attachment_id!==attachmentId||!uuid.test(attachmentId)||!uuid.test(raw.scan_id??"")||
    !uuid.test(raw.owner_id??"")||!Object.hasOwn(kinds,raw.kind)||!uuid.test(raw.source_id??"")||!version.test(raw.source_version??"")||
    !safeSize(raw.size_bytes)||typeof raw.expires_at!=="string")return null;
 const expires=Date.parse(raw.expires_at);
 if(!Number.isFinite(expires)||expires<=now||expires>now+300000)return null;
 const parts=pathParts(raw.storage_path,raw.owner_id,attachmentId);
 if(!parts)return null;
 const absent=raw.rendition_path===null&&raw.rendition_id===null&&raw.rendition_version===null;
 if(!absent){
  const rend=pathParts(raw.rendition_path,raw.owner_id,attachmentId);
  if(!rend||rend.slice(0,3).join("/")!==parts.slice(0,3).join("/")||
     raw.rendition_path===raw.storage_path||!uuid.test(raw.rendition_id??"")||raw.rendition_id===raw.source_id||
     !version.test(raw.rendition_version??""))return null;
 }
 return Object.freeze({attachment_id:attachmentId,scan_id:raw.scan_id,kind:raw.kind,owner_id:raw.owner_id,expires,
  objects:Object.freeze([
   Object.freeze({slot:"source",path:raw.storage_path,id:raw.source_id,version:raw.source_version,size:raw.size_bytes}),
   ...absent?[]:[Object.freeze({slot:"rendition",path:raw.rendition_path,id:raw.rendition_id,version:raw.rendition_version,size:null})]
  ])});
}
function validateApproval(a){
 // The review must pin one private policy, one exact local model/runtime
 // bundle, and one classifier verification key (not a public scan key).
 if(!plain(a)||a.scope!=="private-dm-local"||!hex.test(a.policy_sha256??"")||!hex.test(a.model_sha256??"")||
    !hex.test(a.public_key_sha256??"")||typeof a.public_key_pem!=="string"||a.public_key_pem.length>2048)return null;
 try{
  const publicKey=createPublicKey(a.public_key_pem),der=publicKey.export({type:"spki",format:"der"});
  if(publicKey.asymmetricKeyType!=="ed25519"||sha(der)!==a.public_key_sha256)return null;
  return Object.freeze({policy:a.policy_sha256,model:a.model_sha256,keyDigest:a.public_key_sha256,key:publicKey});
 }catch{return null;}
}
function boundRead(value,object,claim){
 if(!plain(value)||value.bucket!=="hoop-dm-media"||value.owner_id!==claim.owner_id||value.object_id!==object.id||
    value.version!==object.version||value.path!==object.path||!kinds[claim.kind].includes(value.mime)||
    !Buffer.isBuffer(value.bytes)||!safeSize(value.bytes.length)||value.size!==value.bytes.length||
    (object.size!==null&&value.size!==object.size))return null;
 // Own a copy of the bytes; never retain a reader-provided mutable view.
 const bytes=Buffer.from(value.bytes);
 return {bytes,identity:Object.freeze({slot:object.slot,id:object.id,version:object.version,mime:value.mime,size:bytes.length,sha256:sha(bytes)})};
}
function verdict(kind,item){
 // Only an approved full-content classifier may attest the decoded track
 // presence. Every present axis must be scanned; any incomplete axis holds.
 if(!exactKeys(item,["slot","id","version","mime","size","sha256","decoded_all","visual","audio"])||
    typeof item.decoded_all!=="boolean"||!["clear","flagged","incomplete","not_applicable"].includes(item.visual)||
    !["clear","flagged","incomplete","not_applicable","no_audio"].includes(item.audio))return null;
 if(kind==="photo"&&(item.visual==="not_applicable"||item.audio!=="not_applicable"))return null;
 if(kind==="voice"&&(item.visual!=="not_applicable"||["not_applicable","no_audio"].includes(item.audio)))return null;
 if(kind==="video"&&(item.visual==="not_applicable"||item.audio==="not_applicable"))return null;
 if(item.visual==="flagged"||item.audio==="flagged")return "rejected";
 if(!item.decoded_all||item.visual==="incomplete"||item.audio==="incomplete")return "held";
 return "clean";
}
function validateReceipt(result,claim,media,approval,challenge){
 if(!exactKeys(result,["receipt","signature"])||typeof result.signature!=="string"||
    !/^[A-Za-z0-9+/]{86}==$/.test(result.signature)||!exactKeys(result.receipt,
    ["scope","policy_sha256","model_sha256","attachment_id","scan_id","challenge","objects"]))return null;
 const r=result.receipt;
 if(r.scope!=="private-dm-local"||r.policy_sha256!==approval.policy||r.model_sha256!==approval.model||
    r.attachment_id!==claim.attachment_id||r.scan_id!==claim.scan_id||r.challenge!==challenge||
    !Array.isArray(r.objects)||r.objects.length!==media.length)return null;
 const decisions=[];
 for(let i=0;i<media.length;i++){
  const m=media[i],item=r.objects[i],decision=verdict(claim.kind,item);
  if(decision===null||Object.keys(m.identity).some(k=>item[k]!==m.identity[k]))return null;
  decisions.push(decision);
 }
 // Reconstruct a canonical receipt rather than signing arbitrary JSON/order.
 const canonical={scope:r.scope,policy_sha256:r.policy_sha256,model_sha256:r.model_sha256,
  attachment_id:r.attachment_id,scan_id:r.scan_id,challenge:r.challenge,objects:r.objects.map((x,i)=>({
   ...media[i].identity,decoded_all:x.decoded_all,visual:x.visual,audio:x.audio}))};
 const sig=Buffer.from(result.signature,"base64");
 if(sig.length!==64||!verify(null,json(canonical),approval.key,sig))return null;
 const decision=decisions.includes("rejected")?"rejected":decisions.includes("held")?"held":"clean";
 return {decision,evidence_sha256:sha(json({receipt:canonical,signature:result.signature,key_sha256:approval.keyDigest}))};
}
// Explicit single-attachment entry point for a future reviewed local host.
// readExact is not an ordinary path GET: it MUST return verified exact
// object-id/version-bound bytes, including provider read identity. The
// current locked Storage SDK does not expose a version-pinned download, so
// there is no built-in transport. No fallback from an absent exact reader.
// classifyLocal accepts owned byte copies; it must stay network-disconnected,
// independently compute each byte digest and fully decode every relevant track.
// Functions are trusted host dependencies, not request/client parameters.
export async function runPrivateDmMediaScan(attachmentId,{approval,transport,readExact,classifyLocal,now=Date.now,nonce}={}){
 const approved=validateApproval(approval);
 if(!approved||!uuid.test(attachmentId??"")||!transport||typeof transport.claim!=="function"||
    typeof transport.finish!=="function"||typeof readExact!=="function"||typeof classifyLocal!=="function"||typeof nonce!=="function")return "held";
 let media=[];
 try{
  const raw=await transport.claim(attachmentId);
  if(raw==null||raw.state==="held"||raw.state==="disabled")return raw?.state??"held";
  const claim=validateClaim(raw,attachmentId,now());
  if(!claim)return "held";
  const challenge=nonce();
  if(typeof challenge!=="string"||!hex.test(challenge))return "held";
  for(const object of claim.objects){
   if(now()>=claim.expires)return "held";
   const read=await readExact(Object.freeze({bucket:"hoop-dm-media",owner_id:claim.owner_id,
    attachment_id:claim.attachment_id,scan_id:claim.scan_id,slot:object.slot,kind:claim.kind,expectedSize:object.size,
    object_id:object.id,version:object.version,path:object.path,maxBytes:MAX,expires:claim.expires}));
   try {
    const item=boundRead(read,object,claim);
    if(!item)return "held";
    media.push(item);
   }finally{if(Buffer.isBuffer(read?.bytes))read.bytes.fill(0)}
  }
  if(now()>=claim.expires)return "held";
  const copies=media.map(m=>({identity:m.identity,bytes:Buffer.from(m.bytes)}));
  let response;
  try{response=await classifyLocal({scope:"private-dm-local",policy_sha256:approved.policy,model_sha256:approved.model,
    attachment_id:claim.attachment_id,scan_id:claim.scan_id,challenge,kind:claim.kind,objects:copies,expires:claim.expires});}
  finally{for(const copy of copies)copy.bytes.fill(0);}
  const evidence=validateReceipt(response,claim,media,approved,challenge);
  if(!evidence||now()>=claim.expires)return "held";
  // SQL rechecks exact immutable objects, current membership and gates, and
  // finishes only the original unexpired scan once. Unknown outcome stays held.
  return await transport.finish({attachment_id:claim.attachment_id,scan_id:claim.scan_id,...evidence})===true
    ?evidence.decision:"held";
 }catch{return "held";}
 finally{for(const m of media)m.bytes.fill(0);}
}

// Direct database binding for the disposable isolated project ONLY; no
// production target exists in this candidate. Do not provision or supply
// database credentials to an unapproved host. The classifier subprocess
// must never inherit this database connection or its credentials.
// A distinct login is a proposed isolated deployment prerequisite only. This
// source never creates a LOGIN or its password. Match the exact owner-verified
// Supabase *session* pooler, project-qualified custom role username and TLS.
// No direct IPv6 or shared/transaction/production fallback is admitted.
export const DM_IMMUTABLE_SCAN_LOGIN="hoopcheck_dm_immutable_scan_login";
export const DM_IMMUTABLE_SCAN_ROLE="hoopcheck_dm_immutable_moderator";
export const DM_ISOLATED_SCAN_DB_HOST="aws-1-ap-northeast-2.pooler.supabase.com";
export const DM_ISOLATED_SCAN_DB_USER=DM_IMMUTABLE_SCAN_LOGIN+".oibsppyngtbfaitlxlvl";
export function validatePrivateDmScanDbUrl(value){
 try{
  const url=new URL(value??"");
  if(!["postgres:","postgresql:"].includes(url.protocol)||url.hostname!==DM_ISOLATED_SCAN_DB_HOST||
     url.port!=="5432"||url.pathname!=="/postgres"||url.search||url.hash||
     decodeURIComponent(url.username)!==DM_ISOLATED_SCAN_DB_USER||!url.password)
   throw Error("Unapproved private scan database.");
  // Confirm percent encoding before constructing options in the caller.
  if(!decodeURIComponent(url.password))throw Error("Unapproved private scan database.");
  return url;
 }catch{throw Error("Unapproved private scan database.");}
}
// The pooler suffix routes to the project, it is NOT the PostgreSQL role.
// Revalidate session_user, effective identity, flags and grants transactionally
// on every call, before SET LOCAL ROLE or any private-data RPC. The only allowed
// membership is non-inherited, SET-only access to the exact NOLOGIN executor.
export const DM_IMMUTABLE_LOGIN_CHECK_SQL=`SELECT session_user AS login_role,current_user AS effective_role,
 (r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolbypassrls AND NOT r.rolreplication) AS limited_login,
 ((SELECT count(*) FROM pg_auth_members m WHERE m.member=r.oid)=1 AND EXISTS(
   SELECT FROM pg_auth_members m JOIN pg_roles granted ON granted.oid=m.roleid
   WHERE m.member=r.oid AND granted.rolname='hoopcheck_dm_immutable_moderator' AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option
   AND NOT granted.rolcanlogin AND NOT granted.rolinherit AND NOT granted.rolsuper AND NOT granted.rolcreaterole AND NOT granted.rolcreatedb AND NOT granted.rolbypassrls AND NOT granted.rolreplication
   AND NOT EXISTS(SELECT FROM pg_auth_members nested WHERE nested.member=granted.oid))) AS exact_membership,
 (NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoop_dm_private' AND has_schema_privilege(r.oid,n.oid,'USAGE')) AND
  NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE (n.nspname='hoop_dm_private' OR (n.nspname='public' AND p.proname LIKE 'hoop_dm_%'))
     AND has_function_privilege(r.oid,p.oid,'EXECUTE'))) AS no_direct_rpc,
 (NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      CROSS JOIN pg_roles a
      WHERE a.rolname IN (session_user,'hoopcheck_dm_immutable_moderator')
       AND n.nspname IN ('hoop_dm_private','public','auth','storage','hoopcheck_security','hoopcheck_deletion_private','realtime')
       AND c.relkind IN ('r','p','v','m','f')
       AND (has_table_privilege(a.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR
            has_any_column_privilege(a.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) AS no_direct_rows,
 -- PUBLIC privileges count too. A restricted credential must not reach
 -- unrelated routines, relations (including PG17 MAINTAIN), sequences or CREATE in any application
 -- schema, including pg_net, even when its two DM grants are exact.
 (NOT EXISTS(SELECT FROM pg_roles a CROSS JOIN pg_namespace n JOIN pg_proc p ON p.pronamespace=n.oid
      WHERE a.rolname IN (session_user,'hoopcheck_dm_immutable_moderator')
       AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
       AND has_schema_privilege(a.oid,n.oid,'USAGE') AND has_function_privilege(a.oid,p.oid,'EXECUTE')
       AND NOT (a.rolname='hoopcheck_dm_immutable_moderator' AND n.nspname='hoop_dm_private' AND
        ((p.proname='claim_dm_media_scan_v2' AND oidvectortypes(p.proargtypes)='uuid') OR
         (p.proname='finish_dm_media_scan_v2' AND oidvectortypes(p.proargtypes)='uuid, uuid, text, text, text'))))
  AND NOT EXISTS(SELECT FROM pg_roles a CROSS JOIN pg_namespace n JOIN pg_class c ON c.relnamespace=n.oid
      WHERE a.rolname IN (session_user,'hoopcheck_dm_immutable_moderator')
       AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
       AND has_schema_privilege(a.oid,n.oid,'USAGE')
       AND (CASE WHEN c.relkind IN ('r','p','v','m','f') THEN
        has_table_privilege(a.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR
        has_any_column_privilege(a.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        WHEN c.relkind='S' THEN has_sequence_privilege(a.oid,c.oid,'USAGE,SELECT,UPDATE')
        ELSE false END))
  AND NOT EXISTS(SELECT FROM pg_roles a CROSS JOIN pg_namespace n
      WHERE a.rolname IN (session_user,'hoopcheck_dm_immutable_moderator')
       AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
       AND has_schema_privilege(a.oid,n.oid,'CREATE'))) AS no_extra_application_access,
 (EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoop_dm_private' AND has_schema_privilege('hoopcheck_dm_immutable_moderator',n.oid,'USAGE'))
  AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE (n.nspname='hoop_dm_private' OR (n.nspname='public' AND p.proname LIKE 'hoop_dm_%'))
       AND has_function_privilege('hoopcheck_dm_immutable_moderator',p.oid,'EXECUTE'))=2
  AND EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoop_dm_private' AND p.proname='claim_dm_media_scan_v2' AND oidvectortypes(p.proargtypes)='uuid' AND has_function_privilege('hoopcheck_dm_immutable_moderator',p.oid,'EXECUTE'))
  AND EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoop_dm_private' AND p.proname='finish_dm_media_scan_v2' AND oidvectortypes(p.proargtypes)='uuid, uuid, text, text, text' AND has_function_privilege('hoopcheck_dm_immutable_moderator',p.oid,'EXECUTE'))) AS exact_executor_rpcs
 FROM pg_roles r WHERE r.rolname=session_user`;
export async function openIsolatedDmScanTransport(value,{enabled=false,dbFactory}={}){
 if(enabled!==true)return null;
 const url=validatePrivateDmScanDbUrl(value);
 const factory=dbFactory??(await import("postgres")).default;
 const db=factory({host:url.hostname,port:5432,database:"postgres",user:DM_ISOLATED_SCAN_DB_USER,password:decodeURIComponent(url.password),
    ssl:"verify-full",max:1,prepare:false,connect_timeout:5,idle_timeout:10});
 const asMachine=fn=>db.begin(async tx=>{
  await tx.unsafe("SET LOCAL statement_timeout = '20s'");
  const login=await tx.unsafe(DM_IMMUTABLE_LOGIN_CHECK_SQL);
  if(login.length!==1||login[0].login_role!==DM_IMMUTABLE_SCAN_LOGIN||login[0].effective_role!==DM_IMMUTABLE_SCAN_LOGIN||
     login[0].limited_login!==true||login[0].exact_membership!==true||login[0].no_direct_rpc!==true||
     login[0].no_direct_rows!==true||login[0].no_extra_application_access!==true||login[0].exact_executor_rpcs!==true)throw Error("Unapproved private scan login grants.");
  await tx.unsafe("SET LOCAL ROLE hoopcheck_dm_immutable_moderator");
  const role=await tx.unsafe("SELECT current_user AS effective_role");
  if(role.length!==1||role[0].effective_role!=="hoopcheck_dm_immutable_moderator")throw Error("Private machine role not effective.");
  return fn(tx);
 });
 return Object.freeze({
  claim:attachmentId=>{
   if(!uuid.test(attachmentId??""))throw Error("Invalid attachment.");
   return asMachine(async tx=>{
    const rows=await tx.unsafe("SELECT hoop_dm_private.claim_dm_media_scan_v2($1::uuid) AS claim",[attachmentId]);
    if(rows.length!==1)throw Error("Private claim unconfirmed.");
    return rows[0].claim??null;
   });
  },
  finish:evidence=>{
   if(!exactKeys(evidence,["attachment_id","scan_id","decision","evidence_sha256"])||!uuid.test(evidence.attachment_id??"")||
      !uuid.test(evidence.scan_id??"")||!hex.test(evidence.evidence_sha256??"")||
      !["clean","held","rejected"].includes(evidence.decision))throw Error("Invalid private scan finish.");
   return asMachine(async tx=>{
    const rows=await tx.unsafe("SELECT hoop_dm_private.finish_dm_media_scan_v2($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS finished",
      [evidence.attachment_id,evidence.scan_id,evidence.evidence_sha256,evidence.decision,"immutable-dm-v2"]);
    return rows.length===1&&rows[0].finished===true;
   });
  },
  close:()=>db.end({timeout:5})
 });
}

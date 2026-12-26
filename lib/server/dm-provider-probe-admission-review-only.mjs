// Review-only protected runner admission. No credential, provider transport,
// live callback, provider proof or activation. The injected trusted callback
// MUST atomically consume real owner approval, never echo or fake input.
const REF="oibsppyngtbfaitlxlvl",ORIGIN="https://oibsppyngtbfaitlxlvl.supabase.co";
const BUCKET="hoopcheck-dm-version-proof",CAPABILITY="storage-v1-authenticated-versionId-info-get";
const A="2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20";
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const keys=["project_ref","origin","bucket","path","owner_id","session_id","approval_id","window_id","run_id","revision","not_before_ms","expires_ms","initial_sha256","replacement_sha256","initial_size","replacement_size","provider_capability","max_writes","max_cost_usd","replacement_authorized","cleanup_authorized"];
const proofKeys=["scope","decision","receipt_id","consumed_at_ms","synthetic_owner","active_owner_id","active_session_id","exclusive_window_id","window_exclusive","bucket_public","bucket_versioning","catalog_all_versions_absent","provider_contract_reviewed","max_cost_usd"];
function exact(o,ks){
 if(!o||typeof o!=="object"||![Object.prototype,null].includes(Object.getPrototypeOf(o)))return false;
 const ds=Object.getOwnPropertyDescriptors(o);
 return Reflect.ownKeys(ds).length===ks.length&&ks.every(k=>Object.hasOwn(ds,k)&&Object.hasOwn(ds[k],"value")&&ds[k].enumerable);
}
function valid(s,t){
 if(!exact(s,keys)||!Number.isSafeInteger(t)||t<1)return false;
 const ids=[s.owner_id,s.session_id,s.approval_id,s.window_id];
 return s.project_ref===REF&&s.origin===ORIGIN&&s.bucket===BUCKET&&
 ids.every(x=>typeof x==="string"&&uuid.test(x))&&new Set(ids).size===4&&
 s.path===s.owner_id+"/"+s.approval_id+"/tiny.png"&&typeof s.run_id==="string"&&/^[1-9][0-9]{0,19}$/.test(s.run_id)&&
 typeof s.revision==="string"&&/^[a-f0-9]{40}$/.test(s.revision)&&
 Number.isSafeInteger(s.not_before_ms)&&Number.isSafeInteger(s.expires_ms)&&s.not_before_ms>0&&
 s.not_before_ms<=t&&t<s.expires_ms&&s.expires_ms-s.not_before_ms<=900000&&
 s.initial_sha256===A&&typeof s.replacement_sha256==="string"&&/^[a-f0-9]{64}$/.test(s.replacement_sha256)&&s.replacement_sha256!==A&&
 s.initial_size===69&&s.replacement_size===69&&s.provider_capability===CAPABILITY&&s.max_writes===2&&s.max_cost_usd===0&&
 s.replacement_authorized===true&&s.cleanup_authorized===true;
}
const same=(a,b)=>exact(a,keys)&&exact(b,keys)&&keys.every(k=>a[k]===b[k]);
function verified(p,s,t){
 return exact(p,proofKeys)&&valid(s,t)&&same(p.scope,s)&&p.decision==="consumed"&&
 typeof p.receipt_id==="string"&&uuid.test(p.receipt_id)&&p.receipt_id!==s.approval_id&&
 Number.isSafeInteger(p.consumed_at_ms)&&p.consumed_at_ms>=s.not_before_ms&&p.consumed_at_ms<=t&&
 p.synthetic_owner===true&&p.active_owner_id===s.owner_id&&p.active_session_id===s.session_id&&
 p.exclusive_window_id===s.window_id&&p.window_exclusive===true&&p.bucket_public===false&&
 p.bucket_versioning==="DISABLED"&&p.catalog_all_versions_absent===true&&p.provider_contract_reviewed===true&&p.max_cost_usd===0;
}
// Trusted runner only; never a user-facing route. The callback independently
// authenticates an actual approved synthetic owner/session, exclusive window,
// zero cost and empty private DISABLED bucket catalog scope, and atomically
// burns a durable one-use approval across processes. No implementation here.
// A local attempt fence supplements that authority. Provider absence must be
// independently rechecked before write, and exact cleanup separately reviewed.
export function createDmProviderProbeAdmission({enabled=false,operatorScope,consumeVerifiedApproval,now=Date.now}={}){
 try{
  if(!enabled||enabled!==true||typeof now!=="function"||typeof consumeVerifiedApproval!=="function"||!valid(operatorScope,now()))return null;
  const pinned=Object.freeze(Object.fromEntries(keys.map(k=>[k,operatorScope[k]])));let attempted=false;
  return async request=>{
   try{
    if(attempted||!valid(request,now())||!same(request,pinned))return null;
    attempted=true;const p=await consumeVerifiedApproval(pinned);
    if(!verified(p,pinned,now()))return null;
    return Object.freeze({scope:pinned,approval_receipt_id:p.receipt_id,provider_absence_recheck_required:true,exact_version_cleanup_review_required:true,provider_acceptance_proven:false});
   }catch{return null}
  };
 }catch{return null}
}

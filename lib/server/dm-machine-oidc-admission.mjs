// Trusted backend admission, no credentials issued here. Strict public GitHub
// OIDC signature plus current exact protected run/reviewer/environment proof.
// No caller URL, no DB/API key returned to the worker, no HMAC secret.
import {classifyDmMachineOidcHeader,DM_MACHINE_OIDC_PATH} from "./dm-machine-oidc-header.mjs";
import {createPublicKey,verify} from "node:crypto";
import {dmOidcTarget,dmOidcPhaseBinding,DM_OIDC_REPO,DM_OIDC_REPO_ID,DM_OIDC_OWNER,DM_OIDC_WORKFLOW,DM_OIDC_ISSUER} from "../hoopchat/dm-machine-oidc-contract.mjs";
const API="https://api.github.com/repos/"+DM_OIDC_REPO;
const JWKS=DM_OIDC_ISSUER+"/.well-known/jwks";
async function jsonExact(url,fetchImpl){
 const response=await fetchImpl(url,{method:"GET",headers:{Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
 if(!response?.ok||response.redirected||response.url!==url||!response.body?.getReader)return null;
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;if(!(r.value instanceof Uint8Array)||r.value.length>131072-size)return null;chunks.push(Buffer.from(r.value));size+=r.value.length}const raw=Buffer.concat(chunks);try{return JSON.parse(raw.toString("utf8"))}finally{raw.fill(0)}}catch{return null}finally{for(const c of chunks)c.fill(0);try{await reader.cancel()}catch{}reader.releaseLock()}
}
async function actualReview(t,cap,fetchImpl){
 const base=API+"/actions/runs/"+cap.run,env=API+"/environments/"+t.environment;
 const [e,branches,r,reviews,jobs]=await Promise.all([jsonExact(env,fetchImpl),jsonExact(env+"/deployment-branch-policies",fetchImpl),jsonExact(base,fetchImpl),jsonExact(base+"/approvals",fetchImpl),jsonExact(base+"/jobs?filter=latest&per_page=2",fetchImpl)]);
 const rr=e?.protection_rules?.filter(x=>x.type==="required_reviewers"),a=Array.isArray(reviews)&&reviews.length===1?reviews[0]:null,j=jobs?.total_count===1&&jobs.jobs?.length===1?jobs.jobs[0]:null;
 return e?.id===t.environmentId&&e.name===t.environment&&e.can_admins_bypass===false&&e.deployment_branch_policy?.custom_branch_policies===true&&e.deployment_branch_policy?.protected_branches===false&&e.protection_rules?.filter(x=>x.type==="branch_policy").length===1&&rr?.length===1&&rr[0].prevent_self_review===false&&rr[0].reviewers?.length===1&&rr[0].reviewers[0].type==="User"&&rr[0].reviewers[0].reviewer?.id===DM_OIDC_OWNER&&
 branches?.total_count===1&&branches.branch_policies?.length===1&&branches.branch_policies[0].name==="main"&&branches.branch_policies[0].type==="branch"&&
 String(r?.id)===cap.run&&r.run_attempt===1&&r.status==="in_progress"&&r.event==="workflow_dispatch"&&[DM_OIDC_WORKFLOW,DM_OIDC_WORKFLOW+"@main",DM_OIDC_WORKFLOW+"@refs/heads/main"].includes(r.path)&&r.head_sha===cap.revision&&r.head_branch==="main"&&r.repository?.id===DM_OIDC_REPO_ID&&r.repository?.owner?.id===DM_OIDC_OWNER&&r.head_repository?.id===DM_OIDC_REPO_ID&&r.head_repository?.owner?.id===DM_OIDC_OWNER&&r.actor?.type==="User"&&r.actor?.id===DM_OIDC_OWNER&&r.triggering_actor?.type==="User"&&r.triggering_actor?.id===DM_OIDC_OWNER&&
 a?.state==="approved"&&a.user?.type==="User"&&a.user.id===DM_OIDC_OWNER&&a.environments?.length===1&&a.environments[0].id===t.environmentId&&a.environments[0].name===t.environment&&j?.name==="scan"&&j.status==="in_progress"&&j.head_sha===cap.revision&&String(j.run_id)===cap.run;
}
export async function verifyDmMachineOidcAdmission(request,{target,origin,revision,fetchImpl=fetch,now=Date.now}={}){
 try{
  const t=dmOidcTarget(target,origin);if(!t||typeof fetchImpl!=="function"||request.method!=="POST"||request.url!==t.audience)return null;
  const mode=classifyDmMachineOidcHeader(request,DM_MACHINE_OIDC_PATH);if(mode.state!=="candidate")return null;const token=mode.token;
  const cap=dmOidcPhaseBinding(token,{target,origin,revision,permit:request.headers.get("x-hoopcheck-dm-permit"),attachment:request.headers.get("x-hoopcheck-dm-attachment"),phase:request.headers.get("x-hoopcheck-dm-phase"),now:now()});
  if(!cap)return null;
  const keys=await jsonExact(JWKS,fetchImpl);
  if(!Array.isArray(keys?.keys)||keys.keys.length<1||keys.keys.length>16)return null;
  const match=keys.keys.filter(k=>k?.kid===cap.jwt.kid);if(match.length!==1||match[0].kty!=="RSA"||(match[0].use&&match[0].use!=="sig")||(match[0].alg&&match[0].alg!=="RS256"))return null;
  const pub=createPublicKey({key:match[0],format:"jwk"});if(pub.asymmetricKeyType!=="rsa"||!verify("RSA-SHA256",cap.jwt.signingInput,pub,cap.jwt.signature))return null;
  if(!await actualReview(t,cap,fetchImpl)||now()>=cap.expires)return null;
  // Minimal existing SQL contract; never relay JWT, signature or claims.
  return Object.freeze({permit:cap.permit,attachment:cap.attachment,phase:cap.phase,issued:cap.issued,expires:cap.expires,origin:cap.origin,hash:cap.hash});
 }catch{return null}
}

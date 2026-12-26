// Private DM HTTPS worker credential contract (source-only). One short-lived
// GitHub OIDC JWT; the worker holds no database or provider/master credential.
// A trusted operator pins exact phase hashes before any claim. Server must
// independently verify signature, current protected run and approval.
import {createHash} from "node:crypto";
export const DM_OIDC_REPO="jacoriejay-afk/Hoopcheck",DM_OIDC_OWNER=336123767,DM_OIDC_REPO_ID=1398296057;
export const DM_OIDC_ISSUER="https://token.actions.githubusercontent.com";
export const DM_OIDC_WORKFLOW=".github/workflows/dm-media-scan-worker.yml";
export const DM_OIDC_ROUTE="/api/internal/dm-media-machine-backend";
const TARGETS=Object.freeze({
 isolated:Object.freeze({project:"oibsppyngtbfaitlxlvl",environment:"hoopcheck-dm-media-scan-isolated",environmentId:32034138266}),
 production:Object.freeze({project:"ucbdceaieyenljcwlhnj",environment:"hoopcheck-dm-media-scan-production",environmentId:32034156801})
});
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX40=/^[a-f0-9]{40}$/;
const PHASES=Object.freeze(["claim","confirm","finish"]);
const hash=x=>createHash("sha256").update(x).digest("hex");
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export function dmOidcTarget(target,origin){
 const t=TARGETS[target];if(!t||typeof origin!=="string")return null;
 if(target==="production"){if(origin!=="https://hoopcheck.online")return null;}
 else if(!/^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/.test(origin)||origin==="https://hoopcheck.vercel.app")return null;
 return Object.freeze({...t,target,origin,audience:origin+DM_OIDC_ROUTE});
}
function decode64(s){if(typeof s!=="string"||!s||!/^[A-Za-z0-9_-]+$/.test(s))throw Error("held");const b=Buffer.from(s,"base64url");if(b.toString("base64url")!==s)throw Error("held");return b;}
export function parseDmOidc(token,target,revision,now=Date.now()){
 if(!target||!HEX40.test(revision??"")||typeof token!=="string"||token.length>12000||!Number.isSafeInteger(now))return null;
 try{
  const parts=token.split(".");if(parts.length!==3)return null;const h=JSON.parse(decode64(parts[0]).toString("utf8")),c=JSON.parse(decode64(parts[1]).toString("utf8")),s=decode64(parts[2]);
  if(!record(h)||!record(c)||h.alg!=="RS256"||typeof h.kid!=="string"||!h.kid||h.kid.length>256||["jku","x5u","jwk","x5c","crit"].some(k=>Object.hasOwn(h,k))||s.length<256||s.length>1024)return null;
  const subjects=[`repo:${DM_OIDC_REPO}:environment:${target.environment}`,`repo:jacoriejay-afk@${DM_OIDC_OWNER}/Hoopcheck@${DM_OIDC_REPO_ID}:environment:${target.environment}`];
  if(c.iss!==DM_OIDC_ISSUER||c.aud!==target.audience||!subjects.includes(c.sub)||c.repository!==DM_OIDC_REPO||c.repository_owner!=="jacoriejay-afk"||c.repository_id!==String(DM_OIDC_REPO_ID)||c.repository_owner_id!==String(DM_OIDC_OWNER)||c.environment!==target.environment||
    c.ref!=="refs/heads/main"||c.ref_type!=="branch"||c.event_name!=="workflow_dispatch"||c.runner_environment!=="github-hosted"||c.actor!=="jacoriejay-afk"||c.actor_id!==String(DM_OIDC_OWNER)||c.run_attempt!=="1"||!/^[1-9][0-9]{0,19}$/.test(c.run_id??"")||
    c.workflow_ref!==DM_OIDC_REPO+"/"+DM_OIDC_WORKFLOW+"@refs/heads/main"||c.workflow_sha!==revision||c.sha!==revision||(c.job_workflow_ref!==undefined&&c.job_workflow_ref!==c.workflow_ref)||(c.job_workflow_sha!==undefined&&c.job_workflow_sha!==revision)||
    typeof c.jti!=="string"||!c.jti||c.jti.length>128||![c.iat,c.nbf,c.exp].every(Number.isSafeInteger)||c.iat*1000>now||c.nbf*1000>now||c.exp<=c.iat||c.exp-c.iat>600||c.nbf<c.iat-600)return null;
  const issued=c.iat*1000,expires=Math.min(c.exp*1000,issued+300000);
  if(!Number.isSafeInteger(issued)||!Number.isSafeInteger(expires)||issued<0||expires<=now)return null;
  return Object.freeze({kid:h.kid,signature:s,signingInput:Buffer.from(parts[0]+"."+parts[1]),run:c.run_id,revision,issued,expires});
 }catch{return null}
}
function phaseHash(token,scope,phase){return hash(JSON.stringify(["hoopcheck/private-dm-oidc/v1",scope.target,scope.project,scope.origin,scope.permit,scope.attachment,scope.run,scope.revision,scope.issued,scope.expires,phase,token]));}
export function dmOidcPhaseBinding(token,{target,origin,permit,attachment,revision,phase,now=Date.now()}={}){
 const t=dmOidcTarget(target,origin);if(!t||!UUID.test(permit??"")||!UUID.test(attachment??"")||!PHASES.includes(phase))return null;
 const p=parseDmOidc(token,t,revision,now);if(!p)return null;
 const scope={...t,permit,attachment,run:p.run,revision:p.revision,issued:p.issued,expires:p.expires,phase};
 return Object.freeze({...scope,hash:phaseHash(token,scope,phase),jwt:p});
}
// Local worker precheck only; do not confuse decoded claims with verification.
// Proof contains nonsecret hashes, never raw JWT; independent operator binds
// exact phase hashes and timestamps to the existing reviewed one-use register.
// Each phase request returns the same token only to the fixed trusted origin.
export function prepareDmOidcWorkerBinding({enabled=false,target,origin,permit,attachment,revision,token,now=Date.now}={}){
 if(enabled!==true||typeof now!=="function")return null;
 const rows=PHASES.map(phase=>dmOidcPhaseBinding(token,{target,origin,permit,attachment,revision,phase,now:now()}));if(rows.some(x=>!x))return null;
 const r=rows[0],used=new Set();
 const proof=Object.freeze({target:r.target,project:r.project,origin:r.origin,permit:r.permit,attachment:r.attachment,run:r.run,revision:r.revision,issued:r.issued,expires:r.expires,hashes:Object.freeze(Object.fromEntries(rows.map(x=>[x.phase,x.hash])))});
 return Object.freeze({proof,headers(phase){
  if(!PHASES.includes(phase)||used.has(phase)||now()>=r.expires)return null;
  used.add(phase);return Object.freeze({"x-hoopcheck-dm-oidc":token,"x-hoopcheck-dm-permit":r.permit,"x-hoopcheck-dm-attachment":r.attachment,"x-hoopcheck-dm-phase":phase});
 }});
}

// Called only by the protected workflow/approved local host. The GitHub
// request token is confined to its fixed platform token endpoint. No public
// capability issuance, no raw DB/service-role secret, no token logging.
export async function requestDmWorkerOidcToken({enabled=false,target,origin,env,fetchImpl}={}){
 const t=dmOidcTarget(target,origin);
 if(enabled!==true||!t||!env||typeof fetchImpl!=="function"||env.GITHUB_ACTIONS!=="true"||
    env.GITHUB_REPOSITORY!==DM_OIDC_REPO||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="workflow_dispatch"||
    env.GITHUB_RUN_ATTEMPT!=="1"||env.GITHUB_ACTOR!=="jacoriejay-afk"||env.GITHUB_TRIGGERING_ACTOR!=="jacoriejay-afk"||
    env.GITHUB_WORKFLOW_REF!==DM_OIDC_REPO+"/"+DM_OIDC_WORKFLOW+"@refs/heads/main"||!HEX40.test(env.GITHUB_SHA??"")||
    typeof env.ACTIONS_ID_TOKEN_REQUEST_TOKEN!=="string"||!env.ACTIONS_ID_TOKEN_REQUEST_TOKEN||env.ACTIONS_ID_TOKEN_REQUEST_TOKEN.length>16000)return null;
 try{
  const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL??"");
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!(u.hostname==="token.actions.githubusercontent.com"||u.hostname.endsWith(".actions.githubusercontent.com")))return null;
  u.searchParams.set("audience",t.audience);
  const response=await fetchImpl(u.href,{method:"GET",headers:{Authorization:"Bearer "+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
  if(!response?.ok||response.redirected||response.url!==u.href||!response.body?.getReader)return null;
  const reader=response.body.getReader(),parts=[];let n=0;
  try{for(;;){const v=await reader.read();if(v.done)break;if(v.value.length>16384-n)return null;parts.push(Buffer.from(v.value));n+=v.value.length}const data=Buffer.concat(parts);try{
   const j=JSON.parse(data.toString("utf8"));const parsed=parseDmOidc(j.value,t,env.GITHUB_SHA,Date.now());return parsed&&parsed.run===env.GITHUB_RUN_ID?j.value:null;
  }finally{data.fill(0)}}finally{for(const b of parts)b.fill(0);try{await reader.cancel()}catch{}reader.releaseLock()}
 }catch{return null}
}

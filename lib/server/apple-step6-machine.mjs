// Default-dark review-only transport. No key recovery, export or rotation.
import {createHash,createHmac,timingSafeEqual,createPublicKey,verify} from "node:crypto";
import {APPLE_STEP6_PATH,APPLE_STEP6_HEADER,classifyAppleStep6} from "./apple-step6-machine-header.mjs";
export const ORIGIN="https://hoopcheck.online", PROJECT="ucbdceaieyenljcwlhnj", POLICY="hoopcheck-deletion-v1-owner-approved";
const ISS="https://token.actions.githubusercontent.com",REPO="jacoriejay-afk/Hoopcheck",REPO_ID=1398296057,OWNER=336123767;
const WORKFLOW=".github/workflows/account-deletion-private-worker.yml",ENV="hoopcheck-privacy-production",EID=30894603897;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,RUN=/^[1-9][0-9]{0,19}$/;
const sha=x=>createHash("sha256").update(x).digest("hex"),record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const bad=()=>{throw Error("Apple Step6 transport held");};
export function parseAppleStep6Body(b){
 if(exact(b,["action"])&&b.action==="preflight")return Object.freeze({action:"preflight"});
 if(!exact(b,["action","requestId","ownerId","fence","policyVersion"])||b.action!=="revoke"||![b.requestId,b.ownerId,b.fence].every(x=>typeof x==="string"&&UUID.test(x))||b.policyVersion!==POLICY)return null;
 return Object.freeze({...b});
}
export function step6Hash(token,b){return sha(JSON.stringify(["hoopcheck/apple-step6/v1",PROJECT,ORIGIN,b.requestId,b.ownerId,b.fence,b.policyVersion,token]));}
function settings(env){
 // This exact observed protected environment must require an actual human
 // approval for both events. Unknown/unattended schedule semantics stay dark.
 if(env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED!=="true"||env.ACCOUNT_DELETION_APPLE_REMOTE_SCHEDULE_POLICY!=="owner-reviewed"||
 !SHA.test(env.ACCOUNT_DELETION_APPLE_REMOTE_WORKER_SHA??"")||!SHA.test(env.ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_SHA??"")||
 env.ACCOUNT_DELETION_APPLE_REMOTE_SCHEDULE_ACTOR_ID!==String(OWNER))return null;
 const effects=env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED;
 if(effects!==undefined&&effects!==""&&effects!=="true"&&effects!=="false")return null;
 return Object.freeze({revision:env.ACCOUNT_DELETION_APPLE_REMOTE_WORKER_SHA,deployment:env.ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_SHA,effects:effects==="true",projectId:READINESS_VERCEL_PROJECT_ID,projectName:READINESS_VERCEL_PROJECT_NAME});
}
export function serverConfig(env){
 const s=settings(env);
 if(!s||env.VERCEL!=="1"||env.VERCEL_ENV!=="production"||env.VERCEL_TARGET_ENV!=="production"||env.VERCEL_GIT_COMMIT_SHA!==s.deployment||
 env.VERCEL_PROJECT_ID!==s.projectId||env.VERCEL_PROJECT_NAME!==s.projectName||!/^dpl_[A-Za-z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID??"")||!validReadinessOrigin("https://"+env.VERCEL_URL,s.projectName)||
 !productionReadinessKey(env.NEXT_PUBLIC_SUPABASE_URL,PROJECT,env.SUPABASE_SERVICE_ROLE_KEY)||
 !canonicalVaultKey(env.APPLE_AUTHORIZATION_VAULT_KEY)||
 !/^[A-Z0-9]{10}$/.test(env.APPLE_SIGN_IN_TEAM_ID??"")||!/^[A-Z0-9]{10}$/.test(env.APPLE_SIGN_IN_KEY_ID??"")||
 typeof env.APPLE_SIGN_IN_PRIVATE_KEY!=="string"||!env.APPLE_SIGN_IN_PRIVATE_KEY)return null;
 return Object.freeze({...s,deploymentId:env.VERCEL_DEPLOYMENT_ID});
}
function decode(s){if(!/^[A-Za-z0-9_-]+$/.test(s))bad();const b=Buffer.from(s,"base64url");if(b.toString("base64url")!==s)bad();return b;}
function claims(token,s,now){
 try{
 const [a,b,c,...extra]=token.split(".");if(extra.length||token.length>12000)return null;
 const h=JSON.parse(decode(a)),p=JSON.parse(decode(b)),signature=decode(c);
 if(!record(h)||!record(p)||h.alg!=="RS256"||typeof h.kid!=="string"||!h.kid||h.kid.length>256||signature.length<256||signature.length>1024||
 ["jku","x5u","jwk","x5c","crit"].some(k=>Object.hasOwn(h,k)))return null;
 const subjects=[`repo:${REPO}:environment:${ENV}`,`repo:jacoriejay-afk@${OWNER}/Hoopcheck@${REPO_ID}:environment:${ENV}`];
 if(p.iss!==ISS||p.aud!==(s.readinessRun!==undefined?s.origin:ORIGIN)+APPLE_STEP6_PATH||!subjects.includes(p.sub)||p.repository!==REPO||p.repository_owner!=="jacoriejay-afk"||p.repository_id!==String(REPO_ID)||p.repository_owner_id!==String(OWNER)||p.environment!==ENV||
 p.ref!=="refs/heads/main"||p.ref_type!=="branch"||!["workflow_dispatch","schedule"].includes(p.event_name)||p.runner_environment!=="github-hosted"||p.actor!=="jacoriejay-afk"||p.actor_id!==String(OWNER)||
 p.run_attempt!=="1"||!RUN.test(p.run_id??"")||p.workflow_ref!==REPO+"/"+WORKFLOW+"@refs/heads/main"||p.workflow_sha!==s.revision||p.sha!==s.revision||
 (p.job_workflow_ref!==undefined&&p.job_workflow_ref!==p.workflow_ref)||(p.job_workflow_sha!==undefined&&p.job_workflow_sha!==s.revision)||
 typeof p.jti!=="string"||!p.jti||p.jti.length>128||![p.iat,p.nbf,p.exp].every(Number.isSafeInteger)||p.iat*1000>now||p.nbf*1000>now||p.exp<=p.iat||p.exp-p.iat>600||p.nbf<p.iat-600)return null;
 const expires=Math.min(p.exp*1000,p.iat*1000+300000);if(expires<=now)return null;
 return {kid:h.kid,signature,input:Buffer.from(a+"."+b),run:p.run_id,event:p.event_name,expires};
 }catch{return null;}
}
async function readJson(response,max=131072){
 if(!response?.ok||response.redirected||!response.body?.getReader)bad();const rd=response.body.getReader(),parts=[];let n=0;
 try{for(;;){const r=await rd.read();if(r.done)break;if(r.value.length>max-n)bad();parts.push(Buffer.from(r.value));n+=r.value.length}const b=Buffer.concat(parts);try{return JSON.parse(b.toString("utf8"));}finally{b.fill(0)}}finally{for(const b of parts)b.fill(0);try{await rd.cancel()}catch{}rd.releaseLock()}
}
async function getJson(url,fetchImpl,headers={Accept:"application/json"}){
 const r=await fetchImpl(url,{method:"GET",headers,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
 if(r.url!==url)bad();return readJson(r);
}
async function verifyProtectedAppleStep6(request,s,fetchImpl,now){
 try{const mode=classifyAppleStep6(request,APPLE_STEP6_PATH);if(!s||request.url!==(s.readinessRun!==undefined?s.origin:ORIGIN)+APPLE_STEP6_PATH||mode.state!=="candidate")return null;
 // Production readiness only: ingress may consume the redundant Trusted
 // Sources header. App JWT remains mandatory; a present mismatch is denied.
 if(s.readinessRun!==undefined){const edge=request.headers.get("x-vercel-trusted-oidc-idp-token");if(edge!==null&&edge!==mode.token)return null;}
 const p=claims(mode.token,s,now());if(!p||(s.readinessRun!==undefined&&(p.event!=="workflow_dispatch"||p.run!==s.readinessRun)))return null;
 const keys=await getJson(ISS+"/.well-known/jwks",fetchImpl);if(!Array.isArray(keys?.keys)||keys.keys.length>16)return null;
 const ks=keys.keys.filter(k=>k?.kid===p.kid);if(ks.length!==1||ks[0].kty!=="RSA"||(ks[0].use&&ks[0].use!=="sig")||(ks[0].alg&&ks[0].alg!=="RS256"))return null;
 const pub=createPublicKey({key:ks[0],format:"jwk"});if(pub.asymmetricKeyType!=="rsa"||!verify("RSA-SHA256",p.input,pub,p.signature))return null;
 const api="https://api.github.com/repos/"+REPO,ep=api+"/environments/"+ENV,rp=api+"/actions/runs/"+p.run;
 const [e,branches,r,reviews,jobs]=await Promise.all([getJson(ep,fetchImpl),getJson(ep+"/deployment-branch-policies",fetchImpl),getJson(rp,fetchImpl),getJson(rp+"/approvals",fetchImpl),getJson(rp+"/jobs?filter=latest&per_page=2",fetchImpl)]);
 const rr=e?.protection_rules?.filter(x=>x.type==="required_reviewers"),a=Array.isArray(reviews)&&reviews.length===1?reviews[0]:null,j=jobs?.total_count===1&&jobs.jobs?.length===1?jobs.jobs[0]:null;
 if(!(e?.id===EID&&e.name===ENV&&e.can_admins_bypass===false&&e.deployment_branch_policy?.custom_branch_policies===true&&e.deployment_branch_policy?.protected_branches===false&&e.protection_rules?.filter(x=>x.type==="branch_policy").length===1&&rr?.length===1&&rr[0].prevent_self_review===false&&rr[0].reviewers?.length===1&&rr[0].reviewers[0].type==="User"&&rr[0].reviewers[0].reviewer?.id===OWNER&&
 branches?.total_count===1&&branches.branch_policies?.length===1&&branches.branch_policies[0].name==="main"&&branches.branch_policies[0].type==="branch"&&
 String(r?.id)===p.run&&r.run_attempt===1&&r.status==="in_progress"&&r.event===p.event&&[WORKFLOW,WORKFLOW+"@main",WORKFLOW+"@refs/heads/main"].includes(r.path)&&r.head_sha===s.revision&&r.head_branch==="main"&&r.repository?.id===REPO_ID&&r.repository?.owner?.id===OWNER&&r.head_repository?.id===REPO_ID&&r.head_repository?.owner?.id===OWNER&&r.actor?.type==="User"&&r.actor?.id===OWNER&&r.triggering_actor?.type==="User"&&r.triggering_actor?.id===OWNER&&
 a?.state==="approved"&&a.user?.type==="User"&&a.user.id===OWNER&&a.environments?.length===1&&a.environments[0].id===EID&&a.environments[0].name===ENV&&j?.name==="deletion"&&j.status==="in_progress"&&j.head_sha===s.revision&&String(j.run_id)===p.run&&now()<p.expires))return null;
 return Object.freeze({token:mode.token,expires:p.expires,run:p.run,event:p.event});
 }catch{return null}
}
export async function verifyAppleStep6(request,env,fetchImpl=fetch,now=Date.now){
 try{return await verifyProtectedAppleStep6(request,serverConfig(env),fetchImpl,now);}catch{return null;}
}
export function remoteAppleStep6Proof(key,token,s,run,b){
 return createHmac("sha256",key).update(JSON.stringify(["hoopcheck/apple-step6-production-remote/v2",PROJECT,s.projectId,s.projectName,ORIGIN,APPLE_STEP6_PATH,s.revision,s.deployment,s.deploymentId,b.action==="revoke"?s.effects:false,run,b.action,b.action==="revoke"?b.requestId:null,b.action==="revoke"?b.ownerId:null,b.action==="revoke"?b.fence:null,b.action==="revoke"?b.policyVersion:null,sha(token)])).digest("hex");
}
async function readRemoteStep6Wire(req){
 try{
 if(req.signal.aborted||req.headers.get("content-type")?.split(";")[0]!=="application/json")return null;
 const wire=await readJson(new Response(req.body),4096);if(!record(wire)||typeof wire.keyProof!=="string"||! /^[a-f0-9]{64}$/.test(wire.keyProof))return null;
 const {keyProof,...scope}=wire,b=parseAppleStep6Body(scope);return b?Object.freeze({body:b,keyProof}):null;
 }catch{return null;}
}
function remoteStep6WireMatches(wire,auth,s,key){
 if(!wire||!auth||!s||(wire.body.action==="revoke"&&!s.effects))return false;
 const actual=Buffer.from(remoteAppleStep6Proof(key,auth.token,s,auth.run,wire.body),"hex"),provided=Buffer.from(wire.keyProof,"hex");
 try{return timingSafeEqual(actual,provided);}finally{actual.fill(0);provided.fill(0);}
}
export async function readStep6Body(req,auth,s,key){
 try{const wire=await readRemoteStep6Wire(req);return remoteStep6WireMatches(wire,auth,s,key)?wire.body:null;}catch{return null;}
}
/** Cheap same-key challenge before any network. Unverified claims are used
 * solely to reject unauthenticated traffic, never to authorize a request.
 * The exact immutable wire is checked again after full RSA and live owner
 * review; only then may the route construct a service client or invoke RPC. */
export async function authenticateRemoteAppleStep6(req,env,fetchImpl=fetch,now=Date.now){
 try{
 const s=serverConfig(env),key=env.SUPABASE_SERVICE_ROLE_KEY;if(!s||req.signal.aborted||req.url!==ORIGIN+APPLE_STEP6_PATH)return null;
 const header=classifyAppleStep6(req,APPLE_STEP6_PATH);if(header.state!=="candidate")return null;
 const p=claims(header.token,s,now());if(!p)return null;
 const wire=await readRemoteStep6Wire(req),untrusted={token:header.token,run:p.run,event:p.event,expires:p.expires};
 const current=()=>{const c=serverConfig(env);return !!c&&c.revision===s.revision&&c.deployment===s.deployment&&c.deploymentId===s.deploymentId&&c.effects===s.effects&&env.SUPABASE_SERVICE_ROLE_KEY===key&&!req.signal.aborted&&now()<p.expires;};
 if(!current()||!remoteStep6WireMatches(wire,untrusted,s,key))return null;
 const auth=await verifyProtectedAppleStep6(req,s,fetchImpl,now);
 if(!auth||!current()||auth.token!==untrusted.token||auth.run!==untrusted.run||auth.event!==untrusted.event||auth.expires!==untrusted.expires||!remoteStep6WireMatches(wire,auth,s,key))return null;
 return Object.freeze({cfg:s,auth,body:wire.body});
 }catch{return null;}
}
export function workerConfig(env){
 const s=settings(env);
 if(!s||env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF!==PROJECT||!productionReadinessKey(env.NEXT_PUBLIC_SUPABASE_URL,PROJECT,env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY)||!/^dpl_[A-Za-z0-9]+$/.test(env.ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID??"")||!!env.APPLE_AUTHORIZATION_VAULT_KEY||!!env.ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY||!!env.APPLE_SIGN_IN_PRIVATE_KEY||!!env.ACCOUNT_DELETION_APPLE_PRIVATE_KEY||env.GITHUB_ACTIONS!=="true"||env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=="refs/heads/main"||
 !["workflow_dispatch","schedule"].includes(env.GITHUB_EVENT_NAME)||env.GITHUB_RUN_ATTEMPT!=="1"||env.GITHUB_ACTOR!=="jacoriejay-afk"||env.GITHUB_TRIGGERING_ACTOR!=="jacoriejay-afk"||
 env.GITHUB_WORKFLOW_REF!==REPO+"/"+WORKFLOW+"@refs/heads/main"||env.GITHUB_SHA!==s.revision||!RUN.test(env.GITHUB_RUN_ID??"")||typeof env.ACTIONS_ID_TOKEN_REQUEST_TOKEN!=="string"||!env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)return null;
 return Object.freeze({...s,deploymentId:env.ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID});
}
export function createRemoteAppleStep6(env,fetchImpl=fetch){
 if(!workerConfig(env))return null;
 async function send(b,admin,guard){
 const s=workerConfig(env),key=env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY;if(!s||(b.action==="revoke"&&!s.effects))bad();
 const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL??"");if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!(u.hostname==="token.actions.githubusercontent.com"||u.hostname.endsWith(".actions.githubusercontent.com")))bad();
 u.searchParams.set("audience",ORIGIN+APPLE_STEP6_PATH);
 const j=await getJson(u.href,fetchImpl,{Authorization:"Bearer "+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,Accept:"application/json"});
 const token=j?.value,p=typeof token==="string"?claims(token,s,Date.now()):null;if(!p||p.run!==env.GITHUB_RUN_ID||p.event!==env.GITHUB_EVENT_NAME)bad();
 const body={...b,keyProof:remoteAppleStep6Proof(key,token,s,p.run,b)};
 const current=()=>{const c=workerConfig(env);if(!c||c.revision!==s.revision||c.deployment!==s.deployment||c.deploymentId!==s.deploymentId||c.effects!==s.effects||env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY!==key||env.GITHUB_RUN_ID!==p.run||env.GITHUB_EVENT_NAME!==p.event||Date.now()>=p.expires)bad();};
 current();let args;
 if(b.action==="revoke"){
 await guard();current();args={p_request:b.requestId,p_owner:b.ownerId,p_fence:b.fence,p_policy:b.policyVersion,p_hash:step6Hash(token,b)};
 const registered=await admin.rpc("account_deletion_apple_step6_transport",{...args,p_action:"reserve"});if(registered.error||registered.data!==true)bad();current();await guard();current();
 }
 const r=await fetchImpl(ORIGIN+APPLE_STEP6_PATH,{method:"POST",headers:{[APPLE_STEP6_HEADER]:token,"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(120000)});
 if(r.url!==ORIGIN+APPLE_STEP6_PATH)bad();const result=await readJson(r,2048);current();
 if(b.action==="preflight"){if(!exact(result,["ready"])||result.ready!==true)bad();return true;}
 if(!exact(result,["confirmed","receipt"])||result.confirmed!==true||result.receipt!=="apple_revocations_verified")bad();
 await guard();current();const checked=await admin.rpc("account_deletion_apple_step6_transport",{...args,p_action:"verify"});if(checked.error||checked.data!==true)bad();current();await guard();current();
 return {confirmed:true,receipt:"apple_revocations_verified"};
 }
 return {preflight:()=>send({action:"preflight"}),execute:(admin,lease,guard)=>{const b=parseAppleStep6Body({action:"revoke",requestId:lease.requestId,ownerId:lease.ownerId,fence:lease.fence,policyVersion:lease.policyVersion});if(!b)bad();return send(b,admin,guard);}};
}

/** Manual no-effect canonical preflight. No scheduler, lease, provider or vault duplicate. */
export async function checkAppleStep6ProductionRemotePreflightOnce(env,fetchImpl=fetch){
 const s=workerConfig(env);
 if(!s||s.effects||env.ACCOUNT_DELETION_APPLE_REMOTE_PREFLIGHT_TARGET!=="apple-step6-production-remote-preflight"||env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.ACCOUNT_DELETION_APPLE_REMOTE_PREFLIGHT_RUN_ID!==env.GITHUB_RUN_ID||!!env.APPLE_SIGN_IN_PRIVATE_KEY||!!env.ACCOUNT_DELETION_APPLE_PRIVATE_KEY||env.ACCOUNT_DELETION_WORKER_ENABLED==="true"||env.ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED==="true")bad();
 const remote=createRemoteAppleStep6(env,fetchImpl);if(!remote||!await remote.preflight())bad();return Object.freeze({ready:true,transportReady:true});
}

/** Readiness-only production credential check. Separate, mutually exclusive gate;
 * never creates a lease, reserves a transport proof, invokes Apple, or checkpoints. */
const READINESS_ACTION="credential-readiness",READINESS_TARGET="apple-step6-production-readiness";
const PRODUCTION_DB="https://"+PROJECT+".supabase.co";
const READINESS_VERCEL_PROJECT_ID="prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s",READINESS_VERCEL_PROJECT_NAME="hoopcheck";
export function productionReadinessKey(origin,ref,key){
 if(origin!==PRODUCTION_DB||ref!==PROJECT||typeof key!=="string"||key.length>8192)return false;
 const bytes=[];
 try{
  const parts=key.split(".");if(parts.length!==3||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))return false;
  for(const p of parts)bytes.push(Buffer.from(p,"base64url"));
  if(!bytes.every((b,i)=>b.toString("base64url")===parts[i])||bytes[2].length!==32)return false;
  const h=JSON.parse(bytes[0].toString("utf8")),c=JSON.parse(bytes[1].toString("utf8"));
  return record(h)&&h.alg==="HS256"&&h.typ==="JWT"&&record(c)&&c.iss==="supabase"&&c.ref===PROJECT&&c.role==="service_role";
 }catch{return false;}finally{for(const b of bytes)b.fill(0);}
}
function readinessSettings(env){
 if(env.ACCOUNT_DELETION_APPLE_READINESS_ENABLED!=="true"||env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED==="true"||
 !RUN.test(env.ACCOUNT_DELETION_APPLE_READINESS_RUN_ID??"")||!SHA.test(env.ACCOUNT_DELETION_APPLE_READINESS_WORKER_SHA??"")||
 !SHA.test(env.ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_SHA??"")||
 env.ACCOUNT_DELETION_APPLE_READINESS_PROJECT_ID!==READINESS_VERCEL_PROJECT_ID||env.ACCOUNT_DELETION_APPLE_READINESS_PROJECT_NAME!==READINESS_VERCEL_PROJECT_NAME)return null;
 return Object.freeze({revision:env.ACCOUNT_DELETION_APPLE_READINESS_WORKER_SHA,deployment:env.ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_SHA,readinessRun:env.ACCOUNT_DELETION_APPLE_READINESS_RUN_ID,projectId:READINESS_VERCEL_PROJECT_ID,projectName:READINESS_VERCEL_PROJECT_NAME});
}
function validReadinessOrigin(origin,projectName){
 // Exact provider-generated unique deployment hostname in the existing team.
 // The worker independently pins the actual full URL after deployment;
 // domain aliases (including hoopcheck.online) never pass this readiness lane.
 try{
  if(typeof origin!=="string"||origin.length>128)return false;
  const u=new URL(origin);
  return u.origin===origin&&u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname==="/"&&
   projectName===READINESS_VERCEL_PROJECT_NAME&&/^hoopcheck-[a-z0-9]{9}-hoopcheck[.]vercel[.]app$/.test(u.hostname);
 }catch{return false;}
}
function canonicalVaultKey(key){
 if(typeof key!=="string"||!/^[A-Za-z0-9+/]{43}=$/.test(key))return false;
 const b=Buffer.from(key,"base64");try{return b.length===32&&b.toString("base64")===key;}finally{b.fill(0);}
}
function readinessServerConfig(env){
 const s=readinessSettings(env);
 if(!s||env.VERCEL!=="1"||env.VERCEL_ENV!=="production"||env.VERCEL_TARGET_ENV!=="production"||
 env.VERCEL_GIT_COMMIT_SHA!==s.deployment||!/^dpl_[A-Za-z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID??"")||
 env.VERCEL_PROJECT_ID!==s.projectId||env.VERCEL_PROJECT_NAME!==s.projectName||!validReadinessOrigin("https://"+env.VERCEL_URL,s.projectName)||
 !productionReadinessKey(env.NEXT_PUBLIC_SUPABASE_URL,PROJECT,env.SUPABASE_SERVICE_ROLE_KEY)||
 !canonicalVaultKey(env.APPLE_AUTHORIZATION_VAULT_KEY))return null;
 // Provider-generated ID is immutable and unknown until the deployment exists.
 // The worker independently pins it after readback; mismatched HMAC holds.
 return Object.freeze({...s,deploymentId:env.VERCEL_DEPLOYMENT_ID,origin:"https://"+env.VERCEL_URL});
}
function readinessWorkerConfig(env){
 const s=readinessSettings(env);
 if(!s||!/^dpl_[A-Za-z0-9]+$/.test(env.ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_ID??"")||!validReadinessOrigin(env.ACCOUNT_DELETION_APPLE_READINESS_ORIGIN,s.projectName)||env.ACCOUNT_DELETION_APPLE_READINESS_TARGET!==READINESS_TARGET||env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF!==PROJECT||
 !productionReadinessKey(env.NEXT_PUBLIC_SUPABASE_URL,PROJECT,env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY)||
 env.GITHUB_ACTIONS!=="true"||env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="workflow_dispatch"||
 env.GITHUB_RUN_ATTEMPT!=="1"||env.GITHUB_ACTOR!=="jacoriejay-afk"||env.GITHUB_TRIGGERING_ACTOR!=="jacoriejay-afk"||
 env.GITHUB_WORKFLOW_REF!==REPO+"/"+WORKFLOW+"@refs/heads/main"||env.GITHUB_SHA!==s.revision||env.GITHUB_RUN_ID!==s.readinessRun||
 typeof env.ACTIONS_ID_TOKEN_REQUEST_TOKEN!=="string"||!env.ACTIONS_ID_TOKEN_REQUEST_TOKEN||
 !!env.APPLE_AUTHORIZATION_VAULT_KEY||!!env.ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY||!!env.APPLE_SIGN_IN_PRIVATE_KEY||!!env.ACCOUNT_DELETION_APPLE_PRIVATE_KEY)return null;
 return Object.freeze({...s,deploymentId:env.ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_ID,origin:env.ACCOUNT_DELETION_APPLE_READINESS_ORIGIN});
}
export function productionReadinessProof(key,token,s){
 return createHmac("sha256",key).update(JSON.stringify(["hoopcheck/apple-step6-production-credential-readiness/v2",PROJECT,s.projectId,s.projectName,s.origin,APPLE_STEP6_PATH,READINESS_ACTION,s.readinessRun,s.revision,s.deployment,s.deploymentId,sha(token)])).digest("hex");
}
function readinessProofMatches(key,token,s,b){
 if(!exact(b,["action","keyProof"])||b.action!==READINESS_ACTION||typeof b.keyProof!=="string"||! /^[a-f0-9]{64}$/.test(b.keyProof))return false;
 const actual=Buffer.from(productionReadinessProof(key,token,s),"hex"),provided=Buffer.from(b.keyProof,"hex");
 try{return timingSafeEqual(actual,provided);}finally{actual.fill(0);provided.fill(0);}
}
const readinessReply=(b,status=200)=>Response.json(b,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
export async function handleAppleStep6ProductionReadiness(request,env,fetchImpl=fetch,now=Date.now){
 try{
 const s=readinessServerConfig(env),key=env.SUPABASE_SERVICE_ROLE_KEY;if(!s||request.signal.aborted)return readinessReply({error:"held"},403);
 const auth=await verifyProtectedAppleStep6(request,s,fetchImpl,now);if(!auth||request.signal.aborted||now()>=auth.expires)return readinessReply({error:"held"},403);
 if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return readinessReply({error:"held"},403);
 const b=await readJson(new Response(request.body),4096);
 if(!readinessProofMatches(key,auth.token,s,b))return readinessReply({error:"held"},403);
 const current=()=>{const c=readinessServerConfig(env);return !!c&&c.revision===s.revision&&c.deployment===s.deployment&&c.deploymentId===s.deploymentId&&c.readinessRun===s.readinessRun&&c.projectId===s.projectId&&c.projectName===s.projectName&&c.origin===s.origin&&env.SUPABASE_SERVICE_ROLE_KEY===key&&!request.signal.aborted&&now()<auth.expires;};
 if(!current())return readinessReply({error:"held"},403);
 // The exact existing read-only RPC proves the service-key signature on the
 // canonical Project and refuses catalog drift. No caller row/lease fields.
 const url=PRODUCTION_DB+"/rest/v1/rpc/account_deletion_apple_step6_transport";
 const r=await fetchImpl(url,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_request:null,p_owner:null,p_fence:null,p_policy:null,p_hash:null,p_action:"ready"}),redirect:"error",cache:"no-store",signal:AbortSignal.any([request.signal,AbortSignal.timeout(15000)])});
 if(r.url!==url||await readJson(r,2048)!==true||!current())return readinessReply({error:"held"},403);
 return readinessReply({ready:true,vaultKeyFormat:true,transportReady:true});
 }catch{return readinessReply({error:"held"},403);}
}
export async function checkAppleStep6ProductionReadinessOnce(env,fetchImpl=fetch,now=Date.now){
 const s=readinessWorkerConfig(env);if(!s)bad();
 const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL??"");if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!(u.hostname==="token.actions.githubusercontent.com"||u.hostname.endsWith(".actions.githubusercontent.com")))bad();
 const endpoint=s.origin+APPLE_STEP6_PATH;
 u.searchParams.set("audience",endpoint);
 const j=await getJson(u.href,fetchImpl,{Authorization:"Bearer "+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,Accept:"application/json"});
 const token=j?.value,p=typeof token==="string"?claims(token,s,now()):null;if(!p||p.event!=="workflow_dispatch"||p.run!==s.readinessRun)bad();
 const body={action:READINESS_ACTION,keyProof:productionReadinessProof(env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY,token,s)};
 const r=await fetchImpl(endpoint,{method:"POST",headers:{[APPLE_STEP6_HEADER]:token,"x-vercel-trusted-oidc-idp-token":token,"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(45000)});
 if(r.url!==endpoint||now()>=p.expires)bad();
 const b=await readJson(r,2048);
 if(!exact(b,["ready","vaultKeyFormat","transportReady"])||b.ready!==true||b.vaultKeyFormat!==true||b.transportReady!==true)bad();
 return Object.freeze({ready:true,vaultKeyFormat:true,transportReady:true});
}

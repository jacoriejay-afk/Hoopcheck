// Isolated qualification-only verifier, derived from reviewed main production 7051bade.
// No production route or provider. Fixed isolated identity and immutable server-generated deployment URL.
import {createHash,createHmac,timingSafeEqual,createPublicKey,verify} from "node:crypto";
import {APPLE_STEP6_PATH,APPLE_STEP6_HEADER,classifyAppleStep6} from "../../lib/server/apple-step6-machine-header.mjs";
import {isolatedWorkerBindingMatches} from "../../lib/server/isolated-worker-project.mjs";
export const PROJECT="oibsppyngtbfaitlxlvl", POLICY="hoopcheck-deletion-v1-owner-approved", PROJECT_ID="prj_InNcdj5WMBqXhO0kXEPFvA2npOEk";
const ISS="https://token.actions.githubusercontent.com",REPO="jacoriejay-afk/Hoopcheck",REPO_ID=1398296057,OWNER=336123767;
const WORKFLOW=".github/workflows/account-deletion-private-worker.yml",ENV="hoopcheck-privacy-isolated",EID=30864089267;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,RUN=/^[1-9][0-9]{0,19}$/,HEX=/^[a-f0-9]{64}$/;
const sha=x=>createHash("sha256").update(x).digest("hex"),record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export const exact=(x,keys)=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const bad=()=>{throw Error("Apple Step6 qualification held");};
export const validOrigin=x=>typeof x==="string"&&/^https:\/\/hoopcheck-apple-sandbox-[a-z0-9]{9}-hoopcheck\.vercel\.app$/.test(x);
export const validDeployment=x=>typeof x==="string"&&/^dpl_[A-Za-z0-9]+$/.test(x);
export function parseAppleStep6Body(b){
 if(!exact(b,["action","requestId","ownerId","fence","policyVersion","keyProof"])||!["qualify","qualification-preflight"].includes(b.action)||![b.requestId,b.ownerId,b.fence].every(x=>typeof x==="string"&&UUID.test(x))||b.policyVersion!==POLICY||typeof b.keyProof!=="string"||!HEX.test(b.keyProof))return null;
 return Object.freeze({...b});
}
export function scopedBody(b,p){return !!b&&b.requestId===p.requestId&&b.ownerId===p.ownerId&&b.fence===p.fence;}
// The two isolated hosts prove possession of the same existing Test key only
// inside this exact OIDC-authenticated request. No stable key digest or raw key is sent.
function challenge(token,b,s,domain){
 if(typeof token!=="string"||!token||token.length>12000||!validOrigin(s.origin)||!validDeployment(s.deploymentId)||!RUN.test(s.runId)||!SHA.test(s.revision)||!["qualify","qualification-preflight"].includes(b.action))bad();
 return JSON.stringify([domain,PROJECT,s.origin,s.deploymentId,s.runId,s.revision,b.action,b.requestId,b.ownerId,b.fence,b.policyVersion,sha(token)]);
}
export function keyProof(key,token,b,s){
 if(!testServiceRoleKey("https://"+PROJECT+".supabase.co",PROJECT,key))bad();
 return createHmac("sha256",key).update(challenge(token,b,s,"hoopcheck/apple-step6-isolated-key-proof/v1")).digest("hex");
}
export function matchesKeyProof(key,token,b,s){
 try{
 if(typeof b?.keyProof!=="string"||!HEX.test(b.keyProof))return false;
 const actual=Buffer.from(keyProof(key,token,b,s),"hex"),provided=Buffer.from(b.keyProof,"hex");
 try{return timingSafeEqual(actual,provided);}finally{actual.fill(0);provided.fill(0);}
 }catch{return false;}
}
export function qualificationHash(token,b,s){
 if(!parseAppleStep6Body(b)||b.action!=="qualify")bad();
 return sha(JSON.stringify([challenge(token,b,s,"hoopcheck/apple-step6-isolated-qualification/v2"),b.keyProof]));
}
// Defense before any outbound request: recognize only canonical legacy Test
// service-role JWTs. This is a provenance preflight, not signature trust;
// the exact Test Supabase RPC independently verifies the actual signature.
export function testServiceRoleKey(origin,ref,key){
 if(!isolatedWorkerBindingMatches(origin,ref,key))return false;
 try{
 const parts=key.split("."),bytes=parts.map(p=>Buffer.from(p,"base64url"));
 try{
 if(!bytes.every((b,i)=>b.toString("base64url")===parts[i])||bytes[2].length!==32)return false;
 const header=JSON.parse(bytes[0].toString("utf8")),claims=JSON.parse(bytes[1].toString("utf8"));
 return record(header)&&header.alg==="HS256"&&header.typ==="JWT"&&record(claims)&&claims.iss==="supabase"&&claims.ref===PROJECT&&claims.role==="service_role";
 }finally{for(const b of bytes)b.fill(0);}
 }catch{return false;}
}
export function validPermit(p){return exact(p,["revision","runId","requestId","ownerId","fence","target"])&&SHA.test(p.revision)&&RUN.test(p.runId)&&[p.requestId,p.ownerId].every(x=>typeof x==="string"&&UUID.test(x))&&typeof p.fence==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(p.fence)&&p.target==="apple-step6-qualification";}
// Finite, non-secret failure codes for this standalone qualification only.
// Configuration gates are unchanged; the first failed predicate is classified.
const serverDiagnostic=code=>console.warn("Apple Step6 qualification diagnostic: "+code);
function safeDiagnostic(report,code){try{report(code);}catch{/* logging never changes admission */}}
function serverConfigRejection(env,p){
 if(!validPermit(p))return "server_permit";
 if(env.VERCEL!=="1")return "server_runtime";
 if(env.VERCEL_ENV!=="preview")return "server_environment";
 if(env.VERCEL_TARGET_ENV!==p.target)return "server_target";
 if(env.VERCEL_PROJECT_ID!==PROJECT_ID||env.VERCEL_PROJECT_NAME!=="hoopcheck-apple-sandbox")return "server_project";
 if(env.VERCEL_GIT_COMMIT_SHA&&env.VERCEL_GIT_COMMIT_SHA!==p.revision)return "server_revision";
 if(!validDeployment(env.VERCEL_DEPLOYMENT_ID))return "server_deployment";
 if(!validOrigin("https://"+env.VERCEL_URL))return "server_origin";
 if(env.NEXT_PUBLIC_SUPABASE_URL!=="https://"+PROJECT+".supabase.co")return "server_test_project_url";
 if(typeof env.SUPABASE_SERVICE_ROLE_KEY!=="string"||!env.SUPABASE_SERVICE_ROLE_KEY)return "server_test_key_missing";
 if(env.SUPABASE_SERVICE_ROLE_KEY.startsWith("sb_secret_"))return "server_test_key_opaque";
 if(!testServiceRoleKey(env.NEXT_PUBLIC_SUPABASE_URL,PROJECT,env.SUPABASE_SERVICE_ROLE_KEY))return "server_test_legacy_key_invalid";
 if(Object.keys(env).some(k=>/^(?:APPLE_|ACCOUNT_DELETION_APPLE_|EXPO_PUBLIC_APPLE_|NEXT_PUBLIC_APPLE_)/.test(k)&&Boolean(env[k])))return "server_provider_env";
 if(env.VERCEL_AUTOMATION_BYPASS_SECRET)return "server_automation_bypass";
 return null;
}
export function serverConfig(env,p){
 if(serverConfigRejection(env,p))return null;
 return Object.freeze({...p,origin:"https://"+env.VERCEL_URL,deploymentId:env.VERCEL_DEPLOYMENT_ID});
}
function decode(s){if(!/^[A-Za-z0-9_-]+$/.test(s))bad();const b=Buffer.from(s,"base64url");if(b.toString("base64url")!==s)bad();return b;}
function claims(token,s,now){
 try{
 const [a,b,c,...extra]=token.split(".");if(extra.length||token.length>12000)return null;
 const h=JSON.parse(decode(a)),p=JSON.parse(decode(b)),signature=decode(c);
 if(!record(h)||!record(p)||h.alg!=="RS256"||typeof h.kid!=="string"||!h.kid||h.kid.length>256||signature.length<256||signature.length>1024||
 ["jku","x5u","jwk","x5c","crit"].some(k=>Object.hasOwn(h,k)))return null;
 const subjects=[`repo:${REPO}:environment:${ENV}`,`repo:jacoriejay-afk@${OWNER}/Hoopcheck@${REPO_ID}:environment:${ENV}`];
 if(p.iss!==ISS||p.aud!==s.origin+APPLE_STEP6_PATH||!subjects.includes(p.sub)||p.repository!==REPO||p.repository_owner!=="jacoriejay-afk"||p.repository_id!==String(REPO_ID)||p.repository_owner_id!==String(OWNER)||p.environment!==ENV||
 p.ref!=="refs/heads/main"||p.ref_type!=="branch"||p.event_name!=="workflow_dispatch"||p.runner_environment!=="github-hosted"||p.actor!=="jacoriejay-afk"||p.actor_id!==String(OWNER)||
 p.run_attempt!=="1"||p.run_id!==s.runId||p.workflow_ref!==REPO+"/"+WORKFLOW+"@refs/heads/main"||p.workflow_sha!==s.revision||p.sha!==s.revision||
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
export async function verifyQualification(request,env,permit,fetchImpl=fetch,now=Date.now,report=serverDiagnostic){
 let stage="server_config";
 // Exact materialized permits only; a default-dark template stays silent.
 // The actual HTTP denial remains identical and never exposes stage details.
 const deny=code=>{if(validPermit(permit))safeDiagnostic(report,code);return null;};
 try{
 const s=serverConfig(env,permit);if(!s)return deny(serverConfigRejection(env,permit)??"server_config");
 if(request.url!==s.origin+APPLE_STEP6_PATH)return deny("server_request_url");
 const mode=classifyAppleStep6(request,APPLE_STEP6_PATH);
 if(mode.state!=="candidate")return deny(mode.state==="absent"?"server_machine_header_absent":"server_machine_header_rejected");
 // Trusted Sources checks this transport header at ingress, but the
 // platform may consume it before invoking the function. It is NOT the app
 // credential. If forwarded it must match; if absent, the distinct machine
 // JWT still has to pass every independent check below and the handler HMAC.
 const trusted=request.headers.get("x-vercel-trusted-oidc-idp-token");
 if(trusted!==null&&trusted!==mode.token)return deny("server_trusted_header_mismatch");
 const p=claims(mode.token,s,now());if(!p)return deny("server_claims");
 stage="server_jwks";
 const keys=await getJson(ISS+"/.well-known/jwks",fetchImpl);if(!Array.isArray(keys?.keys)||keys.keys.length>16)return deny(stage);
 const ks=keys.keys.filter(k=>k?.kid===p.kid);if(ks.length!==1||ks[0].kty!=="RSA"||(ks[0].use&&ks[0].use!=="sig")||(ks[0].alg&&ks[0].alg!=="RS256"))return deny(stage);
 stage="server_signature";
 const pub=createPublicKey({key:ks[0],format:"jwk"});if(pub.asymmetricKeyType!=="rsa"||!verify("RSA-SHA256",p.input,pub,p.signature))return deny(stage);
 stage="server_protected_review";
 const api="https://api.github.com/repos/"+REPO,ep=api+"/environments/"+ENV,rp=api+"/actions/runs/"+p.run;
 const [e,branches,r,reviews,jobs]=await Promise.all([getJson(ep,fetchImpl),getJson(ep+"/deployment-branch-policies",fetchImpl),getJson(rp,fetchImpl),getJson(rp+"/approvals",fetchImpl),getJson(rp+"/jobs?filter=latest&per_page=2",fetchImpl)]);
 const rr=e?.protection_rules?.filter(x=>x.type==="required_reviewers"),a=Array.isArray(reviews)&&reviews.length===1?reviews[0]:null,j=jobs?.total_count===1&&jobs.jobs?.length===1?jobs.jobs[0]:null;
 if(!(e?.id===EID&&e.name===ENV&&e.can_admins_bypass===false&&e.deployment_branch_policy?.custom_branch_policies===true&&e.deployment_branch_policy?.protected_branches===false&&e.protection_rules?.filter(x=>x.type==="branch_policy").length===1&&rr?.length===1&&rr[0].prevent_self_review===false&&rr[0].reviewers?.length===1&&rr[0].reviewers[0].type==="User"&&rr[0].reviewers[0].reviewer?.id===OWNER&&
 branches?.total_count===1&&branches.branch_policies?.length===1&&branches.branch_policies[0].name==="main"&&branches.branch_policies[0].type==="branch"&&
 String(r?.id)===p.run&&r.run_attempt===1&&r.status==="in_progress"&&r.event===p.event&&[WORKFLOW,WORKFLOW+"@main",WORKFLOW+"@refs/heads/main"].includes(r.path)&&r.head_sha===s.revision&&r.head_branch==="main"&&r.repository?.id===REPO_ID&&r.repository?.owner?.id===OWNER&&r.head_repository?.id===REPO_ID&&r.head_repository?.owner?.id===OWNER&&r.actor?.type==="User"&&r.actor?.id===OWNER&&r.triggering_actor?.type==="User"&&r.triggering_actor?.id===OWNER&&
 a?.state==="approved"&&a.user?.type==="User"&&a.user.id===OWNER&&a.environments?.length===1&&a.environments[0].id===EID&&a.environments[0].name===ENV&&j?.name==="deletion"&&j.status==="in_progress"&&j.head_sha===s.revision&&String(j.run_id)===p.run&&now()<p.expires))return deny(stage);
 if(trusted===null)safeDiagnostic(report,"server_trusted_header_absent_app_auth_verified");
 return Object.freeze({token:mode.token,expires:p.expires});
 }catch{return deny(stage)}
}
export async function readQualificationBody(req){
 try{if(req.headers.get("content-type")?.split(";")[0]!=="application/json")return null;return parseAppleStep6Body(await readJson(new Response(req.body),4096));}catch{return null;}
}

// Runner uses the same OIDC request and claim parsing without keeping any static bearer.
export function workerTokenStillValid(token,p,origin){return !!claims(token,{...p,origin},Date.now());}
export async function workerToken(env,p,origin,fetchImpl=fetch){
 if(!validPermit(p)||!validOrigin(origin)||env.GITHUB_ACTIONS!=="true"||env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.GITHUB_RUN_ATTEMPT!=="1"||env.GITHUB_ACTOR!=="jacoriejay-afk"||env.GITHUB_TRIGGERING_ACTOR!=="jacoriejay-afk"||env.GITHUB_WORKFLOW_REF!==REPO+"/"+WORKFLOW+"@refs/heads/main"||env.GITHUB_SHA!==p.revision||env.GITHUB_RUN_ID!==p.runId||typeof env.ACTIONS_ID_TOKEN_REQUEST_TOKEN!=="string"||!env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)bad();
 const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL??"");if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!(u.hostname==="token.actions.githubusercontent.com"||u.hostname.endsWith(".actions.githubusercontent.com")))bad();
 u.searchParams.set("audience",origin+APPLE_STEP6_PATH);
 const j=await getJson(u.href,fetchImpl,{Authorization:"Bearer "+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,Accept:"application/json"});
 const token=j?.value;if(typeof token!=="string"||!claims(token,{...p,origin},Date.now()))bad();
 return token;
}
export async function rpcTrue(key,args,action,fetchImpl=fetch){
 if(!testServiceRoleKey("https://"+PROJECT+".supabase.co",PROJECT,key)||!["consume","verify"].includes(action))bad();
 const url="https://"+PROJECT+".supabase.co/rest/v1/rpc/account_deletion_apple_step6_transport";
 const r=await fetchImpl(url,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({...args,p_action:action}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
 if(r.url!==url||await readJson(r,256)!==true)bad();
 return true;
}
// Fixed Test-only exact armed permit. The worker never uses the ordinary
// deletion selector and never starts the five-minute lease until preflight.
export function qualificationClaimArgs(token,b,s){
 if(!parseAppleStep6Body(b)||b.action!=="qualify"||!scopedBody(b,s)||s.target!=="apple-step6-qualification")bad();
 return {p_request:b.requestId,p_owner:b.ownerId,p_fence:b.fence,p_policy:b.policyVersion,p_hash:qualificationHash(token,b,s),p_run_id:s.runId,p_revision:s.revision,p_origin:s.origin,p_deployment_id:s.deploymentId,p_target:s.target};
}
export async function qualificationClaimRpc(key,args,action,fetchImpl=fetch){
 if(!testServiceRoleKey("https://"+PROJECT+".supabase.co",PROJECT,key)||!["ready","claim_and_reserve"].includes(action)||!exact(args,["p_request","p_owner","p_fence","p_policy","p_hash","p_run_id","p_revision","p_origin","p_deployment_id","p_target"]))bad();
 const url="https://"+PROJECT+".supabase.co/rest/v1/rpc/claim_exact_apple_step6_qualification";
 const r=await fetchImpl(url,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({...args,p_action:action}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
 if(r.url!==url||await readJson(r,256)!==true)bad();
 return true;
}
export async function qualificationResult(response){return readJson(response,2048);}

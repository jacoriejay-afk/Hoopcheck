// Review only: separate named Test-only Edge handlers, no deploy or config mutation.
// No client-supplied email, UID for mutation, service key, RPC name or arbitrary provider operation.
import * as jose from "npm:jose@6.1.3";
import {createClient} from "npm:@supabase/supabase-js@2.76.1";
const PROJECT="oibsppyngtbfaitlxlvl", ORIGIN="https://"+PROJECT+".supabase.co";
const OWNER=336123767, REPO=1398296057, REPO_NAME="jacoriejay-afk/Hoopcheck";
const ISS="https://token.actions.githubusercontent.com", JWKS=ISS+"/.well-known/jwks";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{40}$/, RUN=/^\d{1,24}$/, PROOF=/^[0-9a-f]{64}$/;
const PASS=/^[A-Za-z0-9_-]{43}Aa1!$/;
const SLOTS=["viewer","mens","womens","unknown","recruiter"];
export const OWNER_SCOPE=Object.freeze({kind:"owner",slug:"hc-owner-ops-oidc-once",env:"hoopcheck-owner-ops-isolated-once",eid:31927340379,workflow:".github/workflows/owner-ops-signed-test.yml",job:"owner-test",rpc:"hc_owner_ops_qa_step"});
export const MARKET_SCOPE=Object.freeze({kind:"market",slug:"hc-market-division-oidc-once",env:"hoopcheck-market-division-isolated-once",eid:31927514934,workflow:".github/workflows/market-division-signed-test.yml",job:"market-test",rpc:"hc_market_qa_step"});
const must=v=>{if(!v)throw Error("held")};
const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const exactKeys=(obj,keys)=>record(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const audience=s=>ORIGIN+"/functions/v1/"+s.slug;
// The provider's gateway strips /functions/v1 before routing to the Edge handler.
// The internal request authority is a runtime transport detail, not an authentication claim.
// Only the exact function root is admitted; external canonical audience and managed project checks below remain unchanged.
function routeMatches(s,url){
 if(url===audience(s))return true;
 try{
 const u=new URL(url);
 return (u.protocol==="https:"||u.protocol==="http:")&&!u.username&&!u.password&&!u.search&&!u.hash&&
 url===u.origin+"/"+s.slug;
 }catch{return false}
}
const jsonMediaType=value=>typeof value==="string"&&/^application\/json(?:;\s*charset\s*=\s*utf-8)?$/i.test(value);
const validBody=b=>record(b)&&UUID.test(b.permit)&&RUN.test(b.run)&&SHA.test(b.revision)&&PROOF.test(b.proof)&&typeof b.action==="string";
export function binds(c,s,b,now){
 if(!record(c)||!validBody(b)||!Number.isInteger(now))return false;
 const subjects=[`repo:${REPO_NAME}:environment:${s.env}`,`repo:jacoriejay-afk@${OWNER}/Hoopcheck@${REPO}:environment:${s.env}`];
 return c.iss===ISS&&c.aud===audience(s)&&subjects.includes(c.sub)&&
 c.repository===REPO_NAME&&c.repository_owner==="jacoriejay-afk"&&c.repository_id===String(REPO)&&c.repository_owner_id===String(OWNER)&&
 c.environment===s.env&&c.ref==="refs/heads/main"&&c.ref_type==="branch"&&c.event_name==="workflow_dispatch"&&c.runner_environment==="github-hosted"&&
 c.actor==="jacoriejay-afk"&&c.actor_id===String(OWNER)&&c.run_id===b.run&&c.run_attempt==="1"&&
 c.workflow_ref===REPO_NAME+"/"+s.workflow+"@refs/heads/main"&&c.workflow_sha===b.revision&&c.sha===b.revision&&
 (c.job_workflow_ref===undefined||c.job_workflow_ref===c.workflow_ref)&&(c.job_workflow_sha===undefined||c.job_workflow_sha===b.revision)&&
 typeof c.jti==="string"&&c.jti.length>0&&c.jti.length<=128&&
 [c.iat,c.nbf,c.exp].every(Number.isInteger)&&c.iat<=now&&c.nbf<=now&&c.exp>now+5&&
 now-c.iat<=125&&c.exp-c.iat<=600&&c.nbf>=c.iat-600;
}
const headerOk=h=>record(h)&&h.alg==="RS256"&&typeof h.kid==="string"&&h.kid.length>0&&h.kid.length<=256&&["jku","x5u","jwk","x5c","crit"].every(k=>!Object.hasOwn(h,k));
const timeoutFetch=(input,init={})=>fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.any([...(init.signal?[init.signal]:[]),AbortSignal.timeout(9000)])});
async function readJson(resp,max=65536){
 must(resp.ok&&!resp.redirected&&resp.body);
 const len=resp.headers.get("content-length");must(len===null||(/^\d{1,8}$/.test(len)&&Number(len)<=max));
 const reader=resp.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error("held")}chunks.push(value);}}finally{reader.releaseLock()}
 const data=new Uint8Array(size);let p=0;for(const chunk of chunks){data.set(chunk,p);p+=chunk.length}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(data));
}
async function verifyToken(req,s,b,mark){
 mark("token_shape");
 const token=(req.headers.get("authorization")||"").match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
 must(token&&token.length<=10000);
 mark("token_precheck");const now=Math.floor(Date.now()/1000),h=jose.decodeProtectedHeader(token);
 must(headerOk(h)&&binds(jose.decodeJwt(token),s,b,now));
 mark("token_jwks");const keys=await readJson(await timeoutFetch(JWKS));
 must(Array.isArray(keys.keys)&&keys.keys.length>0&&keys.keys.length<=16&&keys.keys.filter(k=>k?.kid===h.kid).length===1&&keys.keys.some(k=>k?.kid===h.kid&&k.kty==="RSA"&&(!k.use||k.use==="sig")&&(!k.alg||k.alg==="RS256")));
 mark("token_signature");const verified=await jose.jwtVerify(token,jose.createLocalJWKSet(keys),{issuer:ISS,audience:audience(s),algorithms:["RS256"],maxTokenAge:125,clockTolerance:0,requiredClaims:["iss","aud","iat","nbf","exp","sub","jti","run_id","run_attempt","workflow_sha","environment","repository_id"]});
 mark("token_verified_claims");must(headerOk(verified.protectedHeader)&&binds(verified.payload,s,b,Math.floor(Date.now()/1000)));
}
async function githubReview(s,b){
 const base="https://api.github.com/repos/"+REPO_NAME,env=base+"/environments/"+s.env,run=base+"/actions/runs/"+b.run;
 const get=async path=>readJson(await timeoutFetch(path,{headers:{"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}}),131072);
 const [e,branches,r,reviews,jobs]=await Promise.all([get(env),get(env+"/deployment-branch-policies"),get(run),get(run+"/approvals"),get(run+"/jobs?filter=latest&per_page=2")]);
 const rr=e.protection_rules?.filter(x=>x.type==="required_reviewers"),a=Array.isArray(reviews)&&reviews.length===1?reviews[0]:null,j=jobs.total_count===1&&jobs.jobs?.length===1?jobs.jobs[0]:null;
 must(e.id===s.eid&&e.name===s.env&&e.can_admins_bypass===false&&e.deployment_branch_policy?.custom_branch_policies===true&&e.deployment_branch_policy?.protected_branches===false&&e.protection_rules?.filter(x=>x.type==="branch_policy").length===1&&rr?.length===1&&rr[0].reviewers?.length===1&&rr[0].reviewers[0].type==="User"&&rr[0].reviewers[0].reviewer?.id===OWNER&&
 branches.total_count===1&&branches.branch_policies?.length===1&&branches.branch_policies[0].name==="main"&&branches.branch_policies[0].type==="branch"&&
 String(r.id)===b.run&&r.run_attempt===1&&r.status==="in_progress"&&r.event==="workflow_dispatch"&&[s.workflow,s.workflow+"@main",s.workflow+"@refs/heads/main"].includes(r.path)&&r.head_sha===b.revision&&r.head_branch==="main"&&r.repository?.id===REPO&&r.repository?.owner?.id===OWNER&&r.head_repository?.id===REPO&&r.head_repository?.owner?.id===OWNER&&r.actor?.type==="User"&&r.actor?.id===OWNER&&r.triggering_actor?.type==="User"&&r.triggering_actor?.id===OWNER&&
 a?.state==="approved"&&a.user?.type==="User"&&a.user.id===OWNER&&a.environments?.length===1&&a.environments[0].id===s.eid&&a.environments[0].name===s.env&&
 j?.name===s.job&&j.status==="in_progress"&&j.head_sha===b.revision&&String(j.run_id)===b.run);
}
function managed(env){
 must(env("SUPABASE_URL")===ORIGIN&&new RegExp("^"+PROJECT+"_[0-9a-f-]{36}_[0-9]+$").test(env("DENO_DEPLOYMENT_ID")||""));
 const read=(n,re)=>{const raw=env(n);must(typeof raw==="string"&&raw.length<=16384);const v=JSON.parse(raw);must(record(v)&&Object.hasOwn(v,"default")&&typeof v.default==="string"&&re.test(v.default));return v.default};
 return {secret:read("SUPABASE_SECRET_KEYS",/^sb_secret_[A-Za-z0-9_-]{20,256}$/),publishable:read("SUPABASE_PUBLISHABLE_KEYS",/^sb_publishable_[A-Za-z0-9_-]{20,256}$/)};
}
const safe=r=>{must(r&&!r.error&&r.data!==null&&r.data!==undefined);return r.data};
const email=(s,b,slot)=>s.kind==="owner"?"owner-qa-"+b.permit+"@example.invalid":"market-qa-"+b.permit+"-"+slot+"@example.invalid";
const marker=b=>"hoopcheck-owner-ops-qa:"+b.permit;
function exactUser(u,s,b,slot,id){
 return record(u)&&UUID.test(u.id)&&(!id||u.id===id)&&u.email===email(s,b,slot)&&Boolean(u.email_confirmed_at)&&
 (s.kind==="owner"?u.app_metadata?.owner_qa_permit===b.permit&&u.app_metadata?.owner_qa_marker===marker(b):u.app_metadata?.market_qa_permit===b.permit&&u.app_metadata?.market_qa_slot===slot);
}
function receipt(r,s,b,state=null){
 must(record(r)&&r.run_id===b.run&&r.revision===b.revision&&(state===null||r.state===state)&&
 (s.kind==="owner"?r.permit_id===b.permit&&r.project_ref===PROJECT:r.permit===b.permit&&r.project===PROJECT));
 return r;
}
const deadline=(r,cleanup=false)=>must(Number.isFinite(Date.parse(r.expires_at))&&Date.parse(r.expires_at)+(cleanup?120000:0)>Date.now()+15000);
const stopped=(s,r)=>must(r.stopped===true&&(s.kind==="owner"?r.roles_removed===true&&r.controls_unchanged===true:r.config_dark===true&&r.entitlements_dark===true));
const marketActions=new Set(["seed","enable","private","blocked","expired","pro","free","fan","check_quota"]);
const BASE=["permit","run","revision","proof","action"];
function actionShape(s,b){
 const extra=b.action==="create"?(s.kind==="owner"?["password"]:["password","slot"]):b.action==="revoke"?(s.kind==="owner"?["token"]:["token","slot"]):[];
 return exactKeys(b,[...BASE,...extra])&&
 (["config","create","stop","revoke","retire"].includes(b.action)||s.kind==="market"&&(b.action==="claim"||marketActions.has(b.action)))&&
 (b.action!=="create"||PASS.test(b.password)&&(s.kind==="owner"||SLOTS.includes(b.slot)))&&
 (b.action!=="revoke"||typeof b.token==="string"&&b.token.length<=14000&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(b.token)&&(s.kind==="owner"||["viewer","recruiter"].includes(b.slot)));
}
export function handler(scope,{env=Deno.env.get}={}){
 must(scope===OWNER_SCOPE||scope===MARKET_SCOPE);
 return async req=>{
 let stage="route";const mark=value=>{stage=value};
 try{
 must(req.method==="POST"&&routeMatches(scope,req.url)&&jsonMediaType(req.headers.get("content-type"))&&req.body);
 stage="body";const b=await readJson(new Response(req.body,{status:200,headers:{"content-length":req.headers.get("content-length")||"0"}}),20000);
 must(validBody(b)&&actionShape(scope,b));await verifyToken(req,scope,b,mark);
 stage="review";
 if(b.action==="create"&&scope.kind==="owner"||b.action==="claim"&&scope.kind==="market")await githubReview(scope,b);
 stage="managed";const keys=managed(env);
 if(b.action==="config")return Response.json({publishable:keys.publishable},{headers:{"Cache-Control":"no-store"}});
 stage="operation";let requestDeadline=Infinity;
 const armDeadline=(r,cleanup=false)=>{deadline(r,cleanup);requestDeadline=Date.parse(r.expires_at)+(cleanup?120000:0)};
 const boundedAdminFetch=(input,init={})=>{const ms=Math.min(9000,requestDeadline-Date.now());must(ms>0);return fetch(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.any([...(init.signal?[init.signal]:[]),AbortSignal.timeout(Math.floor(ms))])})};
 const admin=createClient(ORIGIN,keys.secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:boundedAdminFetch}});
 async function step(action,state=null,uid=null){const params=scope.kind==="owner"?{p_permit_id:b.permit,p_run_id:b.run,p_revision:b.revision,p_proof:b.proof,p_action:action,p_user_id:uid}:{p_permit:b.permit,p_run:b.run,p_revision:b.revision,p_proof:b.proof,p_action:action,p_user:uid};return receipt(safe(await admin.rpc(scope.rpc,params)),scope,b,state)}
 let result;
 if(b.action==="create"){
 const g=await step(scope.kind==="owner"?"claim":"begin_create","claimed");armDeadline(g);
 must(scope.kind==="owner"?g.email===email(scope,b)&&g.marker===marker(b)&&g.controls_default_dark===true&&Number.isSafeInteger(g.expiry_job_id)&&g.expiry_job_id>0:g.started===SLOTS.indexOf(b.slot)+1&&g.users.length===g.started-1);
 deadline(g);const u=safe(await admin.auth.admin.createUser({email:email(scope,b,b.slot),password:b.password,email_confirm:true,app_metadata:scope.kind==="owner"?{owner_qa_permit:b.permit,owner_qa_marker:marker(b)}:{market_qa_permit:b.permit,market_qa_slot:b.slot}})).user;
 must(exactUser(u,scope,b,b.slot));deadline(g);const bound=await step("bind",scope.kind==="owner"?"bound":"claimed",u.id);
 must(scope.kind==="owner"?bound.user_id===u.id:bound.users.length===g.started&&bound.users[g.started-1]===u.id);
 result={receipt:bound};
 }else if(b.action==="revoke"){
 const stop=await step("stop");stopped(scope,stop);armDeadline(stop,true);
 const slot=b.slot,id=scope.kind==="owner"?stop.user_id:stop.users[SLOTS.indexOf(slot)];must(UUID.test(id));
 const u=safe(await admin.auth.getUser(b.token)).user;const signed=jose.decodeJwt(b.token);must(exactUser(u,scope,b,slot,id)&&signed.iss===ORIGIN+"/auth/v1"&&signed.sub===id&&signed.role==="authenticated"&&UUID.test(signed.session_id));
 deadline(stop,true);must(!(await admin.auth.admin.signOut(b.token,"global")).error);result={revoked:true};
 }else if(b.action==="retire"){
 const before=await step("stop");stopped(scope,before);armDeadline(before,true);
 deadline(before,true);const retired=await step(scope.kind==="owner"?"prepare_cleanup":"retire",scope.kind==="owner"?"retired_roles":"retired");stopped(scope,retired);armDeadline(retired,true);
 const ids=scope.kind==="owner"?[retired.user_id]:retired.users;
 must(Array.isArray(ids)&&ids.every(x=>UUID.test(x))&&new Set(ids).size===ids.length&&(scope.kind==="owner"?ids.length===1:ids.length===retired.started&&ids.length<=5));
 // No arbitrary caller ID. Exact broker has already proven no active sessions, roles and business references.
 for(let i=0;i<ids.length;i++){deadline(retired,true);const u=safe(await admin.auth.admin.getUserById(ids[i])).user;must(exactUser(u,scope,b,SLOTS[i],ids[i]));deadline(retired,true);must(!(await admin.auth.admin.deleteUser(ids[i],false)).error)}
 deadline(retired,true);const closed=await step("finish","closed");stopped(scope,closed);must(closed.expiry_job_absent===true&&(scope.kind!=="owner"||closed.identity_absent===true&&closed.roles_absent===true&&closed.session_absent===true));result={receipt:closed};
 }else{
 const r=await step(b.action,b.action==="claim"?"claimed":null);if(b.action==="stop"){stopped(scope,r);deadline(r,true)}else deadline(r);result={receipt:r};
 }
 return Response.json(result,{headers:{"Cache-Control":"no-store"}});
 }catch{console.warn("HC_QA_HELD_STAGE",stage);return Response.json({error:"held"},{status:403,headers:{"Cache-Control":"no-store"}})}
 };
}

// Source-only isolated provider fixture successor. Common GitHub checks copied from reviewed source cbd553f2, no existing scope modified.
import {createHeldRecovery} from "./dm-provider-held-recovery.mjs";
import {makeWriteOnceEntry} from "./dm-provider-write-once-entry.mjs";
import * as jose from "npm:jose@6.1.3";
import {createClient} from "npm:@supabase/supabase-js@2.76.1";
const PROJECT="oibsppyngtbfaitlxlvl", ORIGIN="https://"+PROJECT+".supabase.co";
const OWNER=336123767, REPO=1398296057, REPO_NAME="jacoriejay-afk/Hoopcheck";
const ISS="https://token.actions.githubusercontent.com", JWKS=ISS+"/.well-known/jwks";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{40}$/, RUN=/^\d{1,24}$/, PROOF=/^[0-9a-f]{64}$/;
const PASS=/^[A-Za-z0-9_-]{43}Aa1!$/;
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
 must(e.id===s.eid&&e.name===s.env&&e.can_admins_bypass===false&&e.deployment_branch_policy?.custom_branch_policies===true&&e.deployment_branch_policy?.protected_branches===false&&e.protection_rules?.filter(x=>x.type==="branch_policy").length===1&&rr?.length===1&&rr[0].prevent_self_review===false&&rr[0].reviewers?.length===1&&rr[0].reviewers[0].type==="User"&&rr[0].reviewers[0].reviewer?.id===OWNER&&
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

const SLOTS=['uploader','peer'];
const BASE=['permit','run','revision','proof','action'];
const email=(b,slot)=>'dm-provider-'+b.permit+'-'+slot+'@example.invalid';
const expectedMarker=(b,slot)=>({dm_provider_fixture_permit:b.permit,dm_provider_fixture_slot:slot});
export function scopeFromEnvironment(env){
 const eid=env('DM_PROVIDER_FIXTURE_ENVIRONMENT_ID');
 const upload=env('DM_PROVIDER_FIXTURE_ENABLED')==='true'&&env('DM_PROVIDER_WRITE_ONCE_ENABLED')==='true'&&env('DM_PROVIDER_HELD_RECOVERY_ENABLED')!=='true';
 const recovery=env('DM_PROVIDER_HELD_RECOVERY_ENABLED')==='true'&&env('DM_PROVIDER_FIXTURE_ENABLED')!=='true'&&env('DM_PROVIDER_WRITE_ONCE_ENABLED')!=='true';
 must((upload||recovery)&&typeof eid==='string'&&/^[1-9][0-9]{0,14}$/.test(eid)&&Number.isSafeInteger(Number(eid))&&![31927340379,31927514934].includes(Number(eid)));
 return Object.freeze({kind:'dm-provider',mode:recovery?'recovery':'upload',slug:'hc-dm-provider-fixture-oidc-once',env:'hoopcheck-dm-provider-isolated-once',eid:Number(eid),workflow:'.github/workflows/dm-provider-fixture-signed-test.yml',job:'provider-fixture'});
}
function shape(b){
 if(!validBody(b))return false;
 const extras=b.action==='create'?['slot','password']:['activate','execute_write_once'].includes(b.action)?['owner_token','peer_token']:b.action==='revoke'?['slot','token']:[];
 const token=t=>typeof t==='string'&&t.length<=14000&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t);
 return exactKeys(b,[...BASE,...extras])&&['config','claim','create','activate','execute_write_once','recover_held_version','stop','revoke','close'].includes(b.action)&&
 (b.action!=='create'||SLOTS.includes(b.slot)&&PASS.test(b.password))&&(!['activate','execute_write_once'].includes(b.action)||token(b.owner_token)&&token(b.peer_token)&&b.owner_token!==b.peer_token)&&(b.action!=='revoke'||SLOTS.includes(b.slot)&&token(b.token));
}
const safe=r=>{must(r&&!r.error&&r.data!==null&&r.data!==undefined);return r.data};
const exactUser=(u,b,slot,id)=>record(u)&&UUID.test(u.id)&&(!id||u.id===id)&&u.email===email(b,slot)&&u.email_confirmed_at&&u.role==='authenticated'&&u.aud==='authenticated'&&u.is_anonymous===false&&u.app_metadata?.dm_provider_fixture_permit===b.permit&&u.app_metadata?.dm_provider_fixture_slot===slot;
function claims(t,u,aal2=true){
 const c=jose.decodeJwt(t);must(c.iss===ORIGIN+'/auth/v1'&&c.aud==='authenticated'&&c.sub===u.id&&c.role==='authenticated'&&c.is_anonymous===false&&UUID.test(c.session_id)&&(!aal2||c.aal==='aal2')&&Number.isInteger(c.exp)&&c.exp>Math.floor(Date.now()/1000)+15);return c;
}
const response=v=>Response.json(v,{headers:{'Cache-Control':'no-store'}});
export function handler({env=Deno.env.get}={}){
 return async req=>{
  try{
   const scope=scopeFromEnvironment(env);
   must(req.method==='POST'&&routeMatches(scope,req.url)&&jsonMediaType(req.headers.get('content-type')));
   const b=await readJson(new Response(req.body,{headers:req.headers}),40000);
   must(shape(b)&&(scope.mode==='recovery'?['config','recover_held_version'].includes(b.action):b.action!=='recover_held_version'));await verifyToken(req,scope,b,()=>{});
   // Every potentially stateful request verifies exact human GitHub approval;
   // no borrowed Owner/Market permit or GitHub PAT.
   if(b.action!=='config')await githubReview(scope,b);
   const keys=managed(env);if(b.action==='config')return response(scope.mode==='recovery'?{mode:'recovery'}:{mode:'upload',publishable:keys.publishable});
   if(b.action==='execute_write_once')must(env('DM_PROVIDER_WRITE_ONCE_ENABLED')==='true');
   let deadline=Date.now()+(['execute_write_once','recover_held_version'].includes(b.action)?35000:20000);
   const guardedFetch=(input,init={})=>{
    const u=new URL(typeof input==='string'?input:input.url??input),method=init.method??'GET';
    must(u.origin===ORIGIN&&!u.username&&!u.password&&!u.hash&&
      (scope.mode==='recovery'
       ?method==='POST'&&u.pathname==='/rest/v1/rpc/dm_provider_held_recovery_step'&&!u.search
       :((method==='POST'&&['/rest/v1/rpc/dm_provider_fixture_bootstrap_step','/rest/v1/rpc/dm_provider_write_once_step'].includes(u.pathname)&&!u.search)||(method==='POST'&&u.pathname==='/auth/v1/admin/users'&&!u.search)||(method==='GET'&&u.pathname==='/auth/v1/user'&&!u.search)||(method==='POST'&&u.pathname==='/auth/v1/logout'&&u.search==='?scope=global'))));
    const ms=Math.min(9000,deadline-Date.now());must(ms>0);
    return fetch(input,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.any([...(init.signal?[init.signal]:[]),AbortSignal.timeout(ms)])});
   };
   const admin=createClient(ORIGIN,keys.secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:guardedFetch}});
   async function step(action,extra={}){
    const r=safe(await admin.rpc('dm_provider_fixture_bootstrap_step',{p_permit:b.permit,p_run:b.run,p_revision:b.revision,p_proof:b.proof,p_action:action,p_slot:null,p_user:null,p_session:null,p_peer_session:null,p_exp:null,...extra}));
    must(record(r)&&r.permit_id===b.permit&&r.run_id===b.run&&r.revision===b.revision&&Number.isSafeInteger(r.deadline)&&r.deadline>Date.now());
    deadline=Math.min(deadline,r.deadline);return r;
   }
   if(b.action==='recover_held_version'){
    must(scope.mode==='recovery');
    const runRecovery=createHeldRecovery({enabled:true,pin:{recovery_id:b.permit,run_id:b.run,revision:b.revision},proof:b.proof,secret:keys.secret,
      rpc:async(name,args)=>safe(await admin.rpc(name,args)),
      fetchImpl:(url,init)=>{
       const ms=Math.min(9000,deadline-Date.now());must(ms>0);
       return fetch(url,{...init,signal:AbortSignal.any([init.signal,AbortSignal.timeout(ms)])});
      }});
    return response({result:await runRecovery()});
   }
   if(b.action==='claim')return response({receipt:await step('claim')});
   if(b.action==='create'){
    const before=await step('reserve',{p_slot:b.slot});must(before.phase===b.slot+'_reserved');
    // Reserve before Auth mutation; ambiguous result is held, never replay.
    const u=safe(await admin.auth.admin.createUser({email:email(b,b.slot),password:b.password,email_confirm:true,app_metadata:expectedMarker(b,b.slot)})).user;
    must(exactUser(u,b,b.slot));
    const after=await step('bind',{p_slot:b.slot,p_user:u.id});must(after.phase===b.slot+'_bound');
    return response({receipt:after,user_id:u.id});
   }
   if(b.action==='activate'){
    const state=await step('inspect');must(state.phase==='peer_bound');
    const owner=safe(await admin.auth.getUser(b.owner_token)).user,peer=safe(await admin.auth.getUser(b.peer_token)).user;
    must(exactUser(owner,b,'uploader',state.owner_id)&&exactUser(peer,b,'peer',state.peer_id));
    const x=claims(b.owner_token,owner),y=claims(b.peer_token,peer);
    const r=await step('activate',{p_session:x.session_id,p_peer_session:y.session_id,p_exp:Math.min(x.exp,y.exp)});
    must(r.phase==='active');return response({receipt:r});
   }
   if(b.action==='execute_write_once'){
    const actualOwner=safe(await admin.auth.getUser(b.owner_token)).user,actualPeer=safe(await admin.auth.getUser(b.peer_token)).user;
    must(exactUser(actualOwner,b,'uploader')&&exactUser(actualPeer,b,'peer'));
    const x=claims(b.owner_token,actualOwner),y=claims(b.peer_token,actualPeer);
    const pin={permit_id:b.permit,run_id:b.run,revision:b.revision};
    const verifyActor=async a=>{
     const slot=a.id===actualOwner.id?'uploader':'peer';
     const u=safe(await admin.auth.getUser(a.token)).user;
     return exactUser(u,b,slot,a.id)&&claims(a.token,u).session_id===a.session;
    };
    const entry=makeWriteOnceEntry({enabled:true,pin,proof:b.proof,keys,
      owner:{id:x.sub,session:x.session_id,token:b.owner_token},peer:{id:y.sub,session:y.session_id,token:b.peer_token},
      verifyActor,rpc:async(name,args)=>safe(await admin.rpc(name,args)),
      fetchImpl:(url,init)=>{
       const ms=Math.min(9000,deadline-Date.now());must(ms>0);
       return fetch(url,{...init,signal:AbortSignal.any([init.signal,AbortSignal.timeout(ms)])});
      }});
    const result=await entry();return response({result});
   }
   if(b.action==='stop')return response({receipt:await step('stop')});
   if(b.action==='revoke'){
    const stopped=await step('stop');must(stopped.phase==='stopped');
    const id=b.slot==='uploader'?stopped.owner_id:stopped.peer_id;
    const u=safe(await admin.auth.getUser(b.token)).user;must(exactUser(u,b,b.slot,id));claims(b.token,u,false);
    must(!(await admin.auth.admin.signOut(b.token,'global')).error);return response({revoked:true});
   }
   if(b.action==='close'){
    // New write-once lane closes only after the trusted receipt is finished,
    // old permit retired and both sessions independently absent. No account deletion.
    const rr=safe(await admin.rpc('dm_provider_write_once_step',{p_permit:b.permit,p_run:b.run,p_revision:b.revision,p_proof:b.proof,p_action:'close',p_object:null,p_version:null,p_digest:null,p_path:null}));
    must(record(rr)&&rr.permit_id===b.permit&&rr.run_id===b.run&&rr.revision===b.revision&&rr.phase==='closed'&&rr.deadline>Date.now());
    return response({receipt:rr});
   }
   throw Error('held');
  }catch{return Response.json({error:'held'},{status:403,headers:{'Cache-Control':'no-store'}})}
 };
}

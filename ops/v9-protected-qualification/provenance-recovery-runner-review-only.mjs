// REVIEW ONLY. Post-provenance cleanup or separate natural seal only. No
// moderation provider, fresh actor, proof replay, subscription or product grant.
import {randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {keyContract} from '../account-export-v5-qualification/admission.mjs';
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from '../../lib/server/comment-media-v9-jwks.ts';
const origin='https://oibsppyngtbfaitlxlvl.supabase.co',uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const check=x=>{if(!x)throw Error('Exact V9 provenance recovery held');};
export async function recoverV9Provenance(){
 const e=process.env,p=e.HC_V9_PERMIT,old=e.HC_V9_ORIGINAL_RUN,run=e.GITHUB_RUN_ID,executionRev=e.GITHUB_SHA,cat=e.HC_V9_CLEANUP_CATALOG_SHA,exp=e.HC_V9_EXPIRES_AT,prior=e.HC_V9_RECOVERY_RUN,mode=e.HC_V9_PROVENANCE_MODE,anon=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY;
 check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&e.GITHUB_REPOSITORY_ID==='1398296057'&&e.GITHUB_ACTOR_ID==='336123767'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.HC_V9_PROTECTED_ENVIRONMENT==='hoopcheck-privacy-isolated'&&e.HC_V9_PROTECTED_ENVIRONMENT_ID==='30864089267'&&e.NEXT_PUBLIC_SUPABASE_URL===origin&&e.HC_V9_PROVENANCE_RECOVERY_APPROVED==='true');
 check(!e.OPENAI_API_KEY&&!e.HOOPCHECK_ACCOUNT_EXPORT_V9_PROVISIONING&&!e.HOOPCHECK_ACCOUNT_EXPORT_V9_QUALIFICATION&&!e.HC_V9_SOURCE_PROVIDER_APPROVED&&!e.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED&&!e.V5_QUALIFICATION_ENABLED&&!e.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED&&e.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED!=='true'&&e.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED!=='true');
 // Exact historical sixth claimed-stage recovery only. Actual protected main
 // execution revision is separately pinned by operator to the reviewed SHA;
 // recorded original qualification revision remains immutable for RPC binding.
 const historicalPermit='29fc0285-5694-4170-bc77-2b92c2461d3a',historicalRun='52388750265',historicalRev='7748e104eaf19c748e838946ee29421b740decaa';
 const historical=p===historicalPermit||old===historicalRun,pin=e.HC_V9_SIXTH_RECOVERY_EXECUTION_REVISION;
 check(/^[0-9a-f]{40}$/.test(executionRev??'')&&(historical?p===historicalPermit&&old===historicalRun&&executionRev!==historicalRev&&pin===executionRev:!pin));
 const rev=historical?historicalRev:executionRev;
 const runId=x=>/^[1-9][0-9]{0,14}$/.test(x??'');check(uuid.test(p??'')&&runId(run)&&runId(old)&&old!==run&&/^[0-9a-f]{40}$/.test(rev??'')&&/^[0-9a-f]{64}$/.test(cat??'')&&typeof exp==='string'&&new Date(exp).toISOString()===exp&&Date.parse(exp)>Date.now()&&Date.parse(exp)-Date.now()<=900000&&keyContract(anon,'anon')==='pass'&&keyContract(service,'service_role')==='pass');
 check(mode==='recover'?!prior:mode==='seal'&&runId(prior)&&prior!==run&&prior!==old);
 const deadline=AbortSignal.timeout(Math.min(600000,Date.parse(exp)-Date.now())),raw=globalThis.fetch,common={p_subject:p,p_original_run:old,p_run:run,p_revision:rev,p_catalog_sha:cat};
 let expected=null,actor=null,pendingPassword=null,token=null,sid=null;const signedActors=new Map();
 const live=()=>{deadline.throwIfAborted();check(Date.now()<Date.parse(exp));};
 const scoped=async(input,init={})=>{
  live();const u=new URL(input instanceof Request?input.url:input),method=(init.method??'GET').toUpperCase(),h=new Headers(init.headers),api=h.get('apikey'),auth=h.get('authorization'),body=typeof init.body==='string'?JSON.parse(init.body):null,path=u.pathname;
  check(u.origin===origin&&!u.username&&!u.password&&!u.hash);
  if(expected&&path==='/rest/v1/rpc/'+expected.name){
   check(method==='POST'&&!u.search&&JSON.stringify(body)===JSON.stringify(expected.args));
   if(expected.role==='service')check(api===service&&auth==='Bearer '+service);
   else check(mode==='recover'&&actor?.slot==='owner'&&token&&api===anon&&auth==='Bearer '+token&&pinnedV9ActorToken(token,actor.owner,sid));
  }else if(mode==='recover'&&actor&&path==='/auth/v1/admin/users/'+actor.owner){
   check(!u.search&&api===service&&auth==='Bearer '+service&&(method==='GET'&&!body||method==='PUT'&&body&&body.password===pendingPassword&&(Object.keys(body).sort().join(',')==='password'||(Object.keys(body).sort().join(',')==='ban_duration,password'&&body.ban_duration==='8760h'))));
  }else if(mode==='recover'&&actor&&path==='/auth/v1/token')check(method==='POST'&&u.search==='?grant_type=password'&&api===anon&&auth==='Bearer '+anon&&body?.email===actor.email&&body?.password===pendingPassword);
  else if(mode==='recover'&&actor&&path==='/auth/v1/logout')check(method==='POST'&&u.search==='?scope=global'&&api===service&&auth==='Bearer '+token&&pinnedV9ActorToken(token,actor.owner,sid));
  else if(mode==='recover'&&actor&&token&&(path==='/auth/v1/user'||path===V9_JWKS_PATH||path==='/rest/v1/rpc/confirm_active_account_session')){
   check(api===anon&&auth==='Bearer '+token&&pinnedV9ActorToken(token,actor.owner,sid));
   if(path===V9_JWKS_PATH)check(exactV9JwksRequest(u,method,h,anon,token));else if(path==='/auth/v1/user')check(method==='GET'&&!u.search);else check(method==='POST'&&!u.search&&(!body||Object.keys(body).length===0));
  }else throw Error('Exact recovery route held');
  const r=await raw(input,{...init,redirect:'error',cache:'no-store',signal:init.signal?AbortSignal.any([init.signal,deadline]):deadline});check(!r.redirected&&(!r.url||new URL(r.url).origin===origin));return path===V9_JWKS_PATH?checkV9JwksResponse(r):r;
 };
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:scoped}},admin=createClient(origin,service,opts);
 const rpc=async(client,role,name,args)=>{live();expected={role,name,args};try{const r=await client.rpc(name,args);check(!r.error);return r.data;}finally{expected=null;}};
 const control=async(action)=>{const r=await rpc(admin,'service','v9_provenance_recovery_exact',{...common,p_expires_at:exp,p_action:action});check(r?.project==='oibsppyngtbfaitlxlvl'&&r.permit===p&&r.run===run&&r.revision===rev);return r;};
 const choose=a=>{actor={...a,email:'export-v9-'+(a.slot==='observer'?'observer-':'')+p+'@example.invalid'};token=null;sid=null;pendingPassword=null;};
 const validateActors=xs=>{check(Array.isArray(xs)&&xs.length===2);const ids=new Set(),slots=new Set();for(const x of xs){check(uuid.test(x.owner)&&['owner','observer'].includes(x.slot)&&typeof x.hasSession==='boolean'&&typeof x.hasRefresh==='boolean'&&typeof x.banned==='boolean'&&!ids.has(x.owner)&&!slots.has(x.slot));ids.add(x.owner);slots.add(x.slot);}return xs;};
 const marked=u=>u?.id===actor.owner&&u.email===actor.email&&u.app_metadata?.hc_v9_fixture_permit===p&&u.app_metadata?.hc_v9_fixture_slot===actor.slot;
 const verifyMarkedAdmin=async()=>{live();const read=await admin.auth.admin.getUserById(actor.owner);check(!read.error&&marked(read.data.user)&&!!read.data.user.email_confirmed_at&&!read.data.user.is_anonymous);};
 const login=async()=>{
  check(actor&&!actor.banned);await verifyMarkedAdmin();pendingPassword=randomBytes(32).toString('base64url')+'!Aa1';live();const reset=await admin.auth.admin.updateUserById(actor.owner,{password:pendingPassword});check(!reset.error&&marked(reset.data.user));
  const loginClient=createClient(origin,anon,opts);live();const signed=await loginClient.auth.signInWithPassword({email:actor.email,password:pendingPassword});check(!signed.error&&marked(signed.data.user)&&typeof signed.data.session?.access_token==='string');token=signed.data.session.access_token;sid=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')).session_id;check(pinnedV9ActorToken(token,actor.owner,sid));
  const client=createClient(origin,anon,{...opts,global:{fetch:scoped,headers:{Authorization:'Bearer '+token}}});
  const u=await client.auth.getUser(token),c=await client.auth.getClaims(token);check(!u.error&&marked(u.data.user)&&u.data.user.email_confirmed_at&&!u.data.user.is_anonymous&&!c.error&&c.data.claims?.session_id===sid);
  const a=await client.rpc('confirm_active_account_session');check(!a.error&&a.data===true);signedActors.set(actor.owner,{client,token,sid});pendingPassword=null;return client;
 };
 try{
  if(mode==='seal'){
   const r=await rpc(admin,'service','v9_provenance_seal_exact',{...common,p_recovery_run:prior,p_expires_at:exp});check(r?.project==='oibsppyngtbfaitlxlvl'&&r.permit===p&&r.run===run&&r.revision===rev&&['sealed-attested','sealed-unqualified'].includes(r.state)&&r.qualified===(r.state==='sealed-attested')&&/^[0-9a-f]{64}$/.test(r.terminalSha));return Object.freeze({state:r.state});
  }
  const claim=await control('claim');check(claim.state==='claimed'&&typeof claim.postPresent==='boolean'&&['absent','queued','ready','failed','cancelled','expired'].includes(claim.jobState));const actors=validateActors(claim.actors),owner=actors.find(x=>x.slot==='owner');
  if(claim.postPresent||claim.jobState==='queued'){
   choose(owner);const client=await login();check(await rpc(client,'owner','v9_provenance_bind_owner_exact',common)===true);
   if(claim.jobState==='queued')check(await rpc(client,'owner','v9_provenance_cancel_queued_exact',common)==='cancelled');
   else {const retired=await control('retire-job');check(retired.state==='job-retired');}
   if(claim.postPresent){const r=await rpc(client,'owner','v9_provision_remove_source_exact',{p_id:p,p_cleanup_run:run,p_cleanup_revision:rev,p_catalog_sha:cat});check(r?.state==='source-cleaned'&&r.permit===p&&uuid.test(r.postId));}
  }else {const retired=await control('retire-job');check(retired.state==='job-retired');}
  const lock=await control('authorize-lockdown');check(lock.state==='lockdown-authorized');const current=validateActors(lock.actors);check(current.every(a=>actors.some(b=>b.owner===a.owner&&b.slot===a.slot)));
  for(const a of current){
   choose(a);const remembered=signedActors.get(a.owner);
   if(a.banned){check(!a.hasSession&&!a.hasRefresh&&!remembered);continue;}
   if(a.hasSession||a.hasRefresh||remembered){
    if(remembered){token=remembered.token;sid=remembered.sid;}else await login();
    const out=await admin.auth.admin.signOut(token,'global');check(!out.error);
   }
   await verifyMarkedAdmin();pendingPassword=randomBytes(32).toString('base64url')+'!Aa1';live();const ban=await admin.auth.admin.updateUserById(a.owner,{password:pendingPassword,ban_duration:'8760h'});check(!ban.error&&marked(ban.data.user));actor=null;token=null;sid=null;pendingPassword=null;
  }
  const proof=await control('prove-lockdown');check(proof.state==='actors-locked-natural-expiry-held');signedActors.clear();return Object.freeze({state:proof.state});
 }catch{return Object.freeze({state:'provenance-recovery-held'});}
}

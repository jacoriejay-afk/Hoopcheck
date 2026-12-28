// REVIEW ONLY: failed PRE-PROVENANCE cleanup. Never runs the canonical route,
// calls moderation, creates an actor, changes membership, or rearms proof.
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {keyContract} from '../account-export-v5-qualification/admission.mjs';
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from '../../lib/server/comment-media-v9-jwks.ts';
const origin='https://oibsppyngtbfaitlxlvl.supabase.co',uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const check=x=>{if(!x)throw Error('V9 recovery held');};
export async function recoverExactFailedV9(){
 const e=process.env,p=e.HC_V9_PERMIT,run=e.GITHUB_RUN_ID,rev=e.GITHUB_SHA,cat=e.HC_V9_CLEANUP_CATALOG_SHA,old=e.HC_V9_ORIGINAL_RUN,exp=e.HC_V9_EXPIRES_AT,anon=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY;
 check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&e.GITHUB_REPOSITORY_ID==='1398296057'&&e.GITHUB_ACTOR_ID==='336123767'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.HC_V9_PROTECTED_ENVIRONMENT==='hoopcheck-privacy-isolated'&&e.HC_V9_PROTECTED_ENVIRONMENT_ID==='30864089267'&&e.NEXT_PUBLIC_SUPABASE_URL===origin&&e.HC_V9_RECOVERY_ONLY==='true');
 check(!e.OPENAI_API_KEY&&!e.HOOPCHECK_ACCOUNT_EXPORT_V9_PROVISIONING&&!e.HOOPCHECK_ACCOUNT_EXPORT_V9_QUALIFICATION&&!e.HC_V9_SOURCE_PROVIDER_APPROVED&&!e.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED&&!e.V5_QUALIFICATION_ENABLED&&!e.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED&&e.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED!=='true'&&e.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED!=='true');
 check(uuid.test(p??'')&&/^[1-9][0-9]{0,14}$/.test(run??'')&&/^[1-9][0-9]{0,14}$/.test(old??'')&&old!==run&&/^[0-9a-f]{40}$/.test(rev??'')&&/^[0-9a-f]{64}$/.test(cat??'')&&typeof exp==='string'&&new Date(exp).toISOString()===exp&&Date.parse(exp)>Date.now()&&Date.parse(exp)-Date.now()<=900000&&keyContract(anon,'anon')==='pass'&&keyContract(service,'service_role')==='pass');
 const deadline=AbortSignal.timeout(Math.min(600000,Date.parse(exp)-Date.now())),raw=globalThis.fetch;
 const common={p_subject:p,p_cleanup_run:run,p_cleanup_revision:rev,p_catalog_sha:cat};
 let expected=null,actor=null,pendingPassword=null,token=null,sid=null,post=null;
 const live=()=>{deadline.throwIfAborted();check(Date.now()<Date.parse(exp));};
 const scoped=async(input,init={})=>{
  live();const u=new URL(input instanceof Request?input.url:input),method=(init.method??'GET').toUpperCase(),h=new Headers(init.headers),api=h.get('apikey'),auth=h.get('authorization'),body=typeof init.body==='string'?JSON.parse(init.body):null,path=u.pathname;
  check(u.origin===origin&&!u.username&&!u.password&&!u.hash);
  if(path==='/rest/v1/rpc/v9_provision_recovery_exact')check(expected&&method==='POST'&&!u.search&&api===service&&auth==='Bearer '+service&&JSON.stringify(body)===JSON.stringify(expected));
  else if(actor&&path==='/auth/v1/admin/users/'+actor.owner){
   check(method==='PUT'&&!u.search&&api===service&&auth==='Bearer '+service&&body&&body.password===pendingPassword&&(Object.keys(body).sort().join(',')==='password'||(Object.keys(body).sort().join(',')==='ban_duration,password'&&body.ban_duration==='8760h')));
  }else if(actor&&path==='/auth/v1/token')check(method==='POST'&&u.search==='?grant_type=password'&&api===anon&&auth==='Bearer '+anon&&body?.email===actor.email&&body?.password===pendingPassword);
  else if(actor&&path==='/auth/v1/logout')check(method==='POST'&&u.search==='?scope=global'&&api===service&&auth==='Bearer '+token&&pinnedV9ActorToken(token,actor.owner,sid));
  else if(actor&&token&&(path==='/auth/v1/user'||path===V9_JWKS_PATH||path==='/rest/v1/rpc/confirm_active_account_session'||path==='/rest/v1/rpc/v9_provision_bind_cleanup_owner'||path==='/rest/v1/rpc/v9_provision_remove_source_exact')){
   check(api===anon&&auth==='Bearer '+token&&pinnedV9ActorToken(token,actor.owner,sid));
   if(path===V9_JWKS_PATH)check(exactV9JwksRequest(u,method,h,anon,token));
   else if(path==='/auth/v1/user')check(method==='GET'&&!u.search);
   else if(path==='/rest/v1/rpc/confirm_active_account_session')check(method==='POST'&&!u.search&&(!body||Object.keys(body).length===0));
   else {check(actor.slot==='owner'&&post&&method==='POST'&&!u.search&&body?.p_cleanup_run===run&&body?.p_cleanup_revision===rev&&body?.p_catalog_sha===cat);if(path.endsWith('bind_cleanup_owner'))check(body.p_subject===p);else check(body.p_id===p);}
  }else throw Error('V9 recovery route held');
  const r=await raw(input,{...init,redirect:'error',cache:'no-store',signal:init.signal?AbortSignal.any([init.signal,deadline]):deadline});check(!r.redirected&&(!r.url||new URL(r.url).origin===origin));return path===V9_JWKS_PATH?checkV9JwksResponse(r):r;
 };
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:scoped}},admin=createClient(origin,service,opts);
 const rpc=async action=>{live();expected={...common,p_action:action,p_original_run:old,p_expires_at:exp};try{const r=await admin.rpc('v9_provision_recovery_exact',expected);check(!r.error&&r.data?.project==='oibsppyngtbfaitlxlvl'&&r.data.permit===p&&r.data.cleanupRun===run&&r.data.cleanupRevision===rev);return r.data;}finally{expected=null;}};
 try{
  const claim=await rpc('claim');check(claim.state==='cleanup-authorized'&&Array.isArray(claim.actors)&&claim.actors.length<=2&&(claim.postId===null||uuid.test(claim.postId)));post=claim.postId;
  const slots=new Set(),ids=new Set();for(const a of claim.actors){check(uuid.test(a.owner)&&['owner','observer'].includes(a.slot)&&typeof a.hasSession==='boolean'&&!slots.has(a.slot)&&!ids.has(a.owner));slots.add(a.slot);ids.add(a.owner);}
  check(!post||slots.has('owner'));
  for(const a of claim.actors){
   actor={...a,email:'export-v9-'+(a.slot==='observer'?'observer-':'')+p+'@example.invalid'};token=null;sid=null;
   if(a.hasSession||(a.slot==='owner'&&post)){
    pendingPassword=randomBytes(32).toString('base64url')+'!Aa1';live();let reset=await admin.auth.admin.updateUserById(a.owner,{password:pendingPassword});check(!reset.error&&reset.data.user?.id===a.owner&&reset.data.user?.email===actor.email&&reset.data.user?.app_metadata?.hc_v9_fixture_permit===p&&reset.data.user?.app_metadata?.hc_v9_fixture_slot===a.slot);
    const loginClient=createClient(origin,anon,opts);live();const signed=await loginClient.auth.signInWithPassword({email:actor.email,password:pendingPassword});check(!signed.error&&signed.data.user?.id===a.owner&&typeof signed.data.session?.access_token==='string');token=signed.data.session.access_token;sid=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')).session_id;check(pinnedV9ActorToken(token,a.owner,sid));
    const client=createClient(origin,anon,{...opts,global:{fetch:scoped,headers:{Authorization:'Bearer '+token}}});
    const u=await client.auth.getUser(token),c=await client.auth.getClaims(token);check(!u.error&&u.data.user?.id===a.owner&&u.data.user?.email===actor.email&&u.data.user?.email_confirmed_at&&!c.error&&c.data.claims?.session_id===sid);
    if(a.slot==='owner'&&post){const active=await client.rpc('confirm_active_account_session');check(!active.error&&active.data===true);const bind=await client.rpc('v9_provision_bind_cleanup_owner',common);check(!bind.error&&bind.data===true);const clean=await client.rpc('v9_provision_remove_source_exact',{p_id:p,p_cleanup_run:run,p_cleanup_revision:rev,p_catalog_sha:cat});check(!clean.error&&clean.data?.postId===post&&clean.data.state==='source-cleaned');}
    const out=await admin.auth.admin.signOut(token,'global');check(!out.error);
   }
   pendingPassword=randomBytes(32).toString('base64url')+'!Aa1';live();const ban=await admin.auth.admin.updateUserById(a.owner,{password:pendingPassword,ban_duration:'8760h'});check(!ban.error&&ban.data.user?.id===a.owner&&ban.data.user?.email===actor.email&&ban.data.user?.app_metadata?.hc_v9_fixture_permit===p&&ban.data.user?.app_metadata?.hc_v9_fixture_slot===a.slot);actor=null;token=null;pendingPassword=null;sid=null;
  }
  console.log('V9 failed-fixture-actors-locked-awaiting-approved-manual-revoke');
  while(!deadline.aborted&&Date.parse(exp)-Date.now()>20000){const ready=await rpc('ready-seal');check(['pending-manual-revoke','ready-seal'].includes(ready.state));if(ready.state==='ready-seal'){const seal=await rpc('seal');check(seal.state==='sealed-failed-provisioning'&&seal.qualified===false);return Object.freeze({state:'sealed-failed-provisioning'});}await delay(5000);}
  return Object.freeze({state:'failed-fixture-actors-locked-manual-revoke-and-seal-held'});
 }catch{return Object.freeze({state:'failed-fixture-recovery-held'});}
}

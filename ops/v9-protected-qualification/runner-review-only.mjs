// REVIEW ONLY: runnable only in separately approved protected isolated setup.
// No CLI auto-call or public app import. No token/password logging/artifacts.
// Operator performs one exact postgres-only synthetic entitlement grant when
// actors-bound status appears, and separate revoke/seal after cleanup.
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {keyContract} from '../account-export-v5-qualification/admission.mjs';
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from '../../lib/server/comment-media-v9-jwks.ts';
import {publishExactOrdinaryV9Source} from './scoped-source-publisher.mjs';
import {qualifyExactV9Transport} from '../../lib/server/comment-media-v9-protected-transport.ts';
import {lockExactV9SyntheticActors} from '../../lib/server/comment-media-v9-protected-lockdown.ts';
const origin='https://oibsppyngtbfaitlxlvl.supabase.co',uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url),'utf8'));
const check=x=>{if(!x)throw Error('Exact isolated V9 runner held');};
export async function runExactV9Review(){
 const e=process.env,id=e.HC_V9_PERMIT,run=e.GITHUB_RUN_ID,revision=e.GITHUB_SHA,expires=e.HC_V9_EXPIRES_AT,cat=e.HC_V9_CLEANUP_CATALOG_SHA;
 check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&e.GITHUB_REPOSITORY_ID==='1398296057'&&e.GITHUB_ACTOR_ID==='336123767'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.HC_V9_PROTECTED_ENVIRONMENT==='hoopcheck-privacy-isolated'&&e.HC_V9_PROTECTED_ENVIRONMENT_ID==='30864089267'&&e.NEXT_PUBLIC_SUPABASE_URL===origin);
 check(e.HOOPCHECK_ACCOUNT_EXPORT_V9_PROVISIONING==='true'&&e.HOOPCHECK_ACCOUNT_EXPORT_V9_QUALIFICATION==='true'&&e.HOOPCHECK_ACCOUNT_EXPORT_V9_CLEANUP==='true'&&e.HC_V9_SOURCE_PROVIDER_APPROVED==='true'&&!e.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED&&!e.V5_QUALIFICATION_ENABLED&&!e.V5_QUALIFICATION_ORDINARY_ISOLATED_FLAG&&!e.V5_QUALIFICATION_ORDINARY_MEDIA_FLAG&&!e.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED&&e.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED!=='true'&&e.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED!=='true');
 check(uuid.test(id??'')&&/^[1-9][0-9]{0,14}$/.test(run??'')&&/^[0-9a-f]{40}$/.test(revision??'')&&/^[0-9a-f]{64}$/.test(cat??'')&&typeof expires==='string'&&new Date(expires).toISOString()===expires&&Date.parse(expires)>Date.now()&&Date.parse(expires)-Date.now()<=900000);
 const anon=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY;
 check(keyContract(anon,'anon')==='pass'&&keyContract(service,'service_role')==='pass'&&typeof e.OPENAI_API_KEY==='string'&&e.OPENAI_API_KEY.length>16);
 const deadline=AbortSignal.timeout(Math.min(600000,Date.parse(expires)-Date.now())),raw=globalThis.fetch;const known=new Map(),pending=new Set();
 const args={p_id:id,p_run:run,p_revision:revision};
 let activeRpc=null;
 const live=()=>{deadline.throwIfAborted();check(Date.parse(expires)>Date.now());};
 const scoped=async(input,init={})=>{
  live();const u=new URL(input instanceof Request?input.url:input),method=(init.method??'GET').toUpperCase(),h=new Headers(init.headers),auth=h.get('authorization'),api=h.get('apikey');
  check(u.origin===origin&&!u.username&&!u.password&&!u.hash);const path=u.pathname,body=typeof init.body==='string'?JSON.parse(init.body):null;
  if(path==='/rest/v1/rpc/v9_provision_exact'){
   check(activeRpc&&method==='POST'&&!u.search&&api===service&&auth==='Bearer '+service&&JSON.stringify(body)===JSON.stringify(activeRpc));
  }else if(path==='/auth/v1/admin/users'){
   check(method==='POST'&&!u.search&&api===service&&auth==='Bearer '+service&&body&&pending.has(body.email)&&body.email_confirm===true&&typeof body.password==='string'&&body.app_metadata?.hc_v9_fixture_permit===id&&['owner','observer'].includes(body.app_metadata?.hc_v9_fixture_slot)&&!body.user_metadata);
  }else if(path==='/auth/v1/token'){
   check(method==='POST'&&u.search==='?grant_type=password'&&api===anon&&auth==='Bearer '+anon&&body&&pending.has(body.email)&&typeof body.password==='string');
  }else if(path==='/auth/v1/user'||path===V9_JWKS_PATH||path==='/rest/v1/rpc/confirm_active_account_session'||path==='/rest/v1/rpc/can_use_unified_hoopfeed'||path==='/rest/v1/rpc/v9_provision_remove_source_exact'){
   check(api===anon&&typeof auth==='string'&&auth.startsWith('Bearer '));const token=auth.slice(7),who=[...known.values()].find(a=>a.token===token);check(who&&pinnedV9ActorToken(token,who.owner,who.session));
   if(path===V9_JWKS_PATH)check(exactV9JwksRequest(u,method,h,anon,token));
   else if(path==='/auth/v1/user')check(method==='GET'&&!u.search);
   else if(path==='/rest/v1/rpc/v9_provision_remove_source_exact')check(who.slot==='owner'&&method==='POST'&&!u.search&&body?.p_id===id&&body?.p_cleanup_run===run&&body?.p_cleanup_revision===revision&&body?.p_catalog_sha===cat);
   else check(method==='POST'&&!u.search&&(!body||Object.keys(body).length===0));
  }else throw Error('Exact isolated V9 route held');
  const r=await raw(input,{...init,redirect:'error',cache:'no-store',signal:init.signal?AbortSignal.any([init.signal,deadline]):deadline});
  check(!r.redirected&&(!r.url||new URL(r.url).origin===origin));return path===V9_JWKS_PATH?checkV9JwksResponse(r):r;
 };
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:scoped}};
 const admin=createClient(origin,service,opts);
 const rpc=async(action,extra={})=>{
  live();activeRpc={...args,p_action:action,p_args:extra};
  try{const r=await admin.rpc('v9_provision_exact',activeRpc);check(!r.error&&r.data?.project==='oibsppyngtbfaitlxlvl'&&r.data.permit===id&&r.data.run===run&&r.data.revision===revision);return r.data;}finally{activeRpc=null;}
 };
 try{
  const reserve=await rpc('reserve',{expiresAt:expires});check(reserve.state==='reserved'&&reserve.expiresAt===expires&&reserve.cleanupCatalogSha===cat&&[reserve.sourceIntentId,reserve.requestId,reserve.jobId].every(x=>uuid.test(x)));
  for(const slot of ['owner','observer']){
   const email='export-v9-'+(slot==='observer'?'observer-':'')+id+'@example.invalid',pw=randomBytes(32).toString('base64url')+'!Aa1';pending.add(email);
   const created=await admin.auth.admin.createUser({email,password:pw,email_confirm:true,app_metadata:{hc_v9_fixture_permit:id,hc_v9_fixture_slot:slot}});check(!created.error&&created.data.user?.email===email&&uuid.test(created.data.user?.id??''));
   const loginClient=createClient(origin,anon,opts),signed=await loginClient.auth.signInWithPassword({email,password:pw});check(!signed.error&&signed.data.user?.id===created.data.user.id&&typeof signed.data.session?.access_token==='string');
   const token=signed.data.session.access_token,claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')),owner=created.data.user.id,session=claims.session_id;check(pinnedV9ActorToken(token,owner,session));known.set(slot,{slot,owner,session,token});pending.delete(email);
   const client=createClient(origin,anon,{...opts,global:{fetch:scoped,headers:{Authorization:'Bearer '+token}}});
   const u=await client.auth.getUser(token),c=await client.auth.getClaims(token);check(!u.error&&u.data.user?.id===owner&&u.data.user?.email===email&&u.data.user?.email_confirmed_at&&!c.error&&c.data?.claims?.session_id===session);
   const active=await client.rpc('confirm_active_account_session');check(!active.error&&active.data===true);
   const bound=await rpc('actor',{slot,owner,session});check(bound.state==='actor-bound'&&bound.slot===slot);
  }
  console.log('V9 actors-bound-awaiting-approved-synthetic-manual-fixture'); // fixed status only
  let ready=false;while(!deadline.aborted&&Date.parse(expires)-Date.now()>180000){const x=await rpc('ready-source');check(['ready','pending'].includes(x.state));if(x.state==='ready'){ready=true;break;}await delay(5000);}
  check(ready);
  const arm=await rpc('arm-source');check(arm.state==='source-armed'&&arm.sourceIntentId===reserve.sourceIntentId);
  const A=known.get('owner'),B=known.get('observer');
  const source=await publishExactOrdinaryV9Source({permit:id,run,revision,expiresAt:expires,state:'source-armed',sourceIntentId:reserve.sourceIntentId,owner:A.owner,session:A.session,token:A.token},deadline);
  check(source.state==='source-route-attested'&&source.expectedPostingActivity===false);
  const bound=await rpc('bind-source',{providerRequestSha:source.providerRequestSha,providerResponseSha:source.providerResponseSha,routeResponseSha:source.routeResponseSha});check(bound.state==='provenance-bound'&&bound.postId===source.postId&&bound.requestId===reserve.requestId&&bound.jobId===reserve.jobId&&/^[0-9a-f]{64}$/.test(bound.submissionSha));
  const p={id,run,revision,owner:A.owner,session:A.session,post:bound.postId,request:bound.requestId,job:bound.jobId,sourceSha:fixture.imageSha,textSha:fixture.commentTextSha,submissionSha:bound.submissionSha};
  const qualified=await qualifyExactV9Transport({permit:p,input:{postId:p.post,parentId:null,requestId:p.request,text:fixture.commentText,kind:'photo',bytes:new Uint8Array(Buffer.from(fixture.imageBase64,'base64'))},ownerToken:A.token,observer:{id:B.owner,session:B.session,token:B.token},expectedPostingActivity:false,expectedManualEntitlementExpiry:expires},deadline);
  check(qualified==='transport-attested-cleanup-held');
  const signedOwner=createClient(origin,anon,{...opts,global:{fetch:scoped,headers:{Authorization:'Bearer '+A.token}}});
  const cleaned=await signedOwner.rpc('v9_provision_remove_source_exact',{p_id:id,p_cleanup_run:run,p_cleanup_revision:revision,p_catalog_sha:cat});check(!cleaned.error&&cleaned.data?.state==='source-cleaned'&&cleaned.data.postId===p.post);
  const locked=await lockExactV9SyntheticActors({permit:id,run,revision,catalogSha:cat,owner:{id:A.owner,session:A.session,token:A.token},observer:{id:B.owner,session:B.session,token:B.token}},deadline);
  check(locked==='actors-locked-natural-expiry-held'||locked==='sealed-attested');
  return Object.freeze({state:'signed-transport-source-cleaned-actors-locked-manual-revoke-seal-held'});
 }catch{return Object.freeze({state:'held-exact-provision-or-qualification-reconcile'});}
}

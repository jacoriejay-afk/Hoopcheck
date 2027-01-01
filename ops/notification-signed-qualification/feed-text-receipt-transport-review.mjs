// REVIEW ONLY. Exact canonical ordinary text comment/reply receipt transport.
// No CLI, credential discovery, public import, deployment, automatic grants or dispatch.
// The separately reviewed protected Feed fixture broker is mandatory before any call.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {keyContract} from '../account-export-v5-qualification/admission.mjs';
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from '../../lib/server/comment-media-v9-jwks.ts';

const PROJECT='oibsppyngtbfaitlxlvl',ORIGIN='https://'+PROJECT+'.supabase.co';
// Exact reviewed successor: only the ordinary-post activity tail changed;
// the signed comment/reply receipt path is byte-identical (see review notes).
const ROUTE_BLOB='924abd31c52030803a89bd7cd8cea80e45808133';
const BROKER='notification_feed_text_qualification_once';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{64}$/;
const FIXTURE=Object.freeze({comment:'Synthetic HoopFeed notification comment.',reply:'Synthetic HoopFeed notification reply.'});
const sha=s=>createHash('sha256').update(s).digest('hex');
const fail=()=>{throw Error('Exact signed Feed text receipt held');};
const check=x=>{if(!x)fail();};
const obj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const keys=(o,k)=>obj(o)&&Object.keys(o).sort().join('|')===k.slice().sort().join('|');
const same=(o,e)=>keys(o,Object.keys(e))&&Object.keys(e).every(k=>o[k]===e[k]);
const decodeBody=init=>{check(typeof init.body==='string'&&Buffer.byteLength(init.body)<=16384);return JSON.parse(init.body);};
let inProcess=false;

/** Protected review transport ONLY. Uses actual canonical route and real signed
 * AAL2 actor. The fixed future broker must burn a fresh run/phase and independently
 * prove exclusive Test, marker, row and session, provider permit and exact receipt
 * scope; its PREPARED response is never enough. A missing broker holds before any
 * provider or source operation. No retry/guess on an ambiguous reserve/publish.
 * Return actual source IDs only in protected memory; do not log or write them. */
export async function publishExactFeedTextReceiptReview(scope,signal) {
 check(!inProcess);
 inProcess=true;
 const e=process.env,oldFetch=globalThis.fetch,oldErr=console.error,oldService=e.SUPABASE_SERVICE_ROLE_KEY;
 try {
  check(keys(scope,['project','permit','run','revision','expiresAt','owner','recipient','session','post','parent','phase','slot','token']));
  check(scope.project===PROJECT&&[scope.permit,scope.owner,scope.recipient,scope.session,scope.post].every(v=>typeof v==='string'&&UUID.test(v))&&scope.owner!==scope.recipient);
  check((scope.phase==='comment'&&scope.slot==='A'&&scope.parent===null)||(scope.phase==='reply'&&scope.slot==='B'&&typeof scope.parent==='string'&&UUID.test(scope.parent)));
  check(typeof scope.expiresAt==='string'&&new Date(scope.expiresAt).toISOString()===scope.expiresAt&&Date.parse(scope.expiresAt)>Date.now()&&Date.parse(scope.expiresAt)-Date.now()<=900000);
  check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&e.GITHUB_REPOSITORY_ID==='1398296057'&&e.GITHUB_ACTOR_ID==='336123767'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.GITHUB_REF_PROTECTED==='true'&&e.GITHUB_RUN_ID===scope.run&&e.GITHUB_SHA===scope.revision&&/^[1-9][0-9]{0,14}$/.test(scope.run)&&/^[0-9a-f]{40}$/.test(scope.revision));
  check(e.HC_FEED_TEXT_PROTECTED_ENVIRONMENT==='hoopcheck-privacy-isolated'&&e.HC_FEED_TEXT_PROTECTED_ENVIRONMENT_ID==='30864089267'&&e.HC_FEED_TEXT_QUALIFICATION==='true'&&e.HC_FEED_TEXT_PROVIDER_APPROVED==='true'&&e.HC_FEED_TEXT_PROVIDER_CALL_LIMIT==='2'&&e.HC_FEED_TEXT_MAX_SPEND_USD==='0'&&e.HC_FEED_TEXT_PERMIT===scope.permit&&e.HC_FEED_TEXT_EXPIRES_AT===scope.expiresAt&&e.NEXT_PUBLIC_SUPABASE_URL===ORIGIN&&e.HOOPCHECK_TEXT_COMMENT_RECEIPTS_ENABLED==='true');
  check(!e.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED&&!e.V5_QUALIFICATION_ENABLED&&!e.HOOPCHECK_ACCOUNT_EXPORT_V9_QUALIFICATION&&!e.HOOPCHECK_ACCOUNT_EXPORT_V9_PROVISIONING&&!e.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED&&e.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED!=='true'&&e.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED!=='true'&&e.HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED!=='true');
  const service=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,anon=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,key=e.OPENAI_API_KEY;
  check(keyContract(service,'service_role')==='pass'&&keyContract(anon,'anon')==='pass'&&typeof key==='string'&&key.length>16&&(!oldService||oldService===service));
  check(pinnedV9ActorToken(scope.token,scope.owner,scope.session));
  const text=FIXTURE[scope.phase],textSha=sha(text),providerRequest=JSON.stringify({model:'omni-moderation-latest',input:[{type:'text',text}]});
  const providerRequestSha=sha(providerRequest);
  const routeURL=new URL('../../app/api/hoopfeed/moderate/route.ts',import.meta.url),bytes=readFileSync(routeURL);
  check(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===ROUTE_BLOB);
  const {POST}=await import(routeURL.href);check(typeof POST==='function');
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(Math.min(60000,Date.parse(scope.expiresAt)-Date.now()))]);
  const live=()=>{deadline.throwIfAborted();check(Date.parse(scope.expiresAt)>Date.now());};
  const serviceAuth='Bearer '+service,actorAuth='Bearer '+scope.token;
  const actorEmail='hc-notification-'+scope.permit+'-'+scope.slot.toLowerCase()+'@example.invalid';
  const basis={p_permit:scope.permit,p_run:scope.run,p_revision:scope.revision,p_phase:scope.phase};
  let activeBroker=null,reserved=false,claim=null,providerReceipt=null,providerResponseSha=null,comment=null,receiptRecorded=false;
  let beginCalls=0,providerCalls=0,cleanCalls=0,publishCalls=0;
  const readSets={
    '/rest/v1/profiles':{select:'account_type,current_country,current_country_public,moderation_status',id:'eq.'+scope.owner},
    '/rest/v1/membership_entitlements':{select:'plan,status,access_status,current_period_end',user_id:'eq.'+scope.owner},
    '/rest/v1/admin_roles':{select:'role',user_id:'eq.'+scope.owner}
  };
  const scoped=async(input,init={})=>{
   live();const u=new URL(input instanceof Request?input.url:input),method=(init.method??(input instanceof Request?input.method:'GET')).toUpperCase(),h=new Headers(init.headers??(input instanceof Request?input.headers:undefined)),auth=h.get('authorization'),api=h.get('apikey');
   check(!u.username&&!u.password&&!u.hash);
   const send=async()=>{
    const response=await oldFetch(input,{...init,redirect:'error',cache:'no-store',signal:init.signal?AbortSignal.any([init.signal,deadline]):deadline});
    check(!response.redirected&&(!response.url||new URL(response.url).origin===u.origin));return response;
   };
   if(u.href==='https://api.openai.com/v1/moderations'){
    check(reserved&&claim&&beginCalls===1&&providerCalls===0&&cleanCalls===0&&publishCalls===0&&method==='POST'&&auth==='Bearer '+key&&typeof init.body==='string'&&init.body===providerRequest);
    providerCalls++;
    const response=await send();check(response.ok);const body=await response.clone().text();check(Buffer.byteLength(body)<=65536);const x=JSON.parse(body);
    check(typeof x.id==='string'&&/^modr-[A-Za-z0-9_-]{1,128}$/.test(x.id)&&typeof x.model==='string'&&/^omni-moderation-(?:latest|[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(x.model)&&Array.isArray(x.results)&&x.results.length===1&&x.results[0]?.flagged===false);
    providerReceipt=sha(x.id+'\n'+x.model);providerResponseSha=sha(body);return response;
   }
   check(u.origin===ORIGIN);
   const p=u.pathname,params=Object.fromEntries(u.searchParams);
   check([...u.searchParams.keys()].length===Object.keys(params).length);
   if(p===V9_JWKS_PATH){check(exactV9JwksRequest(u,method,h,anon,scope.token));return checkV9JwksResponse(await send());}
   if(p==='/auth/v1/user'){check(method==='GET'&&!u.search&&auth===actorAuth&&(api===anon||api===service));return send();}
   if(['/rest/v1/rpc/confirm_active_account_session','/rest/v1/rpc/can_use_unified_hoopfeed'].includes(p)){check(method==='POST'&&!u.search&&api===anon&&auth===actorAuth&&(!init.body||init.body==='{}'));return send();}
   if(p==='/rest/v1/rpc/'+BROKER){
    check(activeBroker&&method==='POST'&&!u.search&&api===service&&auth===serviceAuth&&JSON.stringify(decodeBody(init))===JSON.stringify(activeBroker));return send();
   }
   check(reserved);
   if(Object.hasOwn(readSets,p)){
    check(method==='GET'&&api===service&&auth===serviceAuth&&same(params,readSets[p]));return send();
   }
   if(p==='/rest/v1/feed_posts'){
    check(method==='GET'&&api===anon&&auth===actorAuth&&params.id==='eq.'+scope.post);
    if(same(params,{select:'id,post_kind,shared_post_id,video_url',id:'eq.'+scope.post}))return send();
    check(keys(params,['select','id','status','or'])&&params.select==='id'&&params.status==='eq.approved'&&typeof params.or==='string'&&params.or.startsWith('(expires_at.is.null,expires_at.gt.')&&params.or.endsWith(')'));
    const expiry=params.or.slice('(expires_at.is.null,expires_at.gt.'.length,-1);
    check(Math.abs(Date.parse(expiry)-Date.now())<30000);return send();
   }
   if(p==='/rest/v1/feed_post_comments'){
    // Read exactly the designated same-post parent; no privileged write.
    check(scope.phase==='reply'&&method==='GET'&&api===service&&auth===serviceAuth&&same(params,{select:'id',id:'eq.'+scope.parent,post_id:'eq.'+scope.post}));return send();
   }
   if(p==='/rest/v1/rpc/hoopfeed_begin_text_comment_moderation'){
    check(method==='POST'&&!u.search&&api===anon&&auth===actorAuth&&beginCalls===0&&providerCalls===0&&same(decodeBody(init),{p_post:scope.post,p_parent:scope.parent,p_text_sha:textSha}));
    beginCalls++;const response=await send();check(response.ok);
    const v=await response.clone().json();check(typeof v==='string'&&UUID.test(v));claim=v;return response;
   }
   if(p==='/rest/v1/rpc/hoopfeed_record_text_comment_clean'){
    check(method==='POST'&&!u.search&&api===service&&auth===serviceAuth&&claim&&providerCalls===1&&SHA.test(providerReceipt??'')&&SHA.test(providerResponseSha??'')&&cleanCalls===0&&same(decodeBody(init),{p_claim:claim,p_owner:scope.owner,p_text_sha:textSha,p_provider_sha:providerReceipt}));
    cleanCalls++;const response=await send();check(response.ok&&await response.clone().json()===true);receiptRecorded=true;return response;
   }
   if(p==='/rest/v1/rpc/hoopfeed_publish_text_comment_receipt'){
    check(method==='POST'&&!u.search&&api===anon&&auth===actorAuth&&claim&&receiptRecorded&&cleanCalls===1&&publishCalls===0&&same(decodeBody(init),{p_claim:claim,p_text:text}));
    publishCalls++;const response=await send();check(response.ok);
    const v=await response.clone().json();check(obj(v)&&UUID.test(v.id??'')&&v.author_id===scope.owner&&v.post_id===scope.post&&v.parent_id===scope.parent&&v.body===text);comment=v;return response;
   }
   fail();
  };
  const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:scoped}};
  const admin=createClient(ORIGIN,service,opts),viewer=createClient(ORIGIN,anon,{...opts,global:{fetch:scoped,headers:{Authorization:actorAuth}}});
  const verify=async()=>{
   live();const user=await viewer.auth.getUser(scope.token),u=user.data?.user;
   check(!user.error&&u?.id===scope.owner&&u.email===actorEmail&&u.email_confirmed_at&&!u.is_anonymous&&u.app_metadata?.hc_notification_fixture_permit===scope.permit&&u.app_metadata?.hc_notification_fixture_slot===scope.slot);
   const result=await viewer.auth.getClaims(scope.token),c=result.data?.claims;
   check(!result.error&&c?.sub===scope.owner&&c.session_id===scope.session&&c.aal==='aal2'&&c.role==='authenticated'&&pinnedV9ActorToken(scope.token,scope.owner,scope.session));
   const a=await viewer.rpc('confirm_active_account_session'),b=await viewer.rpc('can_use_unified_hoopfeed');
   check(!a.error&&a.data===true&&!b.error&&b.data===true);
  };
  const broker=async(action,args,state)=>{
   live();activeBroker={...basis,p_action:action,p_args:args};
   try{
    const r=await admin.rpc(BROKER,activeBroker),v=r.data;
    check(!r.error&&obj(v)&&v.project===PROJECT&&v.permit===scope.permit&&v.run===scope.run&&v.revision===scope.revision&&v.phase===scope.phase&&v.state===state);
    return v;
   }finally{activeBroker=null;}
  };
  await verify();
  // This exact future service-only broker is deliberately absent today. Its
  // installation/owner-approved permit must be reviewed separately. Do not
  // alias it to a historical V9 or DM2 permit or pretend reserve succeeded.
  const ar={owner:scope.owner,recipient:scope.recipient,session:scope.session,post:scope.post,parent:scope.parent,textSha,providerRequestSha,expiresAt:scope.expiresAt};
  const r=await broker('reserve_source',ar,'reserved_source');
  check(r.owner===scope.owner&&r.recipient===scope.recipient&&r.session===scope.session&&r.post===scope.post&&r.parent===scope.parent&&r.textSha===textSha&&r.providerRequestSha===providerRequestSha&&r.expiresAt===scope.expiresAt);
  reserved=true;
  e.SUPABASE_SERVICE_ROLE_KEY=service;globalThis.fetch=scoped;console.error=()=>{}; // dedicated protected process, never raw provider/SDK logs.
  const form=new FormData();form.append('kind','comment');form.append('post_id',scope.post);form.append('text',text);if(scope.parent!==null)form.append('parent_id',scope.parent);
  const response=await POST(new Request(ORIGIN+'/api/hoopfeed/moderate',{method:'POST',headers:{Authorization:actorAuth},body:form,signal:deadline}));
  const data=await response.json();
  check(response.ok&&keys(data,['allowed','comment'])&&data.allowed===true&&obj(data.comment)&&JSON.stringify(data.comment)===JSON.stringify(comment)&&claim&&providerCalls===1&&beginCalls===1&&cleanCalls===1&&publishCalls===1&&receiptRecorded&&SHA.test(providerReceipt??'')&&SHA.test(providerResponseSha??''));
  const routeResponseSha=sha(JSON.stringify(data));
  // Trusted broker must independently compare the consumed claim, source row,
  // exact private derivative map, intended recipient and notice UUID, and seal.
  const sealed=await broker('seal_source',{...ar,claim,comment:comment.id,providerReceipt,providerResponseSha,routeResponseSha},'sealed_source');
  check(sealed.claim===claim&&sealed.comment===comment.id&&sealed.owner===scope.owner&&sealed.session===scope.session&&sealed.post===scope.post&&sealed.parent===scope.parent&&sealed.providerReceipt===providerReceipt&&UUID.test(sealed.noticeId??'')&&sealed.recipient===scope.recipient);
  return Object.freeze({state:'signed_source_receipt_sealed',phase:scope.phase,claim,comment:comment.id,notice:sealed.noticeId,recipient:sealed.recipient,textSha,providerRequestSha,providerResponseSha,providerReceipt,routeResponseSha});
 }catch{return Object.freeze({state:'held_source_reconcile'});}
 finally{globalThis.fetch=oldFetch;console.error=oldErr;if(oldService===undefined)delete e.SUPABASE_SERVICE_ROLE_KEY;else e.SUPABASE_SERVICE_ROLE_KEY=oldService;inProcess=false;}
}

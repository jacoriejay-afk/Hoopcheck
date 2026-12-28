// REVIEW ONLY. Genuine canonical text source route, fixed protected Test scope.
// No public entrypoint/workflow. Must run in a dedicated single-purpose process.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {keyContract} from '../account-export-v5-qualification/admission.mjs';
import {V9_JWKS_PATH,pinnedV9ActorToken,exactV9JwksRequest,checkV9JwksResponse} from '../../lib/server/comment-media-v9-jwks.ts';
const ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co', UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// Reviewed text-only source compatibility: route adds a video-only publication hold.
const ROUTE_BLOB='5b1bb508011df4fff1cc2c37ec3818fe0010a8b3';
const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url),'utf8'));
const sha=x=>createHash('sha256').update(x).digest('hex');
const fail=()=>{throw Error('Exact synthetic source held');};
const check=x=>{if(!x)fail();};
const exactKeys=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join(',')===keys.slice().sort().join(',');
const equalObject=(a,b)=>exactKeys(a,Object.keys(b))&&Object.keys(b).every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
const providerRequest=JSON.stringify({model:'omni-moderation-latest',input:[{type:'text',text:fixture.sourceText}]});
const providerRequestSha='292c2570f780c94d22d805f15d2809622a7ba66cbd9e7b87b7d092722e9c7581';
const expectedRouteSha='af0da34c17b64921ff8e70fffbc89b6fa7a9445ef03cf8407b99d913231acb00';
export async function publishExactOrdinaryV9Source(scope,signal){
 const e=process.env;
 check(e.HOOPCHECK_ACCOUNT_EXPORT_V9_PROVISIONING==='true'&&e.HC_V9_SOURCE_PROVIDER_APPROVED==='true'&&e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&e.GITHUB_REPOSITORY_ID==='1398296057'&&e.GITHUB_ACTOR_ID==='336123767'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.GITHUB_RUN_ID===scope.run&&e.GITHUB_SHA===scope.revision&&e.NEXT_PUBLIC_SUPABASE_URL===ORIGIN);
 check(!e.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED&&!e.V5_QUALIFICATION_ENABLED&&!e.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED&&e.HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED!=='true'&&e.HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED!=='true'&&e.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED!=='true');
 check([scope.permit,scope.owner,scope.session,scope.sourceIntentId].every(x=>UUID.test(x))&&scope.state==='source-armed'&&typeof scope.expiresAt==='string'&&new Date(scope.expiresAt).toISOString()===scope.expiresAt&&Date.parse(scope.expiresAt)>Date.now()&&Date.parse(scope.expiresAt)-Date.now()<=900000);
 check(pinnedV9ActorToken(scope.token,scope.owner,scope.session)&&sha(fixture.sourceText)===fixture.sourceTextSha&&sha(providerRequest)===providerRequestSha);
 const service=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,anon=e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,key=e.OPENAI_API_KEY;
 check(keyContract(service,'service_role')==='pass'&&keyContract(anon,'anon')==='pass'&&typeof key==='string'&&key.length>16&&(!e.SUPABASE_SERVICE_ROLE_KEY||e.SUPABASE_SERVICE_ROLE_KEY===service));
 const sourceURL=new URL('../../app/api/hoopfeed/moderate/route.ts',import.meta.url),bytes=readFileSync(sourceURL);
 check(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')===ROUTE_BLOB);
 const {POST}=await import(sourceURL.href);check(typeof POST==='function');
 const raw=globalThis.fetch,oldErr=console.error,oldService=e.SUPABASE_SERVICE_ROLE_KEY;
 const deadline=AbortSignal.any([signal,AbortSignal.timeout(60000)]);let providerCalls=0,providerResponseSha=null,postAttempts=0,activityAttempts=0,activityDenied=false,authorizing=false,writing=false,sourcePost=null,sourcePostSha=null,admin,viewer;
 const ownerFilter='eq.'+scope.owner,actorAuth='Bearer '+scope.token,serviceAuth='Bearer '+service;
 const expectedPost={author_id:scope.owner,body:fixture.sourceText,image_url:null,image_urls:[],video_url:null,post_kind:'discussion',poll_options:null,topic_tag:null,game_day_team:null,game_day_opponent:null,game_day_score_for:null,game_day_score_against:null,location_country:null,status:'approved',expires_at:null};
 const args={p_id:scope.permit,p_run:scope.run,p_revision:scope.revision};
 const readSets={
  '/rest/v1/profiles':['id','account_type,current_country,current_country_public,moderation_status'],
  '/rest/v1/membership_entitlements':['user_id','plan,status,access_status,current_period_end'],
  '/rest/v1/admin_roles':['user_id','role']
 };
 const recentSelect='body,created_at,post_kind,poll_options,post_location,topic_tag,game_day_team,game_day_opponent,game_day_score_for,game_day_score_against,club_id,womens_club_id,league_id,womens_league_id,image_url,image_urls,video_url,shared_post_id,community_visible,location_country';
 const live=()=>{deadline.throwIfAborted();check(Date.parse(scope.expiresAt)>Date.now());};
 const scoped=async(input,init={})=>{
  live();const u=new URL(input instanceof Request?input.url:input),method=(init.method??(input instanceof Request?input.method:'GET')).toUpperCase(),h=new Headers(init.headers??(input instanceof Request?input.headers:undefined)),auth=h.get('authorization'),api=h.get('apikey');
  check(!u.username&&!u.password&&!u.hash);
  const send=async()=>{const response=await raw(input,{...init,redirect:'error',cache:'no-store',signal:init.signal?AbortSignal.any([init.signal,deadline]):deadline});check(!response.redirected&&(!response.url||new URL(response.url).origin===u.origin));return response;};
  if(u.href==='https://api.openai.com/v1/moderations'){
   check(method==='POST'&&auth==='Bearer '+key&&typeof init.body==='string'&&sha(init.body)===providerRequestSha&&++providerCalls===1&&postAttempts===0);
   const response=await send();check(response.ok);const body=await response.clone().text();check(Buffer.byteLength(body)<=65536);const x=JSON.parse(body);
   check(typeof x.id==='string'&&/^modr-[A-Za-z0-9_-]{1,128}$/.test(x.id)&&typeof x.model==='string'&&/^omni-moderation-(?:latest|[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(x.model)&&Array.isArray(x.results)&&x.results.length===1&&x.results[0]?.flagged===false);
   providerResponseSha=sha(body);return response;
  }
  check(u.origin===ORIGIN);const path=u.pathname,params=Object.fromEntries(u.searchParams);
  check([...u.searchParams.keys()].length===Object.keys(params).length);
  if(path===V9_JWKS_PATH){check(exactV9JwksRequest(u,method,h,anon,scope.token));return checkV9JwksResponse(await send());}
  if(path==='/auth/v1/user'){check(method==='GET'&&!u.search&&auth===actorAuth&&(api===anon||api===service));return send();}
  if(path==='/rest/v1/rpc/confirm_active_account_session'||path==='/rest/v1/rpc/can_use_unified_hoopfeed'){check(method==='POST'&&!u.search&&api===anon&&auth===actorAuth&&(!init.body||init.body==='{}'));return send();}
  if(path==='/rest/v1/rpc/v9_provision_exact'){
   const body=JSON.parse(init.body??'null');check(authorizing&&method==='POST'&&!u.search&&api===service&&auth===serviceAuth&&equalObject(body,{...args,p_action:'authorize-write',p_args:{providerRequestSha,providerResponseSha}}));return send();
  }
  if(path==='/rest/v1/rpc/v9_provision_write_source_exact'){
   const body=JSON.parse(init.body??'null');check(writing&&method==='POST'&&!u.search&&api===service&&auth===serviceAuth&&equalObject(body,args));return send();
  }
  check(api===service&&auth===serviceAuth);
  if(Object.hasOwn(readSets,path)){
   const [field,select]=readSets[path];check(method==='GET'&&equalObject(params,{select,[field]:ownerFilter}));return send();
  }
  if(path==='/rest/v1/feed_posts'&&method==='GET'){
   check(exactKeys(params,['select','author_id','status','expires_at','created_at','order','limit'])&&params.select===recentSelect&&params.author_id===ownerFilter&&params.status==='eq.approved'&&params.expires_at==='is.null'&&params.order==='created_at.desc'&&params.limit==='25'&&params.created_at.startsWith('gte.')&&Math.abs(Date.parse(params.created_at.slice(4))-(Date.now()-600000))<30000);
   // The actual Test service has no feed_posts SELECT. Preserve exact signed
   // owner RLS for this canonical route's one owner-only recent-post read.
   const signedHeaders=new Headers(h);signedHeaders.set('apikey',anon);signedHeaders.set('authorization',actorAuth);
   const response=await raw(input,{...init,headers:signedHeaders,redirect:'error',cache:'no-store',signal:deadline});check(!response.redirected&&(!response.url||new URL(response.url).origin===ORIGIN));return response;
  }
  if(path==='/rest/v1/feed_posts'&&method==='POST'){
   check(!u.search&&typeof init.body==='string'&&equalObject(JSON.parse(init.body),expectedPost)&&providerCalls===1&&/^[0-9a-f]{64}$/.test(providerResponseSha??'')&&postAttempts===0);
   postAttempts++;check(await verify());authorizing=true;
   try{const result=await admin.rpc('v9_provision_exact',{...args,p_action:'authorize-write',p_args:{providerRequestSha,providerResponseSha}});check(!result.error&&result.data?.state==='source-writing'&&result.data.permit===scope.permit&&result.data.run===scope.run&&result.data.revision===scope.revision&&result.data.sourceIntentId===scope.sourceIntentId&&result.data.project==='oibsppyngtbfaitlxlvl');}finally{authorizing=false;}
   live();writing=true;
   try{const result=await admin.rpc('v9_provision_write_source_exact',args);check(!result.error&&result.data?.state==='source-written'&&result.data.project==='oibsppyngtbfaitlxlvl'&&result.data.permit===scope.permit&&result.data.run===scope.run&&result.data.revision===scope.revision&&UUID.test(result.data.postId??'')&&/^[0-9a-f]{64}$/.test(result.data.postSha??''));sourcePost=result.data.postId;sourcePostSha=result.data.postSha;}finally{writing=false;}
   // Adapt the actual fixed writer result to canonical route's expected
   // PostgREST insert success response; no fabricated source/provider proof.
   return new Response(null,{status:201});
  }
  if(path==='/rest/v1/feed_posting_activity'){
   check(method==='POST'&&equalObject(params,{on_conflict:'user_id,activity_date'})&&postAttempts===1&&++activityAttempts===1&&typeof init.body==='string'&&equalObject(JSON.parse(init.body),{user_id:scope.owner,activity_date:new Date().toISOString().slice(0,10)}));const response=await send();const error=await response.clone().json();check(response.status===403&&error?.code==='42501');activityDenied=true;return response;
  }
  return fail();
 };
 const verify=async()=>{
  live();const u=await viewer.auth.getUser(scope.token),user=u.data.user;
  if(u.error||!user?.email_confirmed_at||user.id!==scope.owner||user.email!=='export-v9-'+scope.permit+'@example.invalid'||user.is_anonymous)return false;
  const claims=await viewer.auth.getClaims(scope.token),c=claims.data?.claims;
  if(claims.error||!c||c.sub!==scope.owner||c.session_id!==scope.session||c.role!=='authenticated'||!pinnedV9ActorToken(scope.token,scope.owner,scope.session)||(user.factors??[]).some(f=>f.status==='verified')&&c.aal!=='aal2')return false;
  const a=await viewer.rpc('confirm_active_account_session'),b=await viewer.rpc('can_use_unified_hoopfeed');return !a.error&&a.data===true&&!b.error&&b.data===true;
 };
 try{
  const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:scoped}};
  admin=createClient(ORIGIN,service,opts);viewer=createClient(ORIGIN,anon,{...opts,global:{fetch:scoped,headers:{Authorization:actorAuth}}});
  check(await verify());
  e.SUPABASE_SERVICE_ROLE_KEY=service;globalThis.fetch=scoped;console.error=()=>{}; // dedicated process, no raw route/provider errors.
  const form=new FormData();form.append('kind','post');form.append('text',fixture.sourceText);form.append('post_kind','discussion');form.append('audience','followers');
  const response=await POST(new Request(ORIGIN+'/api/hoopfeed/moderate',{method:'POST',headers:{Authorization:actorAuth},body:form,signal:deadline}));
  const result=await response.json();check(response.ok&&equalObject(result,{allowed:true})&&sha(JSON.stringify(result))===expectedRouteSha&&providerCalls===1&&providerResponseSha&&postAttempts===1&&activityAttempts===1&&activityDenied&&UUID.test(sourcePost??'')&&/^[0-9a-f]{64}$/.test(sourcePostSha??''));
  return Object.freeze({state:'source-route-attested',providerRequestSha,providerResponseSha,routeResponseSha:expectedRouteSha,postId:sourcePost,postSha:sourcePostSha,expectedPostingActivity:false});
 }catch{return Object.freeze({state:'held-source-reconcile'});}finally{globalThis.fetch=raw;console.error=oldErr;if(oldService===undefined)delete e.SUPABASE_SERVICE_ROLE_KEY;else e.SUPABASE_SERVICE_ROLE_KEY=oldService;}
}

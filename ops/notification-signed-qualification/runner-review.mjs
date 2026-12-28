// REVIEW ONLY. DM2-only protected qualification orchestration contract.
// No CLI, automatic hosted entry point, credentials discovery or live adapter.
// The separately reviewed trusted adapter must implement the one-use ledger;
// mock adapter results never constitute a hosted approval, Auth or cleanup proof.
import { createHash } from 'node:crypto';
import { composeScopeReview } from './scope-review.mjs';
import { qualifySignedRead } from './signed-read-review.mjs';

const PROJECT='oibsppyngtbfaitlxlvl',ORIGIN='https://'+PROJECT+'.supabase.co';
const REPO='jacoriejay-afk/Hoopcheck',REPO_ID='1398296057',OWNER='336123767';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{40}$/;
const check=(v)=>{if(!v)throw Error('qualification held');};
const id=v=>{check(typeof v==='string'&&UUID.test(v));return v;};
const digest=s=>createHash('sha256').update(s).digest('hex');
const claims=t=>{check(typeof t==='string'&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t));return JSON.parse(Buffer.from(t.split('.')[1],'base64url').toString('utf8'));};
const keys=(o,expected)=>check(o&&Object.keys(o).sort().join(',')===expected.slice().sort().join(','));
export function exactReviewAdmission({env,permit,expiresAt,anonKey,now=Date.now}){
 // Future workflow must independently prove this environment's required owner review.
 // The environment label is not itself a review receipt. The trusted reserve
 // contract must verify the actual GitHub run/reviewer/environment independently.
 check(env&&env.GITHUB_REPOSITORY===REPO&&env.GITHUB_REPOSITORY_ID===REPO_ID&&env.GITHUB_ACTOR_ID===OWNER);
 check(env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_RUN_ATTEMPT==='1');
 check(env.HC_NOTIFICATION_PROJECT_REF===PROJECT&&env.HC_NOTIFICATION_QUALIFICATION_ENABLED==='true');
 check(env.HC_NOTIFICATION_ENVIRONMENT==='hoopcheck-push-isolated'&&env.HC_NOTIFICATION_ENVIRONMENT_ID==='30840442097');
 check(SHA.test(env.GITHUB_SHA??'')&&/^[1-9][0-9]{0,14}$/.test(env.GITHUB_RUN_ID??''));
 check(!env.HC_NOTIFICATION_PRODUCTION_FALLBACK);
 id(permit);check(typeof expiresAt==='string'&&new Date(expiresAt).toISOString()===expiresAt);
 const ttl=Date.parse(expiresAt)-now();check(ttl>0&&ttl<=15*60000);
 const publicKey=claims(anonKey);check(publicKey.role==='anon'&&publicKey.ref===PROJECT);
 return Object.freeze({project:PROJECT,permit,expiresAt,revision:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,actor:OWNER,repository:REPO_ID,environment:env.HC_NOTIFICATION_ENVIRONMENT});
}
function validateActors(actors,now){
 check(Array.isArray(actors)&&actors.length===3);
 const bySlot={};
 for(const actor of actors){keys(actor,['slot','owner','session','accessToken']);check(['A','B','C'].includes(actor.slot)&&!bySlot[actor.slot]);id(actor.owner);id(actor.session);const c=claims(actor.accessToken);check(c.sub===actor.owner&&c.session_id===actor.session&&c.role==='authenticated'&&c.aal==='aal2'&&c.iss===ORIGIN+'/auth/v1'&&c.exp*1000>now()&&c.is_anonymous!==true);bySlot[actor.slot]=actor;}
 check(new Set(actors.map(a=>a.owner)).size===3&&new Set(actors.map(a=>a.session)).size===3);
 return bySlot;
}
function exactEcho(receipt,identity,state){return receipt?.state===state&&receipt.permit===identity.permit&&receipt.run===identity.run&&receipt.revision===identity.revision&&receipt.project===identity.project;}
function noticeFor(actor,conversation,message,type){
 return {owner:actor.owner,id:message,target:conversation,type,targetType:'dm2_conversation'};
}
function scopedRequest({anonKey,fetchImpl,identity,now}){
 const routes=new Set(['/auth/v1/user','/rest/v1/notifications','/rest/v1/rpc/hoop_dm_open','/rest/v1/rpc/hoop_dm_send','/rest/v1/rpc/hoop_dm_accept','/rest/v1/rpc/hoop_dm_conversation_state','/rest/v1/rpc/hoop_dm_block']);
 return async(actor,path,method='GET',payload,denied=false)=>{
  check(Date.parse(identity.expiresAt)>now());const token=claims(actor.accessToken);
  check(token.sub===actor.owner&&token.session_id===actor.session&&token.aal==='aal2'&&token.role==='authenticated'&&token.iss===ORIGIN+'/auth/v1'&&token.exp*1000>now());
  const u=new URL(path,ORIGIN);check(u.origin===ORIGIN&&!u.username&&!u.password&&!u.hash&&routes.has(u.pathname));
  // This function is private and all paths/arguments are constructed below.
  const response=await fetchImpl(u,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{apikey:anonKey,Authorization:'Bearer '+actor.accessToken,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
  check(!response.redirected&&(!response.url||new URL(response.url).origin===ORIGIN));
  if(denied){check(response.status===403);const e=await response.json();check(e?.code==='42501');return null;}
  check(response.ok);return response.json();
 };
}
export async function runNotificationQualificationReview({env,permit,expiresAt,anonKey,adapter,fetchImpl,now=Date.now}){
 let identity;
 try{identity=exactReviewAdmission({env,permit,expiresAt,anonKey,now});check(typeof fetchImpl==='function');for(const n of ['reserve','provision','bindConversation','arm','physical','cleanup'])check(typeof adapter?.[n]==='function');}catch{return Object.freeze({state:'held_admission'});}
 let reserved=false,phase='reserve',allChecks=false,scopeSha256=null;
 try{
  // reserve must atomically burn the exact one-use permit BEFORE any Auth creation,
  // validate an independently obtained actual owner-review receipt, and prove
  // no competing Test writer/session/lease/cron/runner or stale fixture.
  const reserve=await adapter.reserve(identity);
  check(exactEcho(reserve,identity,'reserved')&&reserve.expiresAt===identity.expiresAt&&reserve.reviewVerified===true&&reserve.producerFencePresent===true&&reserve.allNoticeGatesDark===true&&reserve.dm2OsOff===true&&reserve.groupsOff===true);
  const messageIds=reserve.messageIds;check(Array.isArray(messageIds)&&messageIds.length===5&&new Set(messageIds.map(id)).size===5);
  reserved=true;phase='provision';
  // Protected adapter creates only three actual Auth users
  // with permit/slot app_metadata, fresh actual password + TOTP AAL2 sessions,
  // registered in the durable permit ledger immediately; no real users or fake JWT.
  const provision=await adapter.provision(identity);
  check(exactEcho(provision,identity,'provisioned'));
  const actors=provision.actors,by=validateActors(actors,now),{A,B,C}=by;
  const request=scopedRequest({anonKey,fetchImpl,identity,now});
  for(const actor of [A,B,C]){const u=await request(actor,'/auth/v1/user');check(u.id===actor.owner);}
  phase='open';
  const opened=await request(A,'/rest/v1/rpc/hoop_dm_open','POST',{p_member_id:B.owner});
  check(opened.kind==='direct'&&opened.status==='pending'&&opened.route==='request'&&opened.member_id===B.owner);const conversation=id(opened.conversation_id);
  phase='bind';
  const bound=await adapter.bindConversation(identity,{conversation,actor:A.owner,recipient:B.owner});
  check(exactEcho(bound,identity,'bound')&&bound.conversation===conversation&&bound.actor===A.owner&&bound.recipient===B.owner);
  const [requestId,firstId,mutedId,secondId,blockedId]=messageIds;
  const manifest={project:PROJECT,permit,expiresAt,actors:actors.map(({slot,owner,session})=>({slot,owner,session})),notices:[noticeFor(B,conversation,requestId,'dm2_request'),...messageIds.slice(1).map(m=>noticeFor(B,conversation,m,'dm2_message'))].map(({owner,id,target,type})=>({owner,id,target,type}))};
  const scope=composeScopeReview(manifest);check((scope.match(/^BEGIN;$/gm)||[]).length===1&&(scope.match(/^ROLLBACK;$/gm)||[]).length===1&&!/^COMMIT;$/m.test(scope));scopeSha256=digest(scope);
  phase='arm';
  // No arbitrary SQL is passed to a client/database RPC. Trusted, separately
  // approved adapter reconstructs this canonical scope from exact manifest and
  // reviewed source, records its caller artifact digest and verifies independent DB policy preimages, installs only the exact
  // terminal-COMMIT temporary scope and arms only in-app DM2. All other gates dark.
  const armed=await adapter.arm(identity,{conversation,manifest,scopeSha256});
  check(exactEcho(armed,identity,'armed')&&armed.scopeSha256===scopeSha256&&armed.dm2InAppOnly===true&&armed.unrelatedDm2NoticeSuppressed===true&&armed.dm2OsOff===true&&armed.groupsOff===true);
  const rpc=async(actor,name,payload,denied=false)=>request(actor,'/rest/v1/rpc/'+name,'POST',payload,denied);
  const fixtureBody='NOTIFICATION-SYNTHETIC';
  const send=async(message,denied=false)=>{
   const result=await rpc(A,'hoop_dm_send',{p_conversation_id:conversation,p_message_id:message,p_body:fixtureBody,p_reply_to_id:null},denied);
   if(denied){check(result===null);return;}
   // Actual signed RPC returns to_jsonb(msg)-'read_at'. A 2xx alone is not
   // source-write proof, especially before the muted visibility assertion.
   check(result&&result.id===message&&result.conversation_id===conversation&&result.sender_id===A.owner&&result.body===fixtureBody&&Object.hasOwn(result,'reply_to_id')&&result.reply_to_id===null);
  };
  // Signed RLS query proves recipient invisibility only, not physical row absence.
  const invisibleToRecipient=async(message)=>{
   const path='/rest/v1/notifications?'+new URLSearchParams({select:'id',id:'eq.'+message,user_id:'eq.'+B.owner});
   const rows=await request(B,path);check(Array.isArray(rows)&&rows.length===0);
  };
  const proofFetch=async(url,options)=>{check(Date.parse(identity.expiresAt)>now()&&url.origin===ORIGIN&&['/auth/v1/user','/rest/v1/notifications'].includes(url.pathname)&&options.redirect==='error');const response=await fetchImpl(url,options);check(!response.redirected&&(!response.url||new URL(response.url).origin===ORIGIN));return response;};
  const read=async(message,type)=>{const proof=await qualifySignedRead({project:PROJECT,anonKey,actors,notice:noticeFor(B,conversation,message,type),fetchImpl:proofFetch,now});check(proof.recipient===true&&proof.foreignDenied===2&&proof.unreadDecrement===true&&proof.markRead===true);};
  const physical=async(message,sourcePresent,noticePresent)=>{const p=await adapter.physical(identity,{message});check(exactEcho(p,identity,'physical')&&p.message===message&&p.sourcePresent===sourcePresent&&p.noticePresent===noticePresent);};
  phase='pending';await send(requestId);await physical(requestId,true,true);await read(requestId,'dm2_request');
  phase='accept';check(await rpc(B,'hoop_dm_accept',{p_conversation_id:conversation})===true);await invisibleToRecipient(requestId);
  phase='message';await send(firstId);await physical(firstId,true,true);await read(firstId,'dm2_message');
  phase='mute';check(await rpc(B,'hoop_dm_conversation_state',{p_conversation_id:conversation,p_muted:true})===true);await send(mutedId);await physical(mutedId,true,false);await invisibleToRecipient(mutedId);
  phase='unmute';check(await rpc(B,'hoop_dm_conversation_state',{p_conversation_id:conversation,p_muted:false})===true);await send(secondId);await physical(secondId,true,true);await read(secondId,'dm2_message');
  phase='block';check(await rpc(B,'hoop_dm_block',{p_conversation_id:conversation})===true);await send(blockedId,true);await physical(blockedId,false,false);await invisibleToRecipient(blockedId);await invisibleToRecipient(secondId);
  allChecks=true;
 } catch {
  // The reserve response may be lost after burning the permit. Never replay
  // reserve or assume failed/clean. Independent operator reconciliation only.
  if(!reserved)return Object.freeze({state:'held_reserve_reconcile'});
 } finally {
  if(reserved){
   try{
    // Always run one exact durable-ledger recovery call after any post-reserve
    // failure, including ambiguous network/DDL results. No retry. Cleanup must
    // resolve only ledger-bound fixture effects, not infer ownership from JS.
    const cleaned=await adapter.cleanup(identity,{phase,scopeSha256,expectedProof:allChecks});
    check(exactEcho(cleaned,identity,'sealed')&&cleaned.allGatesDark===true&&cleaned.originalPoliciesAndAclRestored===true&&cleaned.exactSourcesAndNoticesAbsent===true&&cleaned.syntheticSessionsRevoked===true&&cleaned.temporaryPrivilegesAbsent===true&&cleaned.noActiveLeases===true&&(!allChecks||cleaned.physicalProofComplete===true));
   }catch{return Object.freeze({state:'held_cleanup_reconcile'});}
  }
 }
 return Object.freeze({state:allChecks?'dm2_only_signed_and_physical_source_pass_cleanup_sealed':'held_proof_cleanup_sealed'});
}

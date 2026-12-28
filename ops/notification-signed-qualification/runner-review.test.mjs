// Offline only. Mock JWT-shaped strings and mock HTTP; no hosted credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {runNotificationQualificationReview} from './runner-review.mjs';
const project='oibsppyngtbfaitlxlvl',origin='https://'+project+'.supabase.co',now=()=>1800000000000;
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=x=>enc({alg:'HS256'})+'.'+enc(x)+'.mock';
function fixture(){
 const env={GITHUB_REPOSITORY:'jacoriejay-afk/Hoopcheck',GITHUB_REPOSITORY_ID:'1398296057',GITHUB_ACTOR_ID:'336123767',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'a'.repeat(40),GITHUB_RUN_ID:'1000',HC_NOTIFICATION_PROJECT_REF:project,HC_NOTIFICATION_QUALIFICATION_ENABLED:'true',HC_NOTIFICATION_ENVIRONMENT:'hoopcheck-push-isolated',HC_NOTIFICATION_ENVIRONMENT_ID:'30840442097'};
 const actors=['A','B','C'].map((slot,i)=>({slot,owner:id(i+1),session:id(i+4),accessToken:token({sub:id(i+1),session_id:id(i+4),role:'authenticated',aal:'aal2',iss:origin+'/auth/v1',exp:2000000000})}));
 const permit=id(20),conversation=id(21),messageIds=[30,31,32,33,34].map(id),expiresAt=new Date(now()+600000).toISOString(),anonKey=token({role:'anon',ref:project});
 const events=[],rows=new Map();let accepted=false,muted=false,blocked=false,scopeHash=null;
 const echo=(i,state)=>({state,project:i.project,permit:i.permit,run:i.run,revision:i.revision});
 const adapter={
  reserve:async(i)=>{events.push('reserve');return {...echo(i,'reserved'),expiresAt:i.expiresAt,reviewVerified:true,producerFencePresent:true,allNoticeGatesDark:true,dm2OsOff:true,groupsOff:true,messageIds};},
  provision:async(i)=>{events.push('provision');return {...echo(i,'provisioned'),actors};},
  bindConversation:async(i,x)=>{events.push('bind');assert.deepEqual(x,{conversation,actor:actors[0].owner,recipient:actors[1].owner});return {...echo(i,'bound'),...x};},
  arm:async(i,x)=>{events.push('arm');assert.equal(x.manifest.notices.length,5);assert.equal(x.manifest.actors.length,3);assert.ok(x.manifest.actors.every(a=>!Object.hasOwn(a,'accessToken')));scopeHash=x.scopeSha256;return {...echo(i,'armed'),scopeSha256:scopeHash,dm2InAppOnly:true,unrelatedDm2NoticeSuppressed:true,dm2OsOff:true,groupsOff:true};},
  physical:async(i,x)=>{events.push('physical');return {...echo(i,'physical'),message:x.message,sourcePresent:x.message!==messageIds[4],noticePresent:rows.has(x.message)};},
  cleanup:async(i,x)=>{events.push('cleanup');rows.clear();return {...echo(i,'sealed'),allGatesDark:true,originalPoliciesAndAclRestored:true,exactSourcesAndNoticesAbsent:true,syntheticSessionsRevoked:true,temporaryPrivilegesAbsent:true,noActiveLeases:true,physicalProofComplete:true};},
 };
 const fetchImpl=async(url,opt)=>{
  const actor=actors.find(a=>opt.headers.Authorization==='Bearer '+a.accessToken);assert.ok(actor);assert.equal(url.origin,origin);assert.equal(opt.redirect,'error');const p=url.pathname;
  events.push(p+':'+actor.slot+':'+opt.method);
  if(p==='/auth/v1/user')return Response.json({id:actor.owner});
  if(p.endsWith('/hoop_dm_open')){assert.equal(actor.slot,'A');return Response.json({kind:'direct',status:'pending',route:'request',member_id:actors[1].owner,conversation_id:conversation});}
  const payload=opt.body?JSON.parse(opt.body):{};
  if(p.endsWith('/hoop_dm_send')){assert.equal(actor.slot,'A');if(blocked)return Response.json({code:'42501'},{status:403});if(!muted)rows.set(payload.p_message_id,{id:payload.p_message_id,target_id:conversation,notification_type:accepted?'dm2_message':'dm2_request',target_type:'dm2_conversation',read_at:null});return Response.json({id:payload.p_message_id,conversation_id:payload.p_conversation_id,sender_id:actor.owner,body:payload.p_body,reply_to_id:payload.p_reply_to_id});}
  if(p.endsWith('/hoop_dm_accept')){assert.equal(actor.slot,'B');accepted=true;rows.delete(messageIds[0]);return Response.json(true);}
  if(p.endsWith('/hoop_dm_conversation_state')){assert.equal(actor.slot,'B');muted=payload.p_muted;return Response.json(true);}
  if(p.endsWith('/hoop_dm_block')){assert.equal(actor.slot,'B');blocked=true;rows.clear();return Response.json(true);}
  assert.equal(p,'/rest/v1/notifications');
  if(actor.slot!=='B')return Response.json([]);
  if(opt.method==='HEAD')return new Response(null,{headers:{'content-range':'*/'+[...rows.values()].filter(r=>r.read_at===null).length}});
  const rid=url.searchParams.get('id')?.slice(3),row=rows.get(rid);
  if(opt.method==='PATCH'){assert.ok(row&&row.read_at===null);assert.equal(url.searchParams.get('read_at'),'is.null');row.read_at=payload.read_at;return Response.json([{id:rid}]);}
  return Response.json(row?[row]:[]);
 };
 return {args:{env,permit,expiresAt,anonKey,adapter,fetchImpl,now},events,actors,messageIds};
}
test('complete offline DM2 orchestration proves signed recipient visibility only; cleanup once',async()=>{
 const f=fixture();assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'dm2_only_signed_and_physical_source_pass_cleanup_sealed'});assert.equal(f.events.filter(x=>x==='reserve').length,1);assert.equal(f.events.filter(x=>x==='cleanup').length,1);assert.equal(f.events.filter(x=>x.endsWith(':B:PATCH')).length,3);assert.ok(f.events.includes('/rest/v1/rpc/hoop_dm_block:B:POST'));
});
test('admission rejects wrong project, repo, actor, ref, attempt, environment, expired and service key before IO',async()=>{
 for(const mutate of [x=>x.env.HC_NOTIFICATION_PROJECT_REF='ucbdceaieyenljcwlhnj',x=>x.env.GITHUB_REPOSITORY_ID='1',x=>x.env.GITHUB_ACTOR_ID='1',x=>x.env.GITHUB_REF='refs/heads/review',x=>x.env.GITHUB_RUN_ATTEMPT='2',x=>x.env.HC_NOTIFICATION_ENVIRONMENT='hoopcheck-privacy-production',x=>x.expiresAt=new Date(now()-1).toISOString(),x=>x.anonKey=token({role:'service_role',ref:project}),x=>x.env.HC_NOTIFICATION_PRODUCTION_FALLBACK='true']){const f=fixture();mutate(f.args);assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_admission'});assert.equal(f.events.length,0);}
});
test('ambiguous reserve never retries, provisions or assumes clean',async()=>{const f=fixture();f.args.adapter.reserve=async()=>{f.events.push('reserve');throw Error('lost response');};assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_reserve_reconcile'});assert.deepEqual(f.events,['reserve']);});
test('reserve missing reviewer or exclusive writer proof holds before provisioning',async()=>{for(const k of ['reviewVerified','producerFencePresent','allNoticeGatesDark','groupsOff','dm2OsOff']){const f=fixture(),r=f.args.adapter.reserve;f.args.adapter.reserve=async x=>({...await r(x),[k]:false});assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_reserve_reconcile'});assert.deepEqual(f.events,['reserve']);}});
test('wrong session / failed provisioning after reserve calls exact cleanup once',async()=>{const f=fixture();f.actors[1].session=id(99);assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_proof_cleanup_sealed'});assert.deepEqual(f.events,['reserve','provision','cleanup']);});
test('ambiguous arm cleanup once and does not send messages',async()=>{const f=fixture();f.args.adapter.arm=async()=>{f.events.push('arm');throw Error('ambiguous scope');};assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_proof_cleanup_sealed'});assert.equal(f.events.filter(x=>x==='cleanup').length,1);assert.equal(f.events.filter(x=>x.includes('hoop_dm_send')).length,0);});
test('uncertain cleanup cannot mark proof successful',async()=>{const f=fixture();f.args.adapter.cleanup=async()=>{f.events.push('cleanup');throw Error('unknown');};assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_cleanup_reconcile'});assert.equal(f.events.filter(x=>x==='cleanup').length,1);});
test('foreign notice leak stops before mark-read and cleanup once',async()=>{const f=fixture(),original=f.args.fetchImpl;f.args.fetchImpl=async(url,opt)=>{if(url.pathname==='/rest/v1/notifications'&&opt.headers.Authorization==='Bearer '+f.actors[2].accessToken)return Response.json([{id:f.messageIds[0]}]);return original(url,opt);};assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_proof_cleanup_sealed'});assert.equal(f.events.filter(x=>x.endsWith(':B:PATCH')).length,0);assert.equal(f.events.filter(x=>x==='cleanup').length,1);});
test('every successful send verifies exact source fields; malformed muted response cannot pass vacuously',async()=>{for(const field of ['id','conversation_id','sender_id','body','reply_to_id']){const f=fixture(),original=f.args.fetchImpl;f.args.fetchImpl=async(url,opt)=>{const result=await original(url,opt);if(url.pathname.endsWith('/hoop_dm_send')&&JSON.parse(opt.body).p_message_id===f.messageIds[2]){const value=await result.json();if(field==='reply_to_id')delete value[field];else value[field]='wrong';return Response.json(value);}return result;};assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_proof_cleanup_sealed'});assert.equal(f.events.filter(x=>x.includes('hoop_dm_send')).length,3);assert.equal(f.events.filter(x=>x==='cleanup').length,1);}});
test('block must return boolean true; false/object stops before blocked-send assertion',async()=>{for(const wrong of [false,{ok:true}]){const f=fixture(),original=f.args.fetchImpl;f.args.fetchImpl=async(url,opt)=>{const result=await original(url,opt);return url.pathname.endsWith('/hoop_dm_block')?Response.json(wrong):result;};assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_proof_cleanup_sealed'});assert.equal(f.events.filter(x=>x.includes('hoop_dm_send')).length,4);assert.equal(f.events.filter(x=>x==='cleanup').length,1);}});
test('physical leaked muted notice or absent accepted source stops before positive claim',async()=>{for(const bad of ['noticePresent','sourcePresent']){const f=fixture(),old=f.args.adapter.physical;f.args.adapter.physical=async(i,x)=>{const p=await old(i,x);return x.message===f.messageIds[2]?{...p,[bad]:bad==='noticePresent'}:p;};assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_proof_cleanup_sealed'});assert.equal(f.events.filter(x=>x==='cleanup').length,1);}});

test('mismatched canonical DB permit expiry never provisions',async()=>{const f=fixture(),r=f.args.adapter.reserve;f.args.adapter.reserve=async i=>({...await r(i),expiresAt:new Date(now()+300000).toISOString()});assert.deepEqual(await runNotificationQualificationReview(f.args),{state:'held_reserve_reconcile'});assert.deepEqual(f.events,['reserve']);});

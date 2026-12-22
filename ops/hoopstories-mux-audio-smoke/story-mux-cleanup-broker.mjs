import {createStoryMuxCleanup,createStoryMuxCleanupBinding} from '../../lib/hoopfeed/story-mux-audio-cleanup.mjs';
import {createStoryCleanupWitness,createOriginalRunWitness} from './story-mux-cleanup-witness.mjs';
const repo='jacoriejay-afk/Hoopcheck',actor='336123767',repository='1398296057';
const ref='refs/heads/ops/hoopstories-mux-audio-test-20261222',workflow='.github/workflows/story-mux-audio-cleanup-once.yml',environment='hoopcheck-story-mux-cleanup-once',issuer='https://token.actions.githubusercontent.com',audience='urn:hoopcheck:build32:story-mux-audio-cleanup-once';
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x),hash=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x),uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const reject=()=>Error('Story cleanup held');
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}});
export function createStoryCleanupBroker({pin,verifyGithub,verifyReview,execute,now=Date.now}={}){
 if(!pin||!numeric(pin.cleanup_run)||!hash(pin.cleanup_sha)||!numeric(pin.cleanup_environment_id)||pin.cleanup_actor!==actor||!Number.isSafeInteger(pin.expires_ms)||![verifyGithub,verifyReview,execute,now].every(x=>typeof x==='function'))throw reject();
 const p=Object.freeze({...pin});
 return async req=>{try{
  if(req.method!=='POST'||new URL(req.url).search||now()>=p.expires_ms)throw reject();
  // No caller-supplied permit, provider identifiers or SQL. Empty body only.
  if(req.body){const rd=req.body.getReader();try{const v=await rd.read();if(!v.done)throw reject();}finally{void rd.cancel().catch(()=>{});rd.releaseLock();}}
  const t=req.headers.get('authorization');if(!t||t.length>10000||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t))throw reject();
  const c=await verifyGithub(t.slice(7),{issuer,audience,algorithms:['RS256']}),at=Math.floor(now()/1000);
  if(c?.iss!==issuer||c.aud!==audience||c.repository!==repo||c.repository_id!==repository||c.repository_owner_id!==actor||c.actor_id!==actor||c.sub!=='repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment||c.environment!==environment||c.ref!==ref||c.workflow_ref!==repo+'/'+workflow+'@'+ref||c.sha!==p.cleanup_sha||c.workflow_sha!==p.cleanup_sha||c.run_id!==p.cleanup_run||c.run_attempt!=='1'||c.event_name!=='workflow_dispatch'||c.runner_environment!=='github-hosted'||!Number.isSafeInteger(c.iat)||!Number.isSafeInteger(c.exp)||c.iat>at+5||c.iat<at-120||c.exp<=at||c.exp-c.iat>600)throw reject();
  const r=await verifyReview({run:p.cleanup_run,sha:p.cleanup_sha,ref,environmentId:p.cleanup_environment_id});
  if(r?.run!==p.cleanup_run||r.sha!==p.cleanup_sha||r.ref!==ref||r.environmentId!==p.cleanup_environment_id||r.actor!==actor||r.approved!==true||r.adminBypass!==false||now()>=p.expires_ms)throw reject();
  const x=await execute(p);if(!['asset_absence_observed','upload_cancel_observed'].includes(x?.state)||x.independent_absence!==true||x.privacy_complete!==false)throw reject();
  return send(200,{state:x.state,independent_absence:true,privacy_complete:false});
 }catch{return send(403,{state:'held'});}};
}
export function createStoryCleanupExecutor({pin,readCandidate,authorize,queryExecutor,env=process.env,fetcher=fetch,readOriginal=createOriginalRunWitness(),now=Date.now}={}){
 if(typeof queryExecutor!=='function'||!env.HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_ID||!env.HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_ID||env.HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_ID===env.HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_ID||!env.HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_SECRET||!env.HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_SECRET||env.HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_SECRET===env.HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_SECRET||env.HOOPCHECK_STORY_MUX_AUDIO_TEST_CLEANUP_ENABLED!=='true')throw reject();
 const p=Object.freeze({...pin}),witness=createStoryCleanupWitness({pin:p,readCandidate,authorize,env,fetcher,readOriginal,now});
 return async q=>{
  if(q.cleanup_run!==p.cleanup_run||q.cleanup_sha!==p.cleanup_sha||now()>=p.expires_ms)throw reject();
  const w=await witness();if(!uuid(w.witness_id)||!uuid(w.permit_id))throw reject();
  const binding=createStoryMuxCleanupBinding({query:queryExecutor,runner:{run:p.cleanup_run,revision:p.cleanup_sha,actor},witnessId:w.witness_id,permitId:w.permit_id});
  const permit=await binding.readStoppedPermit(w.permit_id);
  if(!permit||permit.job_id!==p.job_id||permit.video_sha256!==p.video_sha256||w.action!==(permit.stage===2?'cancel_upload':'delete_asset'))throw reject();
  const credentials=(kind)=>({HOOPCHECK_STORY_MUX_AUDIO_TEST_CLEANUP_ENABLED:'true',HOOPCHECK_STORY_MUX_TEST_TOKEN_ID:env['HOOPCHECK_STORY_MUX_'+kind+'_TOKEN_ID'],HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET:env['HOOPCHECK_STORY_MUX_'+kind+'_TOKEN_SECRET']});
  const readStoppedPermit=async id=>now()<p.expires_ms?binding.readStoppedPermit(id):null;
  const adapter=createStoryMuxCleanup({env:credentials('CLEANUP'),permit,readStoppedPermit,reserveCleanup:binding.reserveCleanup,fetcher});
  const result=await adapter.remove();
  const observer=createStoryMuxCleanup({env:credentials('READ_ONLY'),permit,readStoppedPermit,reserveCleanup:async()=>false,fetcher:(u,o)=>{if(o.method!=='GET')throw reject();return fetcher(u,o);}});
  if(await observer.verifyAbsence()!==result.state)throw reject();
  return {...result,independent_absence:true,privacy_complete:false};
 };
}

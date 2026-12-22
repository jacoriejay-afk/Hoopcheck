// Independent, read-only settlement witness. The cleanup executor is separate.
// Pin and transport are trusted broker inputs, never a caller's assertion.
import {createHash} from 'node:crypto';
import {Buffer} from "node:buffer";
import {createStoryMuxCleanup} from '../../lib/hoopfeed/story-mux-audio-cleanup.mjs';
const repo='jacoriejay-afk/Hoopcheck',actor='336123767',repository='1398296057';
const originalBranch='ops/hoopstories-mux-audio-test-20261222',originalWorkflow='.github/workflows/story-mux-audio-paid-smoke.yml';
const fail=()=>Error('Story cleanup witness held');
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
export function createOriginalRunWitness({fetcher=fetch,now=Date.now}={}){
 async function read(path){
  const url='https://api.github.com/repos/'+repo+path;
  const r=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  const rd=r.body?.getReader();if(!rd)throw fail();
  try{
   if(r.status!==200||r.redirected||r.url!==url||r.headers.get('link')!==null||!/^application\/json\b/i.test(r.headers.get('content-type')??''))throw fail();
   const chunks=[];let n=0;
   for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>65536)throw fail();chunks.push(value);}
   return JSON.parse(Buffer.concat(chunks,n).toString('utf8'));
  }finally{void rd.cancel().catch(()=>{});rd.releaseLock();}
 }
 return async p=>{
  if(!numeric(p?.original_run)||!numeric(p.original_environment_id)||!hash(p.original_sha))throw fail();
  const path='/actions/runs/'+p.original_run;
  const [r,j,a]=await Promise.all([read(path),read(path+'/attempts/1/jobs?per_page=100'),read(path+'/approvals')]);
  if(String(r.id)!==p.original_run||r.run_attempt!==1||r.status!=='completed'||!r.conclusion||r.event!=='workflow_dispatch'||r.path!==originalWorkflow||r.head_branch!==originalBranch||r.head_sha!==p.original_sha||String(r.repository?.id)!==repository||String(r.head_repository?.id)!==repository||String(r.actor?.id)!==actor||String(r.triggering_actor?.id)!==actor)throw fail();
  const x=j.jobs?.[0],ms=Date.parse(x?.completed_at);
  if(j.total_count!==1||j.jobs?.length!==1||x.name!=='protected-story-paid-smoke'||String(x.run_id)!==p.original_run||x.head_sha!==p.original_sha||x.status!=='completed'||!x.conclusion||!Number.isFinite(ms)||ms>now()-90000||x.steps?.filter(s=>s.name==='Run one isolated Story Mux test'&&s.status==='completed').length!==1)throw fail();
  const approvals=Array.isArray(a)&&a.filter(v=>v.environments?.some(e=>String(e.id)===p.original_environment_id&&e.name==='hoopcheck-story-mux-paid-smoke'));
  if(!approvals||approvals.length!==1||approvals[0].state!=='approved'||String(approvals[0].user?.id)!==actor)throw fail();
  return {completed_at:new Date(ms).toISOString(),job_id:String(x.id),run:p.original_run,sha:p.original_sha};
 };
}
export function createStoryCleanupWitness({pin,readCandidate,readOriginal,authorize,env=process.env,fetcher=fetch,now=Date.now}={}){
 if(pin?.project_ref!=='oibsppyngtbfaitlxlvl'||pin.environment_id!=='imgi34'||!uuid(pin.job_id)||!digest(pin.video_sha256)||!numeric(pin.original_run)||!hash(pin.original_sha)||!numeric(pin.original_environment_id)||!numeric(pin.cleanup_run)||pin.cleanup_run===pin.original_run||!hash(pin.cleanup_sha)||pin.cleanup_actor!==actor||!Number.isSafeInteger(pin.expires_ms)||!digest(pin.cleanup_plan_sha256)||![readCandidate,readOriginal,authorize,fetcher,now].every(x=>typeof x==='function'))throw fail();
 const p=Object.freeze({...pin});
 function matches(c){
  return c?.job_id===p.job_id&&c.video_sha256===p.video_sha256&&c.original_run===p.original_run&&c.original_sha===p.original_sha&&c.project_ref===p.project_ref&&c.environment_id===p.environment_id&&uuid(c.permit_id)&&Number.isFinite(Date.parse(c.stopped_at))&&Date.parse(c.stopped_at)<=now()-90000&&Number.isFinite(Date.parse(c.created_at));
 }
 return async()=>{
  if(now()>=p.expires_ms)throw fail();
  const c=await readCandidate(p);if(!matches(c))throw fail();
  const original=await readOriginal(p);
  if(original?.run!==p.original_run||original.sha!==p.original_sha||!numeric(original.job_id)||!Number.isFinite(Date.parse(original.completed_at))||Date.parse(original.completed_at)<Date.parse(c.created_at)||Date.parse(original.completed_at)>now()-90000)throw fail();
  const readStoppedPermit=async id=>{
   const x=await readCandidate(p);
   if(id!==c.permit_id||!matches(x)||JSON.stringify(x)!==JSON.stringify(c))return null;
   return {...x,inflight_settled:true};
  };
  const adapter=createStoryMuxCleanup({permit:c,readStoppedPermit,reserveCleanup:async()=>false,
   env:{HOOPCHECK_STORY_MUX_AUDIO_TEST_CLEANUP_ENABLED:'true',HOOPCHECK_STORY_MUX_TEST_TOKEN_ID:env.HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_ID,HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET:env.HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_SECRET},
   fetcher:(url,o)=>{if(o.method!=='GET')throw fail();return fetcher(url,o);}});
  const settled=await adapter.inspect();
  if(!await readStoppedPermit(c.permit_id)||now()>=p.expires_ms)throw fail();
  const settlement=createHash('sha256').update(JSON.stringify([p.cleanup_plan_sha256,original,c,settled,p.cleanup_run,p.cleanup_sha])).digest('hex');
  const witness=await authorize({permit_id:c.permit_id,original_run:p.original_run,original_sha:p.original_sha,cleanup_run:p.cleanup_run,cleanup_sha:p.cleanup_sha,cleanup_actor:p.cleanup_actor,review_ref:'story-cleanup-'+p.cleanup_run,settlement_sha256:settlement,completed_at:original.completed_at});
  if(!uuid(witness))throw fail();
  return {witness_id:witness,permit_id:c.permit_id,action:settled.action};
 };
}

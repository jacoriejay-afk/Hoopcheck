// REVIEW ONLY. Exact isolated protected cleanup relay. Never deploy without reviewed nonnull pin.
// Reuse the existing exactStoryReview verifier from 7e348947 with fixed target below.
const repo='jacoriejay-afk/Hoopcheck',actor='336123767',repository='1398296057';
const ref='refs/heads/main',workflow='.github/workflows/story-exact-storage-cleanup-once.yml',environment='hoopcheck-story-exact-cleanup-once',issuer='https://token.actions.githubusercontent.com',audience='urn:hoopcheck:build32:story-exact-storage-cleanup-once';
const manifest='500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9';
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x),hash=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x),uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const reject=()=>Error('Exact Story cleanup held');
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exactKeys=(x,a)=>obj(x)&&Object.keys(x).length===a.length&&a.every(k=>Object.hasOwn(x,k));
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}});
async function readBody(req){
 const r=req.body?.getReader();if(!r)throw reject();let n=0,s='';const d=new TextDecoder('utf-8',{fatal:true});
 try{for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;if(n>16384)throw reject();s+=d.decode(value,{stream:true});}s+=d.decode();return JSON.parse(s);}finally{void r.cancel().catch(()=>{});r.releaseLock();}
}
const base='select hoopcheck_story_inspection.';
export const EXACT_STORY_CLEANUP_SQL=Object.freeze({
 arm:base+'arm_exact_storage_cleanup_reservation($1::text,$2::text,$3::text,$4::timestamptz) AS result',
 claim:base+'claim_pinned_exact_storage_cleanup_reservation($1::text,$2::text,$3::text,$4::uuid) AS result',
 readback:base+'read_exact_storage_cleanup_reservation($1::text,$2::uuid) AS result',
 complete:base+'complete_exact_storage_cleanup_reservation($1::text,$2::uuid,$3::jsonb) AS result'
 });
export function createExactStoryStorageRelay({pin,verifyGithub,verifyReview,query,now=Date.now}={}){
 if(!pin||pin.project!=='oibsppyngtbfaitlxlvl'||pin.ref!==ref||pin.manifest!==manifest||!numeric(pin.run)||!hash(pin.sha)||!numeric(pin.environmentId)||!Number.isSafeInteger(pin.expiresMs)||![verifyGithub,verifyReview,query,now].every(x=>typeof x==='function'))throw reject();
 const p=Object.freeze({...pin}),ops=EXACT_STORY_CLEANUP_SQL;
 return async req=>{try{
  const at=Math.floor(now()/1000);
  if(req.method!=='POST'||new URL(req.url).search||now()>=p.expiresMs||!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))throw reject();
  const t=req.headers.get('authorization');if(!t||t.length>10000||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t))throw reject();
  const c=await verifyGithub(t.slice(7),{issuer,audience,algorithms:['RS256']});
  if(c?.iss!==issuer||c.aud!==audience||c.repository!==repo||c.repository_id!==repository||c.repository_owner_id!==actor||c.actor_id!==actor||c.sub!=='repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment||c.environment!==environment||c.ref!==ref||c.workflow_ref!==repo+'/'+workflow+'@'+ref||c.sha!==p.sha||c.workflow_sha!==p.sha||c.run_id!==p.run||c.run_attempt!=='1'||c.event_name!=='workflow_dispatch'||c.runner_environment!=='github-hosted'||!Number.isSafeInteger(c.iat)||!Number.isSafeInteger(c.exp)||c.iat>at+5||c.iat<at-120||c.exp<=at||c.exp-c.iat>600)throw reject();
  const b=await readBody(req);if(!obj(b)||!Object.hasOwn(ops,b.op))throw reject();
  let args;
  switch(b.op){
   case 'arm':if(!exactKeys(b,['op','expires_at'])||typeof b.expires_at!=='string'||!Number.isFinite(Date.parse(b.expires_at)))throw reject();args=[p.run,p.sha,manifest,b.expires_at];break;
   case 'claim':if(!exactKeys(b,['op','claim'])||!uuid(b.claim))throw reject();args=[p.run,p.sha,manifest,b.claim];break;
   case 'readback':if(!exactKeys(b,['op','claim'])||!uuid(b.claim))throw reject();args=[manifest,b.claim];break;
   case 'complete':if(!exactKeys(b,['op','claim','receipt'])||!uuid(b.claim)||!obj(b.receipt))throw reject();args=[manifest,b.claim,JSON.stringify(b.receipt)];break;
  }
  // Mandatory exact live read-only review witness for every operation; never bypass on API failures.
  const r=await verifyReview(p,b.op);
  if(r?.run!==p.run||r.sha!==p.sha||r.ref!==ref||r.environmentId!==p.environmentId||r.actor!==actor||r.approved!==true||r.adminBypass!==false||now()>=p.expiresMs)throw reject();
  const rows=await query(ops[b.op],args);if(!Array.isArray(rows)||rows.length!==1||!Object.hasOwn(rows[0],'result'))throw reject();
  const v=rows[0].result;
  if(b.op==='readback'?!(v===null||obj(v)):typeof v!=='boolean')throw reject();
  return send(200,{data:v});
 }catch{return send(403,{state:'held'});}};
}

function exactStoryReview({fetcher=fetch,audit=()=>{}}={},target){
 const {ref,workflow,environment,job,step}=target;
 let witnessed=null;
 const report=phase=>{witnessed=null;try{audit(phase);}catch{}throw reject();};
 async function get(path){
  const url='https://api.github.com/repos/'+repo+path;
  const r=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(r.status!==200||r.redirected||r.url!==url||r.headers.get('link')!==null||!/^application\/json\b/i.test(r.headers.get('content-type')??'')||!r.body)throw reject();
  const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>65536)throw reject();s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 return async (pin,op)=>{
  if(!numeric(pin?.run)||!numeric(pin.environmentId)||!hash(pin.sha)||pin.ref!==ref)throw reject();
  const p='/actions/runs/'+pin.run,branch=ref.slice(11);
  const checkJob=j=>{
   const own=j.jobs?.filter(x=>x.name===job);
   if(j.total_count!==1||j.jobs?.length!==1||own?.length!==1||own[0].status!=='in_progress'||own[0].head_sha!==pin.sha||String(own[0].run_id)!==pin.run||own[0].steps?.filter(x=>x.name===step&&x.status==='in_progress').length!==1)report('job_identity');
  };
  // A prior exact owner approval belongs to this immutable attempt. During
  // frequent pre-effect readbacks require fresh OIDC (checked by caller) and
  // a current active job/step API witness. Full environment/owner review is
  // repeated at every mutation (arm, claim, completion) and on cold start.
  // This avoids exhausting GitHub's unauthenticated request budget mid-delete.
  if(op==='readback'&&witnessed?.run===pin.run&&witnessed.sha===pin.sha&&witnessed.ref===ref&&witnessed.environmentId===pin.environmentId){
   checkJob(await get(p+'/attempts/1/jobs?per_page=100').catch(()=>report('api_jobs')));
   return witnessed;
  }
  const [run,j,approvals,e,policies]=await Promise.all([get(p).catch(()=>report('api_run')),get(p+'/attempts/1/jobs?per_page=100').catch(()=>report('api_jobs')),get(p+'/approvals').catch(()=>report('api_approvals')),get('/environments/'+environment).catch(()=>report('api_environment')),get('/environments/'+environment+'/deployment-branch-policies?per_page=100').catch(()=>report('api_branch_policy'))]);
  if(String(run.id)!==pin.run||run.run_attempt!==1||String(run.repository?.id)!==repository||String(run.head_repository?.id)!==repository||String(run.actor?.id)!==actor||String(run.triggering_actor?.id)!==actor||run.head_branch!==branch||run.head_sha!==pin.sha||run.event!=='workflow_dispatch'||run.path!==workflow||run.status!=='in_progress')report('run_identity');
  checkJob(j);
  const rules=e.protection_rules?.filter(x=>x.type==='required_reviewers');
  if(String(e.id)!==pin.environmentId||e.name!==environment||e.can_admins_bypass!==false||e.deployment_branch_policy?.custom_branch_policies!==true||e.deployment_branch_policy?.protected_branches!==false||rules?.length!==1||rules[0].reviewers?.length!==1||rules[0].reviewers[0].type!=='User'||String(rules[0].reviewers[0].reviewer?.id)!==actor||policies.total_count!==1||policies.branch_policies?.length!==1||policies.branch_policies[0].name!==branch||policies.branch_policies[0].type!=='branch')report('environment_policy');
  if(!Array.isArray(approvals))report('review_response');
  const reviews=approvals.filter(x=>x.environments?.some(y=>String(y.id)===pin.environmentId&&y.name===environment));
  if(reviews.length!==1||reviews[0].state!=='approved'||String(reviews[0].user?.id)!==actor)report('owner_review_record');
  witnessed=Object.freeze({run:pin.run,sha:pin.sha,ref,environmentId:pin.environmentId,actor,approved:true,adminBypass:false});
  return witnessed;
 };
}


export const exactStoryStorageReview=options=>exactStoryReview(options,{ref,workflow,environment,job:'cleanup',step:'Arm, claim, read back and run the one-shot exact Story cleanup (isolated project only)'});

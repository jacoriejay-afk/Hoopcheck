// No-spend only. No permit, Mux, Storage, provider credential, or mutation.
const repo='jacoriejay-afk/Hoopcheck',actor='336123767',repository='1398296057';
const ref='refs/heads/ops/hoopstories-mux-smoke-20261221',workflow='.github/workflows/story-mux-protected-preflight.yml';
const environment='hoopcheck-story-mux-smoke',issuer='https://token.actions.githubusercontent.com',audience='urn:hoopcheck:build32:story-mux-native-no-spend';
const send=(status,state)=>new Response(JSON.stringify({state}),{status,headers:{'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}});
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const reject=()=>Error('Story protected no-spend held');
async function emptyBody(req){
 const length=req.headers.get('content-length');
 if(length!==null&&length!=='0')return false;
 if(req.body===null)return true;
 const reader=req.body.getReader();
 try{for(let i=0;i<4;i++){const {done,value}=await reader.read();if(done)return true;if(value?.byteLength!==0)return false;}return false;}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createStoryProtectedPreflight({pin,verifyGithub,verifyReview,readHeld,audit=()=>{},now=()=>Math.floor(Date.now()/1000)}={}){
 if(pin?.project!=='oibsppyngtbfaitlxlvl'||pin.ref!==ref||!numeric(pin.run)||!numeric(pin.environmentId)||!hash(pin.sha)||!Number.isSafeInteger(pin.expiresAt)||![verifyGithub,verifyReview,readHeld,audit,now].every(x=>typeof x==='function'))throw reject();
 const exact=Object.freeze({...pin});
 return async req=>{
  let phase='request';
  const held=()=>{try{audit(phase);}catch{}return send(403,'held');};
  try{
   if(req.method!=='POST'||new URL(req.url).search||now()>=exact.expiresAt)return held();
   const t=req.headers.get('authorization');
   if(!t||t.length>10000||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t))return held();
   phase='github_signature';
   const c=await verifyGithub(t.slice(7),{issuer,audience,algorithms:['RS256']});
   phase='github_claims';
   const at=now();
   if(c?.iss!==issuer||c.aud!==audience||c.repository!==repo||c.repository_id!==repository||c.repository_owner_id!==actor||c.actor_id!==actor||c.sub!=='repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment
   ||c.environment!==environment||c.ref!==ref||c.workflow_ref!==repo+'/'+workflow+'@'+ref||c.sha!==exact.sha||c.workflow_sha!==exact.sha||c.run_id!==exact.run||c.run_attempt!=='1'||c.event_name!=='workflow_dispatch'||c.runner_environment!=='github-hosted'||!Number.isSafeInteger(c.iat)||!Number.isSafeInteger(c.exp)||c.iat>at+5||c.iat<at-120||c.exp<=at||c.exp-c.iat>600)return held();
   phase='empty_body';
   if(!await emptyBody(req))return held();
   phase='owner_review';
   const r=await verifyReview(exact);
   if(r?.run!==exact.run||r.sha!==exact.sha||r.ref!==ref||r.environmentId!==exact.environmentId||r.actor!==actor||r.approved!==true||r.adminBypass!==false||now()>=exact.expiresAt)return held();
   phase='native_readonly';
   const d=await readHeld();
   if(d?.state!=='story_mux_held_no_spend'||!['noJobs','noPermits','noBurns','noCleanupAuthorizations','allOff','rolesSafe','privilegesSafe'].every(k=>d[k]===true)||now()>=exact.expiresAt)return held();
   return send(200,'protected_story_test_held_verified_no_spend');
  }catch{return held();}
 };
}
// Independent GitHub API verification. No branch, environment, or review
// identity may be supplied in a request body; deployment pin supplies them.
export function exactStoryGithubReview({fetcher=fetch,audit=()=>{}}={}){
 const report=phase=>{try{audit(phase);}catch{}throw reject();};
 async function get(path){
  const url='https://api.github.com/repos/'+repo+path;
  const r=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(r.status!==200||r.redirected||r.url!==url||r.headers.get('link')!==null||!/^application\/json\b/i.test(r.headers.get('content-type')??'')||!r.body)throw reject();
  const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>65536)throw reject();s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 return async pin=>{
  if(!numeric(pin?.run)||!numeric(pin.environmentId)||!hash(pin.sha)||pin.ref!==ref)throw reject();
  const p='/actions/runs/'+pin.run,branch=ref.slice(11);
  const [run,j,approvals,e,policies]=await Promise.all([get(p).catch(()=>report('api_run')),get(p+'/attempts/1/jobs?per_page=100').catch(()=>report('api_jobs')),get(p+'/approvals').catch(()=>report('api_approvals')),get('/environments/'+environment).catch(()=>report('api_environment')),get('/environments/'+environment+'/deployment-branch-policies?per_page=100').catch(()=>report('api_branch_policy'))]);
  if(String(run.id)!==pin.run||run.run_attempt!==1||String(run.repository?.id)!==repository||String(run.head_repository?.id)!==repository||String(run.actor?.id)!==actor||String(run.triggering_actor?.id)!==actor||run.head_branch!==branch||run.head_sha!==pin.sha||run.event!=='workflow_dispatch'||run.path!==workflow||run.status!=='in_progress')report('run_identity');
  const own=j.jobs?.filter(x=>x.name==='protected-story-native-no-spend');
  if(j.total_count!==1||j.jobs?.length!==1||own?.length!==1||own[0].status!=='in_progress'||own[0].head_sha!==pin.sha||String(own[0].run_id)!==pin.run||own[0].steps?.filter(x=>x.name==='Verify isolated Story held capabilities'&&x.status==='in_progress').length!==1)report('job_identity');
  const rules=e.protection_rules?.filter(x=>x.type==='required_reviewers');
  if(String(e.id)!==pin.environmentId||e.name!==environment||e.can_admins_bypass!==false||e.deployment_branch_policy?.custom_branch_policies!==true||e.deployment_branch_policy?.protected_branches!==false||rules?.length!==1||rules[0].reviewers?.length!==1||rules[0].reviewers[0].type!=='User'||String(rules[0].reviewers[0].reviewer?.id)!==actor||policies.total_count!==1||policies.branch_policies?.length!==1||policies.branch_policies[0].name!==branch||policies.branch_policies[0].type!=='branch')report('environment_policy');
  if(!Array.isArray(approvals))report('review_response');
  const reviews=approvals.filter(x=>x.environments?.some(y=>String(y.id)===pin.environmentId&&y.name===environment));
  if(reviews.length!==1||reviews[0].state!=='approved'||String(reviews[0].user?.id)!==actor)report('owner_review_record');
  return {run:pin.run,sha:pin.sha,ref,environmentId:pin.environmentId,actor,approved:true,adminBypass:false};
 };
}

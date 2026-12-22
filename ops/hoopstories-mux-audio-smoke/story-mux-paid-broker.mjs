// REVIEW ONLY. Never deploy with the checked-in null pin. A distinct paid
// workflow, one-use native permit, exact synthetic fixture and cleanup plan
// are required. No Mux credentials, arbitrary SQL or production connection.
const repo='jacoriejay-afk/Hoopcheck',actor='336123767',repository='1398296057';
const ref='refs/heads/ops/hoopstories-mux-audio-test-20261222',workflow='.github/workflows/story-mux-audio-paid-smoke.yml';
const environment='hoopcheck-story-mux-paid-smoke',issuer='https://token.actions.githubusercontent.com',audience='urn:hoopcheck:build32:story-mux-audio-paid-once';
const project='oibsppyngtbfaitlxlvl';
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,120}$/.test(x);
const version=x=>typeof x==='string'&&x.length>0&&x.length<=1024;
const reject=()=>Error('Story protected paid attempt held');
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}});
const exactKeys=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fixtureKeys=['owner_id','job_id','fence','source_sha256','video_id','video_version','video_sha256','thumbnail_id','thumbnail_version','thumbnail_sha256','audio','duration_ms'];
function validatePin(pin){
 const f=pin?.fixture;
 if(pin?.project!==project||pin.ref!==ref||!numeric(pin.run)||!numeric(pin.environmentId)||!hash(pin.sha)||!Number.isSafeInteger(pin.expiresAt)||pin.max_us_cents!==100||pin.synthetic!==true||!sha(pin.cleanup_plan_sha256)||
 !exactKeys(f,fixtureKeys)||![f.owner_id,f.job_id,f.fence,f.video_id,f.thumbnail_id].every(uuid)||![f.source_sha256,f.video_sha256,f.thumbnail_sha256].every(sha)||!version(f.video_version)||!version(f.thumbnail_version)||f.audio!==true||f.job_id!=="6a2b35de-5e8a-495e-bf9f-d7c366661d24"||f.source_sha256!=="e7dc24cf74323572044531e61644270737a34d7d621381d69addcc64c0deceec"||f.video_sha256!=="a321de481cfd7e65136d2b9b60b3829d446bfb0ce74242b92595af5f99e061a4"||f.thumbnail_sha256!=="489a81605e518537a1125d7efee37d4121fc40c9ad98dbf0059982573f303306"||f.duration_ms!==4345)throw reject();
 return Object.freeze({...pin,fixture:Object.freeze({...f})});
}
async function readBody(req){
 if((req.headers.get('content-type')??'').split(';')[0]!=='application/json')throw reject();
 const len=req.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>2048))throw reject();
 const reader=req.body?.getReader();if(!reader)throw reject();
 try{
  const d=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
  for(let i=0;i<64;i++){const {done,value}=await reader.read();if(done)return JSON.parse(s+d.decode());n+=value.byteLength;if(n>2048)throw reject();s+=d.decode(value,{stream:true});}
  throw reject();
 }finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
}
function matchClaim(c,f){
 const base='story-processed/'+f.owner_id+'/'+f.job_id+'/'+f.fence+'/';
 return exactKeys(c,[...fixtureKeys.filter(k=>k!=='owner_id'),'state','scan_id','video_path','thumbnail_path','expires_at'])&&c?.state==='claimed'&&uuid(c.scan_id)&&fixtureKeys.filter(k=>k!=='owner_id').every(k=>c[k]===f[k])&&c.video_path===base+'video.mp4'&&c.thumbnail_path===base+'thumbnail.jpg'&&Number.isFinite(Date.parse(c.expires_at));
}
function matchPermit(a,c,cap){
 return exactKeys(a,['test_only','permit_id','job_id','scan_id','video_sha256','max_assets','max_moderation_jobs','max_question_jobs','max_us_cents','expires_at'])&&a?.test_only===true&&uuid(a.permit_id)&&a.job_id===c.job_id&&a.scan_id===c.scan_id&&a.video_sha256===c.video_sha256&&a.max_assets===1&&a.max_moderation_jobs===1&&a.max_question_jobs===1&&a.max_us_cents===cap&&Number.isFinite(Date.parse(a.expires_at))&&Date.parse(a.expires_at)<=Date.parse(c.expires_at);
}
export function createStoryPaidBroker({pin,verifyGithub,verifyReview,arm,reserve,stop,authorizeMedia,readMedia,now=()=>Math.floor(Date.now()/1000)}={}){
 const p=validatePin(pin);
 if(![verifyGithub,verifyReview,arm,reserve,stop,authorizeMedia,readMedia,now].every(x=>typeof x==='function'))throw reject();
 return async req=>{
  try{
   if(req.method!=='POST'||new URL(req.url).search||now()>=p.expiresAt)return send(403,{state:'held'});
   const t=req.headers.get('authorization');if(!t||t.length>10000||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t))throw reject();
   const c=await verifyGithub(t.slice(7),{issuer,audience,algorithms:['RS256']}),at=now();
   if(c?.iss!==issuer||c.aud!==audience||c.repository!==repo||c.repository_id!==repository||c.repository_owner_id!==actor||c.actor_id!==actor||
    c.sub!=='repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment||c.environment!==environment||c.ref!==ref||c.workflow_ref!==repo+'/'+workflow+'@'+ref||c.sha!==p.sha||c.workflow_sha!==p.sha||c.run_id!==p.run||c.run_attempt!=='1'||c.event_name!=='workflow_dispatch'||c.runner_environment!=='github-hosted'||!Number.isSafeInteger(c.iat)||!Number.isSafeInteger(c.exp)||c.iat>at+5||c.iat<at-120||c.exp<=at||c.exp-c.iat>600)throw reject();
   const b=await readBody(req);
   const r=await verifyReview(p);
   if(r?.run!==p.run||r.sha!==p.sha||r.ref!==ref||r.environmentId!==p.environmentId||r.actor!==actor||r.approved!==true||r.adminBypass!==false||now()>=p.expiresAt)throw reject();
   if(b?.op==='arm'&&exactKeys(b,['op'])){
    const result=await arm(p);
    if(!matchClaim(result?.claim,p.fixture)||!matchPermit(result?.approval,result.claim,p.max_us_cents))throw reject();
    return send(200,{state:'armed',claim:result.claim,approval:result.approval});
   }
   if(b?.op==='media'&&exactKeys(b,['op','permit_id','scan_id','kind'])&&uuid(b.permit_id)&&uuid(b.scan_id)&&['video','thumbnail'].includes(b.kind)){
    if(await authorizeMedia(p,b)!==true)throw reject();
    const media=await readMedia(p.fixture,b.kind);
    if(!(media instanceof Uint8Array)||media.byteLength<1||media.byteLength>(b.kind==='video'?10485760:1048576))throw reject();
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',media)),x=>x.toString(16).padStart(2,'0')).join('');
    if(digest!==p.fixture[b.kind+'_sha256']||await authorizeMedia(p,b)!==true||now()>=p.expiresAt)throw reject();
    return new Response(media,{status:200,headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
   }
   if(b?.op==='reserve'&&exactKeys(b,['op','permit_id','scan_id','stage','upload_id','asset_id','moderation_id'])&&uuid(b.permit_id)&&uuid(b.scan_id)){
    const stages={upload_create:[false,false,false],upload_transfer:[true,false,false],moderation_create:[true,true,false],policy_create:[true,true,true]};
    const expected=Object.hasOwn(stages,b.stage)?stages[b.stage]:null;
    if(!expected||![b.upload_id,b.asset_id,b.moderation_id].every((v,i)=>expected[i]?id(v):v===null))throw reject();
    if(await reserve(p,Object.freeze({...b}))!==true)throw reject();
    return send(200,{state:'reserved'});
   }
   if(b?.op==='stop'&&exactKeys(b,['op','permit_id'])&&uuid(b.permit_id)){
    if(await stop(p,b.permit_id)!==true)throw reject();
    return send(200,{state:'stopped'});
   }
   throw reject();
  }catch{return send(403,{state:'held'});}
 };
}
// Trusted native transaction factory; commit must complete before returning.
// role takes only static reviewed names; no caller-supplied SQL is accepted.
export function createStoryPaidNative({transaction}={}){
 if(typeof transaction!=='function')throw reject();
 const row=(r,k)=>Array.isArray(r)&&r.length===1?r[0]?.[k]:null;
 return Object.freeze({
  arm:p=>transaction(async tx=>{
   await tx.role('hoopcheck_story_machine_moderator');
   const claim=row(await tx.claim(p.fixture.job_id),'claim');
   if(!matchClaim(claim,p.fixture))throw reject();
   await tx.role('hoopcheck_story_mux_audio_test_admitter');
   const approval=row(await tx.arm([claim.job_id,claim.scan_id,claim.fence,claim.video_sha256,p.run,p.sha,actor,'story-review-'+p.run,p.max_us_cents]),'approval');
   if(!matchPermit(approval,claim,p.max_us_cents))throw reject();
   return {claim,approval};
  }),
  reserve:(p,b)=>transaction(async tx=>{
   await tx.role('hoopcheck_story_mux_audio_test_executor');
   return row(await tx.reserve([b.permit_id,p.fixture.job_id,b.scan_id,p.fixture.fence,p.fixture.video_sha256,p.run,p.sha,actor,p.max_us_cents,b.stage,b.upload_id,b.asset_id,b.moderation_id]),'reserved')===true;
  }),
  authorizeMedia:(p,b)=>transaction(async tx=>{
   await tx.role('hoopcheck_story_mux_audio_test_executor');
   return row(await tx.authorizeMedia([b.permit_id,p.fixture.job_id,b.scan_id,p.fixture.fence,p.fixture.video_sha256,p.run,p.sha,actor,p.max_us_cents]),'allowed')===true;
  }),
  stop:(p,permit)=>transaction(async tx=>{
   await tx.role('hoopcheck_story_mux_audio_test_stopper');
   return row(await tx.stop([permit,p.run,p.sha]),'stopped')===true;
  })
 });
}

function exactStoryReview({fetcher=fetch,audit=()=>{}}={},target){
 const {ref,workflow,environment,job,step}=target;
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
  const own=j.jobs?.filter(x=>x.name===job);
  if(j.total_count!==1||j.jobs?.length!==1||own?.length!==1||own[0].status!=='in_progress'||own[0].head_sha!==pin.sha||String(own[0].run_id)!==pin.run||own[0].steps?.filter(x=>x.name===step&&x.status==='in_progress').length!==1)report('job_identity');
  const rules=e.protection_rules?.filter(x=>x.type==='required_reviewers');
  if(String(e.id)!==pin.environmentId||e.name!==environment||e.can_admins_bypass!==false||e.deployment_branch_policy?.custom_branch_policies!==true||e.deployment_branch_policy?.protected_branches!==false||rules?.length!==1||rules[0].reviewers?.length!==1||rules[0].reviewers[0].type!=='User'||String(rules[0].reviewers[0].reviewer?.id)!==actor||policies.total_count!==1||policies.branch_policies?.length!==1||policies.branch_policies[0].name!==branch||policies.branch_policies[0].type!=='branch')report('environment_policy');
  if(!Array.isArray(approvals))report('review_response');
  const reviews=approvals.filter(x=>x.environments?.some(y=>String(y.id)===pin.environmentId&&y.name===environment));
  if(reviews.length!==1||reviews[0].state!=='approved'||String(reviews[0].user?.id)!==actor)report('owner_review_record');
  return {run:pin.run,sha:pin.sha,ref,environmentId:pin.environmentId,actor,approved:true,adminBypass:false};
 };
}

export const exactStoryPaidReview=options=>exactStoryReview(options,{ref,workflow,environment,job:'protected-story-paid-smoke',step:'Run one isolated Story Mux test'});
export const exactStoryCleanupReview=options=>exactStoryReview(options,{ref:'refs/heads/ops/hoopstories-mux-audio-test-20261222',workflow:'.github/workflows/story-mux-audio-cleanup-once.yml',environment:'hoopcheck-story-mux-cleanup-once',job:'protected-story-cleanup-once',step:'Run one isolated Story Mux cleanup'});

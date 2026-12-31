// Protected workflow entrypoint candidate. Never invoke locally or before
// the exact owner-reviewed workflow, private ledger and environment exist.
import postgres from 'postgres';
import {createHash} from 'node:crypto';
import {runHomeFeedReviewQualification} from './runner-review.mjs';
import {createProtectedReviewAdapter} from './arm-review.mjs';
import {createDormantRestoration} from './dormant-restore.mjs';
import {exactHomeFeedLedger} from './ledger.mjs';
import {readProtectedOriginPin,protectedRuntimeProbe} from './immutable-origin-pin.mjs';
const REPO='jacoriejay-afk/Hoopcheck',REPO_ID='1398296057',ACTOR='336123767',PROJECT='oibsppyngtbfaitlxlvl';
const ENVIRONMENT='hoopcheck-app-review-isolated',ENVIRONMENT_ID='32702899597',WORKFLOW='.github/workflows/app-review-home-feed-once.yml';
const JOB='qualify',STEP='Execute exact guarded App Review operation';
const check=v=>{if(!v)throw Error('App Review protected runner held');};
const numeric=x=>/^[1-9][0-9]{0,19}$/.test(x??'');
const sha=x=>/^[a-f0-9]{40}$/.test(x??'');
function protectedReview(token,vercelToken,vercelBypass){
 const root='https://api.github.com/repos/'+REPO;
 async function get(path){
  const url=root+path;
  const r=await fetch(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  check(r.status===200&&!r.redirected&&r.url===url&&r.headers.get('link')===null&&r.body);
  const reader=r.body.getReader();let bytes=0;const chunks=[];
  try {for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;check(bytes<=262144);chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 // Read-only exact Vercel Management API calls. The token is never sent to
 // an alias, generated deployment or Supabase and never needed for recovery.
 async function getVercel(path){
  check(typeof vercelToken==='string'&&vercelToken.length>20&&typeof path==='string'&&
   /^\/(?:v13\/deployments\/|v9\/projects\/|v8\/deployments\/)[A-Za-z0-9_.?&=/-]+$/.test(path));
  const url='https://api.vercel.com'+path;
  const r=await fetch(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+vercelToken,Accept:'application/json'}});
  check(r.status===200&&!r.redirected&&r.url===url&&r.body);
  const reader=r.body.getReader();let bytes=0;const chunks=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;check(bytes<=1048576);chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 const verify=async (i,{qualification=false}={})=>{
  check(numeric(i.run)&&sha(i.revision)&&i.environmentId===ENVIRONMENT_ID);
  const p='/actions/runs/'+i.run,e='/environments/'+ENVIRONMENT;
  const [run,job,approvals,env,branches]=await Promise.all([get(p),get(p+'/attempts/1/jobs?per_page=100'),get(p+'/approvals'),get(e),get(e+'/deployment-branch-policies?per_page=100')]);
  check(String(run.id)===i.run&&run.run_attempt===1&&String(run.repository?.id)===REPO_ID&&String(run.head_repository?.id)===REPO_ID&&String(run.actor?.id)===ACTOR&&String(run.triggering_actor?.id)===ACTOR&&run.head_branch==='main'&&run.head_sha===i.revision&&run.event==='workflow_dispatch'&&run.path===WORKFLOW&&run.status==='in_progress');
  const j=job.jobs?.filter(v=>v.name===JOB);
  check(job.total_count===1&&job.jobs?.length===1&&j?.length===1&&j[0].status==='in_progress'&&j[0].head_sha===i.revision&&String(j[0].run_id)===i.run&&j[0].steps?.filter(s=>s.name===STEP&&s.status==='in_progress').length===1);
  const rules=env.protection_rules?.filter(v=>v.type==='required_reviewers');
  check(String(env.id)===i.environmentId&&env.name===ENVIRONMENT&&env.can_admins_bypass===false&&env.deployment_branch_policy?.custom_branch_policies===true&&env.deployment_branch_policy?.protected_branches===false&&rules?.length===1&&rules[0].reviewers?.length===1&&rules[0].reviewers[0].type==='User'&&String(rules[0].reviewers[0].reviewer?.id)===ACTOR&&branches.total_count===1&&branches.branch_policies?.length===1&&branches.branch_policies[0].name==='main'&&branches.branch_policies[0].type==='branch');
  const reviews=Array.isArray(approvals)&&approvals.filter(a=>a.environments?.some(v=>String(v.id)===i.environmentId&&v.name===ENVIRONMENT));
  check(reviews.length===1&&reviews[0].state==='approved'&&String(reviews[0].user?.id)===ACTOR);
  // Read the exact environment's variables, never inherited repo/org vars or caller input.
  // Recovery must remain possible if the origin pin was revoked or removed.
  const originPin=qualification?await readProtectedOriginPin(get,e,i.environmentId,getVercel,protectedRuntimeProbe(fetch,vercelBypass),typeof vercelToken==='string'?createHash('sha256').update(vercelToken).digest('hex'):null):null;
  return Object.freeze({run:i.run,sha:i.revision,environmentId:i.environmentId,actor:ACTOR,approved:true,adminBypass:false,originPin});
 };
 const originalCompleted=async i=>{
  check(numeric(i.run)&&sha(i.revision));
  const r=await get('/actions/runs/'+i.run);
  check(String(r.id)===i.run&&r.status==='completed'&&r.run_attempt===1&&r.event==='workflow_dispatch'&&r.head_sha===i.revision&&r.head_branch==='main'&&r.path===WORKFLOW&&String(r.repository?.id)===REPO_ID&&String(r.head_repository?.id)===REPO_ID&&String(r.actor?.id)===ACTOR);
 };
 return {verify,originalCompleted};
}
async function main(){
 const env=process.env;
 check(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY===REPO&&env.GITHUB_REPOSITORY_ID===REPO_ID&&env.GITHUB_ACTOR_ID===ACTOR&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_WORKFLOW_REF===REPO+'/'+WORKFLOW+'@refs/heads/main'&&env.HC_APP_REVIEW_PROJECT_REF===PROJECT&&env.HC_APP_REVIEW_ENVIRONMENT_ID===ENVIRONMENT_ID);
 check(['qualify','recover'].includes(env.HC_APP_REVIEW_OPERATION));
 // Turning qualification OFF must never prevent restoring an already armed
 // exact terminal run. Recovery remains independently owner-reviewed.
 if(env.HC_APP_REVIEW_OPERATION==='qualify')check(env.HC_APP_REVIEW_QUALIFICATION_ENABLED==='true');
 const dbUrl=new URL(env.HC_APP_REVIEW_DB_URL);
 const direct=dbUrl.hostname==='db.'+PROJECT+'.supabase.co'&&decodeURIComponent(dbUrl.username)==='postgres'&&(!dbUrl.port||dbUrl.port==='5432');
 const pooler=dbUrl.hostname.endsWith('.pooler.supabase.com')&&dbUrl.hostname===env.HC_APP_REVIEW_POOLER_HOST&&decodeURIComponent(dbUrl.username)==='postgres.'+PROJECT&&dbUrl.port==='5432';
 check(['postgres:','postgresql:'].includes(dbUrl.protocol)&&(direct||pooler)&&dbUrl.password&&dbUrl.pathname==='/postgres'&&[...dbUrl.searchParams].every(([k,v])=>k==='sslmode'&&['require','verify-full'].includes(v))&&!dbUrl.hash);
 // The DB adapter independently pins the Test cluster identifier before
 // any effect; TLS must verify the server. Never log URL or secret values.
 dbUrl.search='';
 const db=postgres(dbUrl.toString(),{ssl:{rejectUnauthorized:true},max:1,connect_timeout:10,idle_timeout:10,prepare:false,onnotice:()=>{}});
 try{
  const token=env.HC_APP_REVIEW_GITHUB_READ_TOKEN;
  check(typeof token==='string'&&token.length>20);
  const review=protectedReview(token,env.HC_APP_REVIEW_VERCEL_READ_TOKEN,env.HC_APP_REVIEW_VERCEL_PROTECTION_BYPASS);
  if(env.HC_APP_REVIEW_OPERATION==='recover'){
   // Separate owner-reviewed recovery dispatch, bound to one immutable
   // original TERMINAL run and its exact ledger. No actors or provider calls.
   const original=JSON.parse(env.HC_APP_REVIEW_ORIGINAL_IDENTITY);
   check(original.run!==env.GITHUB_RUN_ID&&original.permit===env.HC_APP_REVIEW_PERMIT&&original.expiresAt===env.HC_APP_REVIEW_EXPIRES_AT&&original.environmentId===env.HC_APP_REVIEW_ENVIRONMENT_ID);
   await review.verify({run:env.GITHUB_RUN_ID,revision:env.GITHUB_SHA,environmentId:env.HC_APP_REVIEW_ENVIRONMENT_ID});
   await review.originalCompleted(original);
   const restore=createDormantRestoration({db,ledger:exactHomeFeedLedger});
   const a=await restore.restoreOrReconcile(original,{restorationSha256:env.HC_APP_REVIEW_RESTORATION_SHA256});
   const b=await restore.inspectRestoration(original,{restorationSha256:env.HC_APP_REVIEW_RESTORATION_SHA256});
   check(a.state==='restored'&&b.state==='restored'&&b.catalogVerified===true);
   console.log('exact_original_restored_without_requalification');return;
  }
  const manifest=JSON.parse(env.HC_APP_REVIEW_MANIFEST),actors=JSON.parse(env.HC_APP_REVIEW_ACTORS);
  const adapter=createProtectedReviewAdapter({db,actors,anonKey:env.HC_APP_REVIEW_ANON_KEY,fetchImpl:fetch,verifyProtectedReview:review.verify,ownerApprovalSha256:env.HC_APP_REVIEW_OWNER_APPROVAL_SHA256,generationKey:env.HC_APP_REVIEW_GENERATION_KEY});
  const result=await runHomeFeedReviewQualification({env,permit:env.HC_APP_REVIEW_PERMIT,expiresAt:env.HC_APP_REVIEW_EXPIRES_AT,manifest,anonKey:env.HC_APP_REVIEW_ANON_KEY,actors,adapter,fetchImpl:fetch});
  console.log(result.state);
  if(result.state!=='signed_home_feed_pass_restored')process.exitCode=1;
 }finally{await db.end({timeout:3});}
}
main().catch(()=>{console.log('held_protected_entry');process.exitCode=1;});

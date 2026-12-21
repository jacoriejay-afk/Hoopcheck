// No GitHub token. Read public repository metadata from fixed paths only.
// No workflow dispatch/review, settings write, or provider calls.
const github="https://api.github.com";
const repo="/repos/jacoriejay-afk/Hoopcheck";
const environment="hoopcheck-mux-smoke";
const ops="ops/hoopreels-mux-smoke-20261215";
const workflow=".github/workflows/reviewed-reel-isolated-worker.yml";
const envId=30875582125,reviewerId=336123767,repoId=1398296057;
const origin="https://oibsppyngtbfaitlxlvl.supabase.co";
const id=/^[1-9][0-9]{0,19}$/,sha=/^[a-f0-9]{40}$/;
async function json(request,path){
 const url=github+path;
 const res=await request(url,{method:"GET",headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"},
  cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4500)});
 if(res?.status!==200||res.redirected||res.url!==url||!/^application\/json\b/i.test(res.headers.get("content-type")??""))throw Error();
 const max=196608,len=res.headers.get("content-length");
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>max))throw Error();
 const reader=res.body?.getReader();if(!reader)throw Error();let size=0,body="";
 const dec=new TextDecoder("utf-8",{fatal:true});
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error();
  body+=dec.decode(value,{stream:true});}
  return JSON.parse(body+dec.decode());
 }finally{await reader.cancel().catch(()=>{});}
}
export function makeProtectedReviewVerifier({request,readFixtureEvidence}={}){
 if(typeof request!=="function"||typeof readFixtureEvidence!=="function")throw Error("Missing approved verifier dependencies");
 return async pin=>{
  try{
   if(pin?.origin!==origin||!id.test(pin.runId??"")||!id.test(pin.actorId??"")||
      !sha.test(pin.workflowSha??"")||!sha.test(pin.fixtureSourceSha??""))return null;
   const ep=repo+"/environments/"+environment,rp=repo+"/actions/runs/"+pin.runId;
   const [env,policy,run,reviews]=await Promise.all([ep,ep+"/deployment-branch-policies",rp,rp+"/approvals"].map(p=>json(request,p)));
   const only=env?.protection_rules?.filter(x=>x?.type==="required_reviewers"),reviewers=only?.[0]?.reviewers;
   if(env?.id!==envId||env.name!==environment||env.can_admins_bypass!==false||
      env.deployment_branch_policy?.custom_branch_policies!==true||env.deployment_branch_policy?.protected_branches!==false||
      only?.length!==1||reviewers?.length!==1||reviewers[0].type!=="User"||reviewers[0].reviewer?.id!==reviewerId||
      policy?.total_count!==1||policy.branch_policies?.length!==1||policy.branch_policies[0].name!==ops||policy.branch_policies[0].type!=="branch"||
      String(run?.id)!==pin.runId||run.run_attempt!==1||run.event!=="workflow_dispatch"||run.status!=="in_progress"||
      run.head_branch!==ops||run.head_sha!==pin.workflowSha||run.path!==workflow||
      run.repository?.id!==repoId||run.head_repository?.id!==repoId||String(run.actor?.id)!==pin.actorId||
      !Array.isArray(reviews)||reviews.length!==1||reviews[0]?.state!=="approved"||reviews[0].user?.id!==reviewerId||
      reviews[0].environments?.length!==1||reviews[0].environments[0].id!==envId||
      reviews[0].environments[0].name!==environment)return null;
   const fixture=await readFixtureEvidence(pin);
   if(fixture?.fixtureSourceSha!==pin.fixtureSourceSha||fixture?.origin!==origin||
      fixture.confirmedRecovery!==true||fixture.muxVideoTestCostMicrousd!==0||fixture.maxModerationMicrousd!==3000||
      fixture.maxClipMs!==10000||fixture.maxAssets!==1||fixture.maxJobs!==1||fixture.maxFrames!==3||
      fixture.maxMicrousd!==1000000)return null;
   return {origin,repository:"jacoriejay-afk/Hoopcheck",runId:pin.runId,workflowSha:pin.workflowSha,
    fixtureSourceSha:pin.fixtureSourceSha,approvedEnvironment:true,adminBypass:false,
    confirmedRecovery:true,muxVideoTestCostMicrousd:0,maxModerationMicrousd:3000,maxClipMs:10000,maxAssets:1,maxJobs:1,
    maxFrames:3,maxMicrousd:1000000,
    review:Object.freeze({environment_id:String(envId),reviewer_id:String(reviewerId),deployment_ref:"refs/heads/"+ops,
     run_id:pin.runId,workflow_sha:pin.workflowSha,fixture_source_sha:pin.fixtureSourceSha,can_admins_bypass:false,approved:true})};
  }catch{return null;}
 };
}

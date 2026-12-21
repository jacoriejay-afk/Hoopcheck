// Review-only: joins the protected runner's existing exact binding to the
// dedicated database permit. This module has no keys, network, or side effects.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha=/^[a-f0-9]{40}$/;
const fixtureHash=/^[a-f0-9]{64}$/;
const testId=/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/;
const isolatedOrigin="https://oibsppyngtbfaitlxlvl.supabase.co";
const runnerRepo="jacoriejay-afk/Hoopcheck";
export function makeIsolatedPermitConnector({pin,validateGitHub,verifyApproval,reserveCommitted,now}={}){
 if(pin?.origin!==isolatedOrigin||!uuid.test(pin.reel??"")||!uuid.test(pin.fence??"")||
    !testId.test(pin.project??"")||!sha.test(pin.fixtureSourceSha??"")||
    !/^[1-9][0-9]{0,19}$/.test(pin.actorId??"")||
    ![validateGitHub,verifyApproval,reserveCommitted,now].every(x=>typeof x==="function"))throw Error("Invalid isolated permit binding");
 const exact=Object.freeze({...pin});
 return async function claimResolved(request,claims){
  try{
   if(!request||Object.keys(request).length!==3||request.operation!=="claim_launch"||
      request.reel!==exact.reel||request.fence!==exact.fence||
      validateGitHub(claims,exact,now())!==true||
      claims.actor_id!==exact.actorId||
      typeof claims.jti!=="string"||! /^[A-Za-z0-9._:-]{16,128}$/.test(claims.jti))return "held";
   // Approval and checkout attestation come from the trusted operator, not a
   // workflow input. The same run must match an existing protected approval.
   const trusted=await verifyApproval(exact);
   if(trusted?.origin!==isolatedOrigin||trusted.repository!==runnerRepo||
      trusted.runId!==exact.runId||trusted.workflowSha!==exact.workflowSha||
      trusted.fixtureSourceSha!==exact.fixtureSourceSha||trusted.approvedEnvironment!==true||
      trusted.adminBypass!==false||trusted.confirmedRecovery!==true||
      trusted.muxVideoTestCostMicrousd!==0||trusted.maxModerationMicrousd!==3000||
      trusted.maxClipMs!==10000||trusted.maxAssets!==1||trusted.maxJobs!==1||trusted.maxFrames!==3||
      trusted.maxMicrousd!==1000000||trusted.review?.environment_id!=="30875582125"||
      trusted.review?.reviewer_id!=="336123767"||trusted.review?.deployment_ref!=="refs/heads/ops/hoopreels-mux-smoke-20261215"||
      trusted.review?.run_id!==exact.runId||trusted.review?.workflow_sha!==exact.workflowSha||
      trusted.review?.fixture_source_sha!==exact.fixtureSourceSha||trusted.review?.can_admins_bypass!==false||trusted.review?.approved!==true)return "held";
   const keys=["iss","aud","sub","repository_id","repository_owner_id","environment","event_name","ref_type",
     "ref","workflow_ref","workflow_sha","sha","run_attempt","run_id","actor_id","iat","exp","jti"];
   const context=Object.fromEntries(keys.map(k=>[k,claims[k]]));
   context.verified_fixture_source_sha=trusted.fixtureSourceSha;
   context.verified_environment_review=trusted.review;
   // resolve only after COMMIT. No permit ID, raw SQL error or token leaves
   // this boundary. If the commit response is lost it cannot authorize POST.
   return uuid.test(await reserveCommitted(exact.reel,exact.fence,exact.project,context)??"")?"launch_committed":"held";
  }catch{return "held";}
 };
}

// Instantiate inside the reviewed single worker run. Bind first, obtain the
// durable one-use permit second, advance the existing DB CAS last. Only a
// fresh confirmed permit plus successful CAS allows one provider create call.
export function oneDirectMuxLaunchInRun({reel,fence,sha256,bindExact,claimLaunch,advanceCreating}={}){
 if(!uuid.test(reel??"")||!uuid.test(fence??"")||!fixtureHash.test(sha256??"")||
    ![bindExact,claimLaunch,advanceCreating].every(x=>typeof x==="function"))throw Error("Invalid test run binding");
 let requested=false,armed=false,spent=false;
 return Object.freeze({
  async enterCreating(lease){
   if(requested||lease?.reel!==reel||lease.fence!==fence||lease.sha256!==sha256)return false;
   requested=true;
   try {
    if(await bindExact(reel,fence)!==true)return false;
    if(await claimLaunch({operation:"claim_launch",reel,fence})!=="launch_committed")return false;
    if(await advanceCreating(reel,fence,sha256)!==true)return false;
    armed=true;
    return true;
   }catch{return false;}
  },
  takeProviderCreate(subject){
   if(!armed||spent||subject!==reel)return false;
   spent=true;
   return true;
  }
 });
}

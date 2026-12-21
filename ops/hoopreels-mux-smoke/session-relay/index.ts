import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {fixedProtectedCleanupTransaction} from "./fixed-cleanup-transaction.mjs";
import {ghIssuer,ghAudience,approvedMuxRecoveryRunner} from "./claims.mjs";
import {managedIsolatedKeys} from "./managed-test-keys.mjs";
import {verifyProtectedGitHubOidc} from "./verify-github-oidc.mjs";
import {makeProtectedReviewVerifier} from "./review-verifier.mjs";
const origin=Deno.env.get("SUPABASE_URL"),expectedOrigin="https://oibsppyngtbfaitlxlvl.supabase.co";
const fixtureSourceSha="2ca0d10b0af81b327e449c3df448573396cf65eb";

const reel="54acd730-37b6-4cc8-8843-3a6c78204ef6",draft="a4afd916-cc0d-4206-96d9-870d01159379";
const subjects=[
 ["efd4133f-bf5f-4d86-9ab5-f3e8b503831e","hc32-2c26abac-0394-497a-ab92-b7bcccec16e3@example.invalid"],
 ["baf7eb20-660e-4cdb-8c3c-552af3e9ec62","hc32-8e81481c-119a-49f4-8202-f5776594a89d@example.invalid"]
];
const check=x=>{if(!x)throw Error("held")};
const reply=(state,status)=>Response.json({state},{status,headers:{"Cache-Control":"no-store"}});
 const scope=fixedProtectedCleanupTransaction({projectOrigin:origin,connectionUrl:Deno.env.get("SUPABASE_DB_URL"),postgres});
 const review=makeProtectedReviewVerifier({request:fetch,readFixtureEvidence:async p=>p?.origin===expectedOrigin&&p.fixtureSourceSha===fixtureSourceSha?{
  origin:expectedOrigin,fixtureSourceSha,confirmedRecovery:true,muxVideoTestCostMicrousd:0,maxModerationMicrousd:3000,maxClipMs:10000,maxAssets:1,maxJobs:1,maxFrames:3,maxMicrousd:1000000
 }:null});

Deno.serve(async req=>{
 const sessions=[];
 try{
  check(origin===expectedOrigin&&req.method==="POST"&&req.headers.get("content-type")==="application/json");
  const auth=req.headers.get("authorization")||"";
  check(auth.length<10000&&/^Bearer [\w.-]+$/.test(auth));
  const jwt=await verifyProtectedGitHubOidc(auth.slice(7),{issuer:ghIssuer,audience:ghAudience,algorithms:["RS256"]});
  check(jwt.actor_id==="336123767"&&/^\d{1,20}$/.test(jwt.run_id)&&/^[0-9a-f]{40}$/.test(jwt.workflow_sha));
  const input=await req.json();
  check(Object.keys(input).length===2&&input.reel===reel&&["sessions","withdraw"].includes(input.operation));
  const pre=input.operation==="sessions";
  const pin=pre?await scope(t=>t`select hoopcheck_reel_submission_private.read_direct_mux_test_launch_pin() as value`):
    await scope(t=>t`select hoopcheck_reel_submission_private.read_protected_test_mux_stop_pin(${reel}::uuid,${jwt.run_id}::text,${jwt.actor_id}::text,${jwt.workflow_sha}::text) as value`);
  const current=()=>pin?.reel===reel&&(!pre||pin.fence==="d8ee5bf0-d382-4a77-a89b-9333657f4db5")&&pin.fixtureId===reel&&pin.actorId===jwt.actor_id&&pin.fixtureSourceSha===fixtureSourceSha&&pin.project==="imgi34"&&approvedMuxRecoveryRunner(jwt,pin,Math.floor(Date.now()/1000));
  check(current());
  const proof=await review(pin);
  check(current()&&proof?.approvedEnvironment===true&&proof.adminBypass===false&&proof.runId===jwt.run_id&&proof.workflowSha===jwt.workflow_sha&&proof.review?.approved===true&&proof.review.environment_id==="30875582125");
  const keys=managedIsolatedKeys(n=>Deno.env.get(n));check(keys);
  async function call(path,body,key,token){
   check(current());
   const res=await fetch(origin+path,{method:body?"POST":"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000),
    headers:{apikey:key,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:body?JSON.stringify(body):undefined});
   check(res.ok);return res.json();
  }
  const pub=keys.publishable,priv=keys.secret;
  async function login([id,email]){
   const matches=u=>u?.id===id&&u.email===email&&u.app_metadata?.hc32_fixture===draft&&!u.is_anonymous&&u.email_confirmed_at;
   check(matches(await call("/auth/v1/admin/users/"+id,null,priv)));
   const link=await call("/auth/v1/admin/generate_link",{type:"magiclink",email},priv);
   check(matches(link)&&link.hashed_token);
   const user=await call("/auth/v1/verify",{type:"magiclink",token_hash:link.hashed_token},pub);
   const token=user.access_token;check(token);sessions.push(token);
   check(matches(await call("/auth/v1/user",null,pub,token)));
   check(await call("/rest/v1/rpc/confirm_active_account_session",{},pub,token)===true);
   return token;
  }
  try{
   const owner=await login(subjects[0]);
   if(pre){
    const other=await login(subjects[1]);
    check(other!==owner&&current());
    const path="/storage/v1/object/authenticated/hoopreels-private-drafts/"+subjects[0][0]+"/"+draft+".mp4";
    const read=token=>fetch(origin+path,{headers:{apikey:pub,authorization:"Bearer "+token},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
    for(const token of [owner,other]){
     const denied=await read(token);
     if(denied.status===400){
      const err=await denied.json();
      check(["NoSuchKey","not_found","Unauthorized"].includes(err.error)||String(err.statusCode)==="404");
     }else{await denied.body?.cancel();check([403,404].includes(denied.status));}
    }
   }else{
    const stop=await scope(t=>t`select hoopcheck_reel_submission_private.stop_protected_test_mux_processing(${reel}::uuid,${jwt.run_id}::text,${jwt.actor_id}::text,${jwt.workflow_sha}::text) as value`);
    check(stop?.reel===reel&&stop.processingOff===true&&stop.newWorkOff===true&&stop.publicationOff===true);
    check(await call("/rest/v1/rpc/withdraw_my_direct_reel_draft",{p_draft:draft},pub,owner)===true);
   }
  }finally{
   const closed=await Promise.allSettled(sessions.map(token=>fetch(origin+"/auth/v1/logout?scope=local",{method:"POST",headers:{apikey:pub,authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(5000)})));
   check(closed.every(x=>x.status==="fulfilled"&&x.value.ok));
  }
  check(current());return reply(pre?"sessions_verified":"withdrawn",200);
 }catch{return reply("held",403)}
});

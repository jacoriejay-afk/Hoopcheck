import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createProtectedHostedCleanupClient as create} from './protected-hosted-cleanup-client.mjs';
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),reel=id(1),fence=id(2), cleanup_fence=id(3);
const repo="jacoriejay-afk/Hoopcheck",ref="refs/heads/ops/hoopreels-mux-smoke-20261215",sha="a".repeat(40);
const exactEnv={GITHUB_ACTIONS:"true",RUNNER_ENVIRONMENT:"github-hosted",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_REPOSITORY:repo,
 GITHUB_REPOSITORY_ID:"1398296057",GITHUB_REPOSITORY_OWNER_ID:"336123767",GITHUB_ACTOR_ID:"336123767",GITHUB_REF:ref,
 GITHUB_WORKFLOW_REF:repo+"/.github/workflows/reviewed-reel-isolated-worker.yml@"+ref,GITHUB_SHA:sha,GITHUB_WORKFLOW_SHA:sha,GITHUB_RUN_ATTEMPT:"1",
 GITHUB_RUN_ID:"224455",ACTIONS_ID_TOKEN_REQUEST_URL:"https://fixture.actions.githubusercontent.com/oidc",ACTIONS_ID_TOKEN_REQUEST_TOKEN:"fixture-only"};
function fixture(o={}){
 const trace=[];
 const c=create({env:{...exactEnv,...o.env},reel,fence,request:async (url,init)=>{
  let body;
  if(url.startsWith("https://fixture.actions.githubusercontent.com")){
   assert.equal(new URL(url).searchParams.get("audience"),"urn:hoopcheck:build32:mux-cleanup");
   assert.equal(init.method,"GET");body={value:"fixture.signed.token"};
  }else{
   assert.equal(url,"https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/reel-mux-protected-closure");
   assert.equal(init.method,"POST");const ask=JSON.parse(init.body);trace.push(ask.operation);
   assert.equal(ask.reel,reel);assert.equal(ask.fence,fence);
   switch(ask.operation){
    case "claim_mux":
     if(o.lost)throw Error("unknown");
     body={state:"claimed",lease:{reel_id:reel,fence,cleanup_fence,project_binding:"imgi34",test_asset:true}};break;
    case "verify_mux": assert.equal(ask.cleanupFence,cleanup_fence);body={state:"verified"};break;
    case "confirm_mux": assert.equal(ask.cleanupFence,cleanup_fence);body={state:"confirmed"};break;
    case "close_raw": assert.deepEqual(Object.keys(ask).sort(),["fence","operation","reel"]);body={state:"closed"};break;
    default:throw Error("operation forbidden");
   }
  }
  const r=Response.json(body);Object.defineProperty(r,"url",{value:url});return r;
 }});
 return {c,trace};
}
test("only separate protected cleanup workflow is admitted",()=>{
 for(const env of [{GITHUB_WORKFLOW_REF:exactEnv.GITHUB_WORKFLOW_REF.replace("worker","other")},{GITHUB_REF:"refs/heads/main"},{GITHUB_RUN_ATTEMPT:"2"},{GITHUB_ACTOR_ID:"123"}])
  assert.throws(()=>fixture({env}));
});
test("one Mux cleanup claim and exact scoped verify/confirm/raw operations",async()=>{
 const {c,trace}=fixture(),j=await c.db.claim(reel);
 await assert.rejects(c.db.claim(reel));assert.equal(await c.db.verify({...j,cleanup_fence:id(8)}),false);assert.equal(await c.db.verify(j),true);
 assert.equal(await c.db.confirm(j,{asset:"absent_confirmed"}),true);await assert.rejects(c.db.confirm(j,{}));
 assert.equal(await c.finishRaw(),true);await assert.rejects(c.finishRaw());
 assert.deepEqual(trace,["claim_mux","verify_mux","confirm_mux","close_raw"]);
});
test("unknown claim is not retried and no provider action is authorized",async()=>{
 const f=fixture({lost:true});await assert.rejects(f.c.db.claim(reel));await assert.rejects(f.c.db.claim(reel));assert.deepEqual(f.trace,["claim_mux"]);
});

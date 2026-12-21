import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createProtectedStopRelay as create} from './protected-stop-relay.mjs';
import {ghIssuer,ghAudience,ghRepository,ghEnvironment,ghRef,ghWorkflow,isolatedOrigin} from './claims.mjs';
const reel="00000000-0000-4000-8000-000000000001",workflowSha="f".repeat(40),runId="1234567",actorId="336123767";
const jwt={iss:ghIssuer,aud:ghAudience,sub:"repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:"+ghEnvironment,repository:ghRepository,
 environment:ghEnvironment,ref:ghRef,repository_id:"1398296057",repository_owner_id:"336123767",ref_type:"branch",event_name:"workflow_dispatch",
 runner_environment:"github-hosted",workflow_ref:ghRepository+"/"+ghWorkflow+"@"+ghRef,workflow_sha:workflowSha,sha:workflowSha,
 run_id:runId,run_attempt:"1",actor_id:actorId,iat:95,nbf:95,exp:170};
function fixture(o={}){
 const calls=[];
 const pin={origin:isolatedOrigin,reel,fixtureId:reel,runId,actorId,workflowSha,fixtureSourceSha:"2ca0d10b0af81b327e449c3df448573396cf65eb",project:"imgi34",expiresAt:200,...o.pin};
 const relay=create({origin:isolatedOrigin,now:()=>o.expired?210:100,verifyOidc:async()=>({...jwt,...o.jwt}),
  readStopPin:async()=>pin,review:async()=>({approvedEnvironment:!o.unapproved,adminBypass:false,runId,workflowSha,review:{environment_id:"30875582125",approved:true}}),
  haltExact:async(...a)=>{calls.push(a);return {reel,originatingRun:runId,project:"oibsppyngtbfaitlxlvl",processingOff:!o.active,publicationOff:true,newWorkOff:true};}
 });
 return {relay,calls};
}
const req=body=>new Request(isolatedOrigin,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer isolated.stop.fixture"},body:JSON.stringify(body)});
test("exact approved original runner gets only Test stop receipt",async()=>{
 const f=fixture(),r=await f.relay(req({reel}));assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{reel,originatingRun:runId,project:"oibsppyngtbfaitlxlvl",processingOff:true,publicationOff:true,newWorkOff:true});
 assert.deepEqual(f.calls,[[reel,runId,actorId,workflowSha]]);
});
test("wrong role/scope or expired stop window never reaches halt",async()=>{
 for(const o of [{jwt:{run_id:"54321"}},{jwt:{actor_id:"1"}},{pin:{project:"foreign"}},{unapproved:true},{expired:true}]){
  const f=fixture(o);assert.equal((await f.relay(req({reel}))).status,403);assert.deepEqual(f.calls,[]);
 }
});
test("additional params or failed stop receipt never produce success",async()=>{
 const f=fixture(),g=fixture({active:true});assert.equal((await f.relay(req({reel,origin:"not authorized"}))).status,403);assert.deepEqual(f.calls,[]);
 assert.equal((await g.relay(req({reel}))).status,403);
});

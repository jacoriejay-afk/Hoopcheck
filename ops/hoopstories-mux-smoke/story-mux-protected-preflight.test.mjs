import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStoryProtectedPreflight,exactStoryGithubReview} from './story-mux-protected-preflight.mjs';
const now=()=>1797850000,ref='refs/heads/ops/hoopstories-mux-smoke-20261221',repo='jacoriejay-afk/Hoopcheck',environment='hoopcheck-story-mux-smoke';
const pin={project:'oibsppyngtbfaitlxlvl',ref,run:'12345',sha:'a'.repeat(40),environmentId:'123456',expiresAt:now()+60};
const claims={iss:'https://token.actions.githubusercontent.com',aud:'urn:hoopcheck:build32:story-mux-native-no-spend',repository:repo,repository_id:'1398296057',repository_owner_id:'336123767',actor_id:'336123767',sub:'repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment,environment,ref,workflow_ref:repo+'/.github/workflows/story-mux-protected-preflight.yml@'+ref,sha:pin.sha,workflow_sha:pin.sha,run_id:pin.run,run_attempt:'1',event_name:'workflow_dispatch',runner_environment:'github-hosted',iat:now()-5,exp:now()+100};
const proof={state:'story_mux_held_no_spend',noJobs:true,noPermits:true,noBurns:true,noCleanupAuthorizations:true,allOff:true,rolesSafe:true,privilegesSafe:true};
const req=()=>new Request('https://test.invalid/relay',{method:'POST',headers:{authorization:'Bearer a.b.c'}});
function f({c={},d={},r={},pinOverride={}}={}){let reads=0;const audits=[];const handler=createStoryProtectedPreflight({pin:{...pin,...pinOverride},verifyGithub:async(t,o)=>{assert.equal(o.audience,claims.aud);assert.deepEqual(o.algorithms,['RS256']);return {...claims,...c};},verifyReview:async()=>({run:pin.run,sha:pin.sha,ref,environmentId:pin.environmentId,actor:'336123767',approved:true,adminBypass:false,...r}),readHeld:async()=>{reads++;return {...proof,...d}},audit:phase=>audits.push(phase),now});return {handler,reads:()=>reads,audits};}
test('exact protected owner and isolated held proof',async()=>{const x=f();const r=await x.handler(req());assert.equal(r.status,200);assert.deepEqual(await r.json(),{state:'protected_story_test_held_verified_no_spend'});assert.equal(x.reads(),1);});
for(const c of [{environment:'hoopcheck-mux-smoke'},{run_id:'50770362496'},{sha:'b'.repeat(40)},{actor_id:'999'},{run_attempt:'2'},{iat:now()-121}])test('wrong claim rejected before database '+JSON.stringify(c),async()=>{const x=f({c});assert.equal((await x.handler(req())).status,403);assert.equal(x.reads(),0);});
test('owner review/admin bypass rejected before DB',async()=>{const x=f({r:{adminBypass:true}});assert.equal((await x.handler(req())).status,403);assert.equal(x.reads(),0);});
test('non-empty body rejected',async()=>{const x=f();assert.equal((await x.handler(new Request('https://test.invalid',{method:'POST',body:'{}'}))).status,403);assert.equal(x.reads(),0);});
test('nonzero permit fails closed',async()=>{const x=f({d:{noPermits:false}});assert.equal((await x.handler(req())).status,403);});
function apiFixture({bypass=false,wrongReview=false,wrongBranch=false}={}){
 const branch=ref.slice(11),repoId=1398296057,actorId=336123767,envId=123456;
 const path='.github/workflows/story-mux-protected-preflight.yml';
 return exactStoryGithubReview({fetcher:async(url,opts)=>{
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');let data;
  if(url.endsWith('/actions/runs/'+pin.run))data={id:12345,run_attempt:1,repository:{id:repoId},head_repository:{id:repoId},actor:{id:actorId},triggering_actor:{id:actorId},head_branch:branch,head_sha:pin.sha,event:'workflow_dispatch',path,status:'in_progress'};
  else if(url.endsWith('/jobs?per_page=100'))data={total_count:1,jobs:[{name:'protected-story-native-no-spend',status:'in_progress',head_sha:pin.sha,run_id:12345,steps:[{name:'Verify isolated Story held capabilities',status:'in_progress'}]}]};
  else if(url.endsWith('/approvals'))data=[{environments:[{id:envId,name:environment}],state:'approved',user:{id:wrongReview?1:actorId}}];
  else if(url.endsWith('/environments/'+environment))data={id:envId,name:environment,can_admins_bypass:bypass,deployment_branch_policy:{custom_branch_policies:true,protected_branches:false},protection_rules:[{type:'required_reviewers',reviewers:[{type:'User',reviewer:{id:actorId}}]}]};
  else if(url.endsWith('/deployment-branch-policies?per_page=100'))data={total_count:1,branch_policies:[{name:wrongBranch?'main':branch,type:'branch'}]};
  else throw Error('Unexpected URL');
  const r=Response.json(data);Object.defineProperty(r,'url',{value:url});return r;
 }});
}
test('independent exact GitHub API review succeeds',async()=>{assert.equal((await apiFixture()(pin)).approved,true);});
for(const key of ['bypass','wrongReview','wrongBranch'])test('GitHub API rejects '+key,async()=>{await assert.rejects(apiFixture({[key]:true})(pin));});

test('gateway zero-byte ReadableStream accepted without accepting data',async()=>{
 const x=f();const request=new Request('https://test.invalid/relay',{method:'POST',headers:{authorization:'Bearer a.b.c','content-length':'0'},body:new ReadableStream({start(c){c.close();}}),duplex:'half'});
 assert.equal((await x.handler(request)).status,200);assert.equal(x.reads(),1);assert.deepEqual(x.audits,[]);
});
test('request body stream containing bytes denied before owner or database',async()=>{
 const x=f();const request=new Request('https://test.invalid/relay',{method:'POST',headers:{authorization:'Bearer a.b.c'},body:new ReadableStream({start(c){c.enqueue(new Uint8Array([1]));c.close();}}),duplex:'half'});
 assert.equal((await x.handler(request)).status,403);assert.deepEqual(x.audits,['empty_body']);assert.equal(x.reads(),0);
});
test('failure diagnostics expose only fixed phase, not JWT or review content',async()=>{
 const x=f({c:{actor_id:'unsafe-untrusted-value'}});assert.equal((await x.handler(req())).status,403);assert.deepEqual(x.audits,['github_claims']);
 const y=f({r:{adminBypass:true}});assert.equal((await y.handler(req())).status,403);assert.deepEqual(y.audits,['owner_review']);
 const z=f({d:{noPermits:false}});assert.equal((await z.handler(req())).status,403);assert.deepEqual(z.audits,['native_readonly']);
});

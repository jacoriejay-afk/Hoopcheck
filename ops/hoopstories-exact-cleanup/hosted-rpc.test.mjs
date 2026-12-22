import assert from 'node:assert/strict';
import {createHostedStoryCleanupRpc} from './hosted-rpc.mjs';
import {createExactStoryStorageRelay,exactStoryStorageReview} from './protected-relay.mjs';
const repo='jacoriejay-afk/Hoopcheck',actor='336123767',repository='1398296057',ref='refs/heads/main',workflow='.github/workflows/story-exact-storage-cleanup-once.yml',environment='hoopcheck-story-exact-cleanup-once',issuer='https://token.actions.githubusercontent.com',audience='urn:hoopcheck:build32:story-exact-storage-cleanup-once';
const endpoint='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/story-exact-storage-cleanup-once',manifest='500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9',schema='hoopcheck_story_inspection';
const ts=Date.now(),pin={project:'oibsppyngtbfaitlxlvl',ref,manifest,run:'123456',sha:'a'.repeat(40),environmentId:'31719974662',expiresMs:ts+60000};
const env={GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:repo,GITHUB_REPOSITORY_ID:repository,GITHUB_REPOSITORY_OWNER_ID:actor,GITHUB_ACTOR_ID:actor,GITHUB_REF:ref,GITHUB_WORKFLOW_REF:repo+'/'+workflow+'@'+ref,GITHUB_SHA:pin.sha,GITHUB_WORKFLOW_SHA:pin.sha,GITHUB_RUN_ID:pin.run,GITHUB_RUN_ATTEMPT:'1',STORY_EXACT_CLEANUP_RUN_ID:pin.run,STORY_EXACT_CLEANUP_REVISION:pin.sha,ACTIONS_ID_TOKEN_REQUEST_URL:'https://test.actions.githubusercontent.com/token?api-version=2.0',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'request-token',STORY_EXACT_CLEANUP_SERVICE_ROLE_KEY:'DO-NOT-FORWARD'};
const claims={iss:issuer,aud:audience,repository:repo,repository_id:repository,repository_owner_id:actor,actor_id:actor,sub:'repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment,environment,ref,workflow_ref:repo+'/'+workflow+'@'+ref,sha:pin.sha,workflow_sha:pin.sha,run_id:pin.run,run_attempt:'1',event_name:'workflow_dispatch',runner_environment:'github-hosted',iat:Math.floor(ts/1000),exp:Math.floor(ts/1000)+120};
const approved={run:pin.run,sha:pin.sha,ref,environmentId:pin.environmentId,actor,approved:true,adminBypass:false};
let records=[],queries=[];
const relay=(claimOverride={},reviewOverride={})=>createExactStoryStorageRelay({pin,verifyGithub:async()=>({...claims,...claimOverride}),verifyReview:async()=>({...approved,...reviewOverride}),query:async(s,args)=>{queries.push({s,args});return [{result:s.includes('read_exact')?{state:'claimed'}:true}]},now:()=>ts});
function response(url,data,status=200){const r=new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});Object.defineProperty(r,'url',{value:url});return r;}
function transport(handler=relay()){
 return async(url,req)=>{records.push({url,req});if(url.startsWith('https://test.actions.githubusercontent.com/'))return response(url,{value:'signed.jwt.token'});assert.equal(url,endpoint);const r=await handler(new Request(url,req));Object.defineProperty(r,'url',{value:url});return r;};
}
const make=(overrides={},f=transport())=>createHostedStoryCleanupRpc({env:{...env,...overrides},fetcher:f});
const controller=new AbortController(),id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const run=(rpc,name,args)=>rpc.schema(schema).rpc(name,args).abortSignal(controller.signal);
for(const patch of [{GITHUB_RUN_ATTEMPT:'2'},{GITHUB_WORKFLOW_SHA:'wrong'},{GITHUB_REF:'refs/heads/other'},{GITHUB_ACTOR_ID:'other'},{STORY_EXACT_CLEANUP_RUN_ID:'999'},{ACTIONS_ID_TOKEN_REQUEST_URL:'https://example.com/token'},{ACTIONS_ID_TOKEN_REQUEST_URL:'https://test.actions.githubusercontent.com/token?audience=bad'}])assert.throws(()=>make(patch));
let rpc=make();assert.throws(()=>rpc.schema('public'));
const arg={p_run:env.GITHUB_RUN_ID,p_revision:env.GITHUB_SHA,p_manifest:manifest,p_claim:id};
for(const [name,args] of [['unknown',arg],['claim_exact_storage_cleanup_reservation',{...arg,p_run:'wrong'}],['claim_exact_storage_cleanup_reservation',{...arg,p_manifest:'wrong'}],['claim_exact_storage_cleanup_reservation',{...arg,extra:true}],['read_exact_storage_cleanup_reservation',{p_claim:'bad',p_manifest:manifest}]])assert((await run(rpc,name,args)).error);
assert.equal(records.length,0);assert.equal(queries.length,0);
for(const claimOverride of [{run_id:'bad'},{workflow_sha:'b'.repeat(40)},{run_attempt:'2'},{environment:'bad'},{runner_environment:'self-hosted'}])assert((await run(make({},transport(relay(claimOverride))),'claim_exact_storage_cleanup_reservation',arg)).error);
for(const reviewOverride of [{approved:false},{adminBypass:true},{actor:'bad'},{environmentId:'999'}])assert((await run(make({},transport(relay({},reviewOverride))),'claim_exact_storage_cleanup_reservation',arg)).error);
assert.equal(queries.length,0);records=[];
const arm={p_run:pin.run,p_revision:pin.sha,p_manifest:manifest,p_expires_at:new Date(ts+60000).toISOString()};
assert.equal((await run(rpc,'arm_exact_storage_cleanup_reservation',arm)).data,true);
assert.equal((await run(rpc,'claim_exact_storage_cleanup_reservation',arg)).data,true);
assert.equal((await run(rpc,'read_exact_storage_cleanup_reservation',{p_manifest:manifest,p_claim:id})).data.state,'claimed');
assert.equal((await run(rpc,'complete_exact_storage_cleanup_reservation',{p_manifest:manifest,p_claim:id,p_receipt:{receipt:'media_verified'}})).data,true);
assert.equal(queries.length,4);assert(queries[1].s.includes('claim_pinned_exact_storage_cleanup_reservation'));assert.deepEqual(queries[1].args,[pin.run,pin.sha,manifest,id]);
assert.equal(records.length,8);assert.deepEqual(JSON.parse(records[3].req.body),{op:'claim',claim:id});assert.equal(records[3].req.headers.Authorization,'Bearer signed.jwt.token');
assert(!JSON.stringify(records).includes('DO-NOT-FORWARD'));assert(records[0].url.includes(encodeURIComponent(audience)));
console.log('Exact worker adapter → OIDC relay: permitted operations pinned, malformed calls/wrong run/review denied before SQL, no service credential forwarded.');

// The shared tick requires repeated live readbacks. Keep the exact verified
// immutable approval witness, but re-read the active job for every readback;
// every mutation re-verifies full approval and environment policy.
let apiCalls=0,active=true;
const apiRoot='https://api.github.com/repos/'+repo;
const api=async(url,req)=>{
 apiCalls++;assert.equal(req.method,'GET');assert(url.startsWith(apiRoot));const path=url.slice(apiRoot.length);
 if(path==='/actions/runs/'+pin.run)return response(url,{id:pin.run,run_attempt:1,repository:{id:repository},head_repository:{id:repository},actor:{id:actor},triggering_actor:{id:actor},head_branch:'main',head_sha:pin.sha,event:'workflow_dispatch',path:workflow,status:'in_progress'});
 if(path.endsWith('/attempts/1/jobs?per_page=100'))return response(url,{total_count:1,jobs:[{name:'cleanup',status:active?'in_progress':'completed',head_sha:pin.sha,run_id:pin.run,steps:[{name:'Arm, claim, read back and run the one-shot exact Story cleanup (isolated project only)',status:active?'in_progress':'completed'}]}]});
 if(path.endsWith('/approvals'))return response(url,[{environments:[{id:pin.environmentId,name:environment}],state:'approved',user:{id:actor}}]);
 if(path.endsWith('/deployment-branch-policies?per_page=100'))return response(url,{total_count:1,branch_policies:[{name:'main',type:'branch'}]});
 if(path==='/environments/'+environment)return response(url,{id:pin.environmentId,name:environment,can_admins_bypass:false,deployment_branch_policy:{custom_branch_policies:true,protected_branches:false},protection_rules:[{type:'required_reviewers',reviewers:[{type:'User',reviewer:{id:actor}}]}]});
 throw Error('unexpected API path');
};
const verify=exactStoryStorageReview({fetcher:api});
assert.equal((await verify(pin,'arm')).approved,true);
assert.equal((await verify(pin,'claim')).approved,true);
for(let i=0;i<26;i++)assert.equal((await verify(pin,'readback')).approved,true);
assert.equal((await verify(pin,'complete')).approved,true);
assert.equal(apiCalls,41);
active=false;await assert.rejects(verify(pin,'readback'));active=true;
const before=apiCalls;assert.equal((await verify(pin,'readback')).approved,true);assert.equal(apiCalls-before,5); // failed active-job read clears cached witness
console.log('Exact review: 41 API reads for modeled 29 worker calls; active-job failure held and witness cleared.');

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStoryCleanupBroker,createStoryCleanupExecutor} from './story-mux-cleanup-broker.mjs';
const uuid=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0'),now=Date.parse('2026-12-21T17:00:00Z'),sec=now/1000;
const repo='jacoriejay-afk/Hoopcheck',ref='refs/heads/ops/hoopstories-mux-audio-test-20261222',environment='hoopcheck-story-mux-cleanup-once',actor='336123767';
const pin={project_ref:'oibsppyngtbfaitlxlvl',environment_id:'imgi34',job_id:uuid(1),video_sha256:'a'.repeat(64),original_run:'1234',original_sha:'b'.repeat(40),original_environment_id:'1000',cleanup_run:'2345',cleanup_sha:'c'.repeat(40),cleanup_actor:actor,cleanup_environment_id:'1001',expires_ms:now+60000,cleanup_plan_sha256:'d'.repeat(64)};
const claims={iss:'https://token.actions.githubusercontent.com',aud:'urn:hoopcheck:build32:story-mux-audio-cleanup-once',repository:repo,repository_id:'1398296057',repository_owner_id:actor,actor_id:actor,sub:'repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment,environment,ref,workflow_ref:repo+'/.github/workflows/story-mux-cleanup-once.yml@'+ref,sha:pin.cleanup_sha,workflow_sha:pin.cleanup_sha,run_id:pin.cleanup_run,run_attempt:'1',event_name:'workflow_dispatch',runner_environment:'github-hosted',iat:sec-1,exp:sec+120};
const review={run:pin.cleanup_run,sha:pin.cleanup_sha,ref,environmentId:pin.cleanup_environment_id,actor,approved:true,adminBypass:false};
const original={run:pin.original_run,sha:pin.original_sha,job_id:'5678',completed_at:new Date(now-120000).toISOString()};
const candidate={project_ref:pin.project_ref,environment_id:pin.environment_id,job_id:pin.job_id,video_sha256:pin.video_sha256,original_run:pin.original_run,original_sha:pin.original_sha,permit_id:uuid(2),scan_id:uuid(3),stage:2,upload_id:'upload_fixture',asset_id:null,moderation_id:null,created_at:new Date(now-300000).toISOString(),stopped_at:new Date(now-130000).toISOString()};
const tokenEnv={HOOPCHECK_STORY_MUX_AUDIO_TEST_CLEANUP_ENABLED:'true',HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_ID:'reader',HOOPCHECK_STORY_MUX_READ_ONLY_TOKEN_SECRET:'read_test',HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_ID:'writer',HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_SECRET:'write_test'};
function fixture({badReadback=false,denyBurn=false,claimsPatch={},reviewPatch={}}={}){
 let authorized=false,burned=false,cancelled=false;const calls=[];
 const tag='hc-story-test:'+candidate.job_id+':'+candidate.scan_id+':'+candidate.video_sha256;
 const execute=createStoryCleanupExecutor({pin,env:tokenEnv,now:()=>now,readCandidate:async()=>authorized?null:candidate,readOriginal:async()=>original,
  authorize:async()=>{if(authorized)return null;authorized=true;return uuid(4);},
  queryExecutor:async(sql,args)=>{assert.equal(args[0],uuid(4));assert.equal(args[1],uuid(2));if(sql.includes('read_mux'))return {rows:[{witness:{...candidate,inflight_settled:true}}]};assert.match(sql,/reserve_mux_audio_cleanup/);if(burned||denyBurn)return {rows:[{reserved:false}]};burned=true;return {rows:[{reserved:true}]};},
  fetcher:async(url,o)=>{
   const read=o.headers.Authorization==='Basic '+Buffer.from('reader:read_test').toString('base64');
   calls.push([read?'read':'write',o.method]);if(o.method!=='GET'){assert.equal(read,false);assert.equal(burned,true);assert.equal(cancelled,false);cancelled=true;}
   if(url.endsWith('/whoami'))return Response.json({data:{organization_name:'HoopCheck',environment_name:'HoopCheck Test',environment_type:'development',environment_id:'imgi34'}});
   return Response.json({data:{id:candidate.upload_id,status:cancelled&&!(read&&badReadback)?'cancelled':'waiting',asset_id:null,test:true,new_asset_settings:{passthrough:tag,playback_policies:['signed']}}});
  }});
 const handler=createStoryCleanupBroker({pin,now:()=>now,verifyGithub:async()=>({...claims,...claimsPatch}),verifyReview:async()=>({...review,...reviewPatch}),execute});
 const request=body=>handler(new Request('https://test.invalid/cleanup',{method:'POST',headers:{Authorization:'Bearer a.b.c'},...(body?{body}:{})}));
 return {request,calls};
}
test('protected exact witness burns once, uses distinct credentials and independently reads cancellation',async()=>{const x=fixture();const r=await x.request();assert.equal(r.status,200);assert.deepEqual(await r.json(),{state:'upload_cancel_observed',independent_absence:true,privacy_complete:false});assert.equal(x.calls.filter(x=>x[1]==='PUT').length,1);assert.deepEqual(x.calls.at(-1),['read','GET']);assert.equal((await x.request()).status,403);assert.equal(x.calls.filter(x=>x[1]==='PUT').length,1);});
test('failed independent readback stays held without repeat',async()=>{const x=fixture({badReadback:true});assert.equal((await x.request()).status,403);assert.equal((await x.request()).status,403);assert.equal(x.calls.filter(x=>x[1]==='PUT').length,1);});
test('reservation denial disallows mutation',async()=>{const x=fixture({denyBurn:true});assert.equal((await x.request()).status,403);assert.ok(x.calls.every(x=>x[1]==='GET'));});
test('wrong run, retry, review, audience, caller body blocked before provider',async()=>{
 for(const c of [{run_id:'1234'},{run_attempt:'2'},{aud:'urn:hoopcheck:build32:story-mux-paid-once'},{ref:'refs/heads/main'}]){const x=fixture({claimsPatch:c});assert.equal((await x.request()).status,403);assert.equal(x.calls.length,0);}
 for(const r of [{approved:false},{adminBypass:true}]){const x=fixture({reviewPatch:r});assert.equal((await x.request()).status,403);assert.equal(x.calls.length,0);}
 const x=fixture();assert.equal((await x.request('{"asset_id":"foreign"}')).status,403);assert.equal(x.calls.length,0);
});
test('credentials must be distinct and enabled explicitly',()=>{assert.throws(()=>createStoryCleanupExecutor({pin,env:{...tokenEnv,HOOPCHECK_STORY_MUX_CLEANUP_TOKEN_ID:'reader'},queryExecutor:()=>{}}));});

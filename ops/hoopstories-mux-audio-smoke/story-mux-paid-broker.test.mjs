import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createStoryPaidBroker,createStoryPaidNative,exactStoryPaidReview} from './story-mux-paid-broker.mjs';
const uuid=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0'),now=()=>Math.floor(Date.now()/1000);
const ref='refs/heads/ops/hoopstories-mux-audio-test-20261222',repo='jacoriejay-afk/Hoopcheck',environment='hoopcheck-story-mux-paid-smoke';
const media=Buffer.from('synthetic video');const mediaSha=createHash('sha256').update(media).digest('hex');
const fixture={owner_id:uuid(1),job_id:'6a2b35de-5e8a-495e-bf9f-d7c366661d24',fence:uuid(3),source_sha256:'e7dc24cf74323572044531e61644270737a34d7d621381d69addcc64c0deceec',video_id:uuid(4),video_version:'video-v1',video_sha256:'a321de481cfd7e65136d2b9b60b3829d446bfb0ce74242b92595af5f99e061a4',thumbnail_id:uuid(5),thumbnail_version:'thumbnail-v1',thumbnail_sha256:'489a81605e518537a1125d7efee37d4121fc40c9ad98dbf0059982573f303306',audio:true,duration_ms:4345};
const pin={project:'oibsppyngtbfaitlxlvl',ref,run:'12345',environmentId:'67890',sha:'d'.repeat(40),expiresAt:now()+900,max_us_cents:100,synthetic:true,cleanup_plan_sha256:'e'.repeat(64),fixture};
const {owner_id,...rest}=fixture,dir='story-processed/'+owner_id+'/'+fixture.job_id+'/'+fixture.fence+'/';
const claim={...rest,state:'claimed',scan_id:uuid(6),video_path:dir+'video.mp4',thumbnail_path:dir+'thumbnail.jpg',expires_at:new Date(Date.now()+240000).toISOString()};
const approval={test_only:true,permit_id:uuid(7),job_id:claim.job_id,scan_id:claim.scan_id,video_sha256:claim.video_sha256,max_assets:1,max_moderation_jobs:1,max_question_jobs:1,max_us_cents:100,expires_at:claim.expires_at};
const claims={iss:'https://token.actions.githubusercontent.com',aud:'urn:hoopcheck:build32:story-mux-audio-paid-once',repository:repo,repository_id:'1398296057',repository_owner_id:'336123767',actor_id:'336123767',sub:'repo:jacoriejay-afk@336123767/Hoopcheck@1398296057:environment:'+environment,environment,ref,workflow_ref:repo+'/.github/workflows/story-mux-audio-paid-smoke.yml@'+ref,sha:pin.sha,workflow_sha:pin.sha,run_id:pin.run,run_attempt:'1',event_name:'workflow_dispatch',runner_environment:'github-hosted',iat:now()-1,exp:now()+120};
const review={run:pin.run,sha:pin.sha,ref,environmentId:pin.environmentId,actor:'336123767',approved:true,adminBypass:false};
const req=b=>new Request('https://test.invalid/broker',{method:'POST',headers:{Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify(b)});
const action={op:'reserve',permit_id:approval.permit_id,scan_id:claim.scan_id,stage:'upload_create',upload_id:null,asset_id:null,moderation_id:null};
function f({c={},r={},p={},nativeClaim=claim,reserved=true,stopped=true,allowed=true,readBytes=media}={}){
 const calls=[];
 const handler=createStoryPaidBroker({pin:{...pin,...p},verifyGithub:async(t,opt)=>{assert.deepEqual(opt.algorithms,['RS256']);assert.equal(opt.audience,claims.aud);return {...claims,...c};},verifyReview:async()=>({...review,...r}),arm:async p=>{calls.push(['arm',p.fixture.job_id]);return {claim:nativeClaim,approval};},reserve:async(p,b)=>{calls.push(['reserve',b.stage,p.fixture.job_id]);return reserved;},stop:async(p,id)=>{calls.push(['stop',id]);return stopped;},authorizeMedia:async()=>{calls.push(['authorize']);return allowed;},readMedia:async()=>{calls.push(['read']);return readBytes;},now});
 return {handler,calls};
}
test('exact paid run, fixed synthetic fixture, bounded reserve and stop',async()=>{
 const x=f();
 assert.equal((await x.handler(req({op:'arm'}))).status,200);
 assert.equal((await x.handler(req(action))).status,200);
 assert.equal((await x.handler(req({op:'stop',permit_id:approval.permit_id}))).status,200);
 assert.deepEqual(x.calls,[['arm',fixture.job_id],['reserve','upload_create',fixture.job_id],['stop',approval.permit_id]]);
});
test('wrong audience, run, attempt, branch, actor or review cannot reach native roles',async()=>{
 for(const c of [{aud:'urn:hoopcheck:build32:story-mux-native-no-spend'},{run_id:'50849228505'},{run_attempt:'2'},{ref:'refs/heads/main'},{actor_id:'999'},{iat:now()-121}]){
  const x=f({c});assert.equal((await x.handler(req({op:'arm'}))).status,403);assert.deepEqual(x.calls,[]);
 }
 for(const r of [{approved:false},{adminBypass:true},{environmentId:'wrong'}]){const x=f({r});assert.equal((await x.handler(req(action))).status,403);assert.deepEqual(x.calls,[]);}
});
test('non-synthetic, overbudget or malformed pin refused before handler exists',()=>{
 for(const p of [{synthetic:false},{max_us_cents:101},{cleanup_plan_sha256:''},{fixture:{...fixture,duration_ms:10001}}])assert.throws(()=>f({p}));
});
test('body cannot request a foreign fixture, arbitrary SQL or wrong provider identity/stage',async()=>{
 const x=f();
 for(const b of [{op:'arm',job_id:uuid(99)},{op:'sql',query:'select 1'},{...action,stage:'__proto__'},{...action,stage:'upload_transfer'},{...action,upload_id:'unexpected'},{...action,video_sha256:'foreign'},{op:'stop',permit_id:'wrong'},{op:'arm',extra:'x'.repeat(3000)}]){
  assert.equal((await x.handler(req(b))).status,403);
 }
 assert.deepEqual(x.calls,[]);
});
test('wrong claimed digest or failed native reservation/stop returns only held',async()=>{
 const x=f({nativeClaim:{...claim,video_sha256:'f'.repeat(64)},reserved:false,stopped:false});
 for(const b of [{op:'arm'},action,{op:'stop',permit_id:approval.permit_id}]){
  const r=await x.handler(req(b));assert.equal(r.status,403);assert.deepEqual(await r.json(),{state:'held'});
 }
});
test('native calls use fixed roles and exact arguments; claim mismatch rolls back before permit',async()=>{
 const calls=[];let returnedClaim=claim;
 const native=createStoryPaidNative({transaction:async fn=>{try{const r=await fn({
 role:async n=>calls.push(n),claim:async id=>{calls.push(['claim',id]);return [{claim:returnedClaim}]},
 arm:async args=>{calls.push(['arm',args]);return [{approval}]},reserve:async args=>{calls.push(['reserve',args]);return [{reserved:true}]},stop:async args=>{calls.push(['stop',args]);return [{stopped:true}]}
 });calls.push('commit');return r;}catch(e){calls.push('rollback');throw e;}}});
 assert.deepEqual(await native.arm(pin),{claim,approval});
 assert.equal(await native.reserve(pin,action),true);assert.equal(await native.stop(pin,approval.permit_id),true);
 assert.deepEqual(calls.slice(0,5),['hoopcheck_story_machine_moderator',['claim',fixture.job_id],'hoopcheck_story_mux_audio_test_admitter',['arm',[claim.job_id,claim.scan_id,claim.fence,claim.video_sha256,pin.run,pin.sha,'336123767','story-review-'+pin.run,100]],'commit']);
 assert.ok(calls.includes('hoopcheck_story_mux_audio_test_executor')&&calls.includes('hoopcheck_story_mux_audio_test_stopper'));
 returnedClaim={...claim,thumbnail_version:'wrong'};await assert.rejects(native.arm(pin));assert.deepEqual(calls.slice(-3),['hoopcheck_story_machine_moderator',['claim',fixture.job_id],'rollback']);
});

test('media read is exact, digest pinned, and reauthorized before delivery',async()=>{
 const body={op:'media',permit_id:approval.permit_id,scan_id:claim.scan_id,kind:'video'};
 const x=f();const r=await x.handler(req(body));assert.equal(r.status,403);assert.deepEqual(x.calls,[['authorize'],['read']]);
 const denied=f({allowed:false});assert.equal((await denied.handler(req(body))).status,403);assert.deepEqual(denied.calls,[['authorize']]);
 const replaced=f({readBytes:Buffer.from('foreign bytes')});assert.equal((await replaced.handler(req(body))).status,403);
 const foreign=f();assert.equal((await foreign.handler(req({...body,path:'other-video'}))).status,403);assert.deepEqual(foreign.calls,[]);
});

test('silent, wrong speech fixture job or digest cannot arm the new audio permit',()=>{for(const fixtureOverride of [{audio:false},{job_id:uuid(99)},{video_sha256:'f'.repeat(64)}])assert.throws(()=>f({p:{fixture:{...fixture,...fixtureOverride}}}));});

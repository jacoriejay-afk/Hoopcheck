import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,verify} from 'node:crypto';
import {createStoryMuxTestAdapter,interpretStoryMuxEvidence,createStoryMuxTestReservation,estimateStoryMuxTestCost,driveStoryMuxTestAttempt} from '../lib/hoopfeed/story-mux-moderation.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const uuid=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const bytes=Buffer.from('synthetic fixture'),thumb=Buffer.from([255,216,255,217]);
const claim={state:'claimed',job_id:uuid(1),scan_id:uuid(2),fence:uuid(3),video_id:uuid(4),thumbnail_id:uuid(5),source_sha256:'a'.repeat(64),video_sha256:hash(bytes),thumbnail_sha256:hash(thumb),video_version:'v1',thumbnail_version:'v2',video_path:'story-processed/'+uuid(6)+'/'+uuid(1)+'/'+uuid(3)+'/video.mp4',thumbnail_path:'story-processed/'+uuid(6)+'/'+uuid(1)+'/'+uuid(3)+'/thumbnail.jpg',audio:false,duration_ms:1000,expires_at:new Date(Date.now()+240000).toISOString()};
const approval={test_only:true,permit_id:uuid(8),expires_at:claim.expires_at,job_id:claim.job_id,scan_id:claim.scan_id,video_sha256:claim.video_sha256,max_assets:1,max_moderation_jobs:1,max_question_jobs:1,max_us_cents:100};
const environment={HOOPCHECK_STORY_MUX_TEST_ENABLED:'true',HOOPCHECK_STORY_MUX_TEST_COST_APPROVED:'true',HOOPCHECK_STORY_MUX_TEST_TOKEN_ID:'fake-id',HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET:'fake-secret'};
const ref='hc-story-test:'+claim.job_id+':'+claim.scan_id+':'+claim.video_sha256;
const uploadId='upload_fixture',assetId='asset_fixture',modId='rjob_moderate_fixture',policyId='rjob_policy_fixture',uploadUrl='https://storage.googleapis.com/video-storage-test-uploads/'+uploadId+'?upload_id=fake&Signature=fake';
function fixture({deny='',wrongEnv=false,lost=false,wrongAsset=false,wrongPolicy=false,flagged=false,skipAudio=false,withAudio=false,directives=[],directiveFailure=false,publicPlayback=false,badPlaylist=false,wrongSigningKey=false,moderationUnits=100,policyUnits=1001,issuedUrl=uploadUrl,readbackUrl=issuedUrl,explicitHosts='',uploadTest=true,nestedTest=undefined,captionProof=false,publicCaption=false,wrongCaption=false}={}){
 const c={...claim,audio:withAudio},env={...environment},events=[];let u,mod,ask,ok=true,didTransfer=false;
 env.HOOPCHECK_STORY_MUX_TEST_UPLOAD_HOSTS=explicitHosts;
 const pair=generateKeyPairSync('rsa',{modulusLength:2048});
 env.HOOPCHECK_STORY_MUX_TEST_SIGNING_KEY_ID='signing_fixture';
 env.HOOPCHECK_STORY_MUX_TEST_SIGNING_PRIVATE_KEY=pair.privateKey.export({type:'pkcs8',format:'pem'});
 const fixtureConfig={claim:c,approval,env,...(captionProof?{expectedCaptionWords:['basketball','practice']}:{}),assertCurrent:()=>ok,reserveMutation:async p=>{events.push('reserve:'+p.stage);return p.stage!==deny;},inspect:async()=>({state:'verified',sha256:c.video_sha256,audio:c.audio,duration_ms:1000}),fetcher:async(url,o)=>{
  events.push(o.method+' '+url.split('?token=')[0]);
  assert.equal(o.redirect,'error');
  const r=data=>Response.json({data});
  if(url.endsWith('/system/v1/signing-keys/signing_fixture'))return r({id:wrongSigningKey?'foreign':'signing_fixture'});
  if(url.startsWith('https://stream.mux.com/signed_id_fixture/text/track_fixture.vtt')){
   const token=new URL(url).searchParams.get('token');let response;
   if(!token)response=new Response(null,{status:publicCaption?200:403});
   else response=new Response('WEBVTT\n\n00:00.000 --> 00:01.000\n'+(wrongCaption?'unrelated':'Basketball practice')+'\n',{status:200,headers:{'content-type':'text/vtt'}});
   Object.defineProperty(response,'url',{value:url});return response;
  }
  if(url.startsWith('https://stream.mux.com/signed_id_fixture.m3u8')){
   assert.equal(o.headers.Authorization,undefined);
   const token=new URL(url).searchParams.get('token');
   let response;
   if(!token)response=new Response(null,{status:publicPlayback?200:403});
   else{
    const [h,p,s]=token.split('.');
    assert.equal(verify('RSA-SHA256',Buffer.from(h+'.'+p),pair.publicKey,Buffer.from(s,'base64url')),true);
    assert.equal(JSON.parse(Buffer.from(p,'base64url')).sub,'signed_id_fixture');
    response=new Response(badPlaylist?'not a playlist':'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nchild.m3u8\n',{status:200,headers:{'content-type':'application/vnd.apple.mpegurl'}});
   }
   Object.defineProperty(response,'url',{value:url});return response;
  }
  if(url.endsWith('/whoami'))return r({organization_name:'HoopCheck',environment_name:'HoopCheck Test',environment_type:'development',environment_id:wrongEnv?'foreign':'imgi34'});
  if(url.endsWith('/robots/v1/directives?limit=100&page=1'))return directiveFailure?new Response(null,{status:403}):r(directives);
  if(url.endsWith('/video/v1/uploads')&&o.method==='POST'){
   if(lost)throw Error('lost response');
   const b=JSON.parse(o.body);assert.equal(b.new_asset_settings.passthrough,ref);assert.deepEqual(b.new_asset_settings.playback_policies,['signed']);
   assert.equal(b.test,true);assert.equal(b.new_asset_settings.test,true);
   const {test: submittedTest,...settings}=b.new_asset_settings;
   u={id:uploadId,status:'waiting',timeout:600,...(uploadTest===null?{}:{test:uploadTest}),new_asset_settings:{...settings,...(nestedTest===undefined?{}:{test:nestedTest})}};
   return r({...u,url:issuedUrl});
  }
  if(url===issuedUrl){assert.equal(o.method,'PUT');assert.equal(o.headers.Authorization,undefined);assert.equal(hash(o.body),claim.video_sha256);didTransfer=true;return new Response(null,{status:204});}
  if(url.endsWith('/uploads/'+uploadId))return r(didTransfer?{...u,status:'asset_created',asset_id:assetId}:{...u,url:readbackUrl});
  if(url.endsWith('/assets/'+assetId))return r({id:assetId,passthrough:wrongAsset?'foreign':ref,test:true,status:'ready',duration:1,playback_ids:[{id:'signed_id_fixture',policy:'signed'}],...(withAudio?{tracks:[{id:'track_fixture',type:'text',text_type:'subtitles',status:'ready',text_source:'generated_vod',language_code:'en',passthrough:'hoopcheck-story-test-captions'}]}:{})});
  if(url.endsWith('/robots/v1/jobs/moderate')&&o.method==='POST'){mod={id:modId,workflow:'moderate',parameters:JSON.parse(o.body).parameters};return r({...mod,status:'pending'});}
  if(url.endsWith('/moderate/'+modId)){return r({...mod,status:'completed',units_consumed:moderationUnits,outputs:{exceeds_threshold:flagged,max_scores:{sexual:0.01,violence:0.02},thumbnail_moderation:{status:'completed'},thumbnail_scores:[{time:0,sexual:0.01,violence:0.02}],transcript_moderation:withAudio&&!skipAudio?{status:'completed'}:{status:'skipped',skip_reason:withAudio?'no_cues':'disabled'},transcript_scores:withAudio&&!skipAudio?[{start_time:0,end_time:1,sexual:.01,violence:.02}]:[]}});}
  if(url.endsWith('/robots/v0/jobs/ask-questions')&&o.method==='POST'){ask={id:policyId,workflow:'ask-questions',...JSON.parse(o.body)};return r({...ask,status:'pending'});}
  if(url.endsWith('/ask-questions/'+policyId))return r({...ask,passthrough:wrongPolicy?'foreign':ref,status:'completed',units_consumed:policyUnits,outputs:{answers:ask.parameters.questions.map(q=>({question:q.question,answer:'no',confidence:.98,skipped:false}))}});
  throw Error('unexpected request');
 }};
 const adapter=createStoryMuxTestAdapter(fixtureConfig);
 return {adapter,events,env,stop:()=>{ok=false;},fixtureConfig,setDirectives:value=>{directives=value;}};
}
async function transfer(a){await a.create(bytes,thumb);await a.transfer(bytes);}
async function complete(a){await transfer(a);await a.moderate();await a.policy();return a.result();}
test('full fake private Mux transport is one allocation per stage and never authorizes publication',async()=>{
 const f=fixture();const out=await complete(f.adapter);
 assert.equal(out.state,'limited_clear_candidate');assert.equal(out.visual,'incomplete');assert.match(out.evidence_sha256,/^[a-f0-9]{64}$/);
 assert.deepEqual(f.events.filter(x=>x.startsWith('reserve:')),['reserve:upload_create','reserve:upload_transfer','reserve:moderation_create','reserve:policy_create']);
 await assert.rejects(f.adapter.create(bytes,thumb));await assert.rejects(f.adapter.transfer(bytes));await assert.rejects(f.adapter.moderate());await assert.rejects(f.adapter.policy());
 assert.equal(f.events.filter(x=>x.startsWith('POST ')).length,3);
});
test('dedicated credential, explicit cost approval and exact isolated identity are mandatory',async()=>{
 const f=fixture();
 assert.throws(()=>createStoryMuxTestAdapter({...f.fixtureConfig,env:{MUX_TOKEN_ID:'fixture',MUX_TOKEN_SECRET:'fixture'}}));
 assert.throws(()=>createStoryMuxTestAdapter({...f.fixtureConfig,approval:{...approval,scan_id:uuid(99)}}));
 const wrong=fixture({wrongEnv:true});await assert.rejects(wrong.adapter.create(bytes,thumb));assert.equal(wrong.events.filter(x=>x.startsWith('POST ')).length,0);
 const denied=fixture({deny:'upload_create'});await assert.rejects(denied.adapter.create(bytes,thumb));assert.equal(denied.events.filter(x=>x.startsWith('POST ')).length,0);
});
test('changed bytes, revoked approval and lost create response never replay',async()=>{
 const bad=fixture();await assert.rejects(bad.adapter.create(Buffer.from('different'),thumb));assert.equal(bad.events.length,0);
 const lost=fixture({lost:true});await assert.rejects(lost.adapter.create(bytes,thumb));await assert.rejects(lost.adapter.create(bytes,thumb));assert.equal(lost.events.filter(x=>x.startsWith('POST ')).length,1);
 const expired=fixture();await expired.adapter.create(bytes,thumb);expired.stop();await assert.rejects(expired.adapter.transfer(bytes));assert.equal(expired.events.filter(x=>x.startsWith('PUT ')).length,0);
});
test('foreign asset, foreign policy, or skipped audio does not clear a Story',async()=>{
 const foreign=fixture({wrongAsset:true});await transfer(foreign.adapter);await assert.rejects(foreign.adapter.moderate());assert.equal(foreign.events.filter(x=>x.includes('reserve:moderation_create')).length,0);
 const unexpected=fixture({wrongPolicy:true});await transfer(unexpected.adapter);await unexpected.adapter.moderate();await unexpected.adapter.policy();await assert.rejects(unexpected.adapter.result());
 const skipped=fixture({withAudio:true,skipAudio:true});assert.equal((await complete(skipped.adapter)).state,'held');
 const a=fixture({withAudio:true});assert.equal((await complete(a.adapter)).state,'limited_clear_candidate');
});
test('flagged moderation never allocates additional policy job',async()=>{
 const f=fixture({flagged:true});await transfer(f.adapter);await f.adapter.moderate();assert.equal(await f.adapter.policy(),null);assert.equal((await f.adapter.result()).state,'flagged');assert.ok(!f.events.includes('reserve:policy_create'));
});
test('incomplete or ambiguous provider output is not a clean decision',()=>{
 assert.equal(interpretStoryMuxEvidence({status:'completed',outputs:{}},{status:'completed',outputs:{answers:[]}},{durationSeconds:1,audio:false}).state,'held');
});

test('durable boundary query is parameterized and bound to exact permit, runner, scan and video',async()=>{
 const calls=[],runner={run:'1234567890',revision:'e'.repeat(40),actor:'336123767'};
 const reserve=createStoryMuxTestReservation({query:async(sql,args)=>{calls.push([sql,args]);return {rows:[{reserved:true}]};},runner,claim,approval});
 const action={stage:'upload_create',environment:'imgi34',permit_id:approval.permit_id,job_id:claim.job_id,scan_id:claim.scan_id,fence:claim.fence,video_sha256:claim.video_sha256,max_us_cents:100};
 assert.equal(await reserve({...action,scan_id:uuid(99)}),false);
 assert.equal(await reserve({...action,max_us_cents:99}),false);
 assert.equal(calls.length,0);
 assert.equal(await reserve(action),true);assert.match(calls[0][0],/reserve_mux_test_mutation/);
 assert.deepEqual(calls[0][1],[approval.permit_id,claim.job_id,claim.scan_id,claim.fence,claim.video_sha256,runner.run,runner.revision,runner.actor,100,'upload_create',null,null,null]);
 const denied=createStoryMuxTestReservation({query:async()=>({rows:[{reserved:'true'}]}),runner,claim,approval});
 assert.equal(await denied(action),false);
});

test('cost estimates round up, reject the underfunded single-video permit',()=>{
 assert.deepEqual(estimateStoryMuxTestCost(10000),{units:1309,minApprovalCents:2});
 assert.throws(()=>estimateStoryMuxTestCost(10001));
 const f=fixture();
 assert.throws(()=>createStoryMuxTestAdapter({...f.fixtureConfig,approval:{...approval,max_us_cents:1}}));
 assert.throws(()=>createStoryMuxTestReservation({query:async()=>({rows:[]}),runner:{run:'12345',revision:'a'.repeat(40),actor:'336123767'},claim,approval:{...approval,max_us_cents:1}}));
});
test('automatic or uninspectable directives hold before any durable mutation',async()=>{
 for(const opts of [{directives:[{id:'drv_fixture',automation:{enabled:true}}]},{directives:[{id:'drv_fixture',automation:null}]},{directives:{}},{directiveFailure:true}]){
  const f=fixture(opts);
  await assert.rejects(f.adapter.create(bytes,thumb));
  assert.ok(!f.events.some(x=>x.startsWith('POST ')||x.startsWith('reserve:')));
 }
 const f=fixture();await f.adapter.create(bytes,thumb);
 f.setDirectives([{id:'drv_new',automation:{enabled:true}}]);
 await assert.rejects(f.adapter.transfer(bytes));
 assert.ok(!f.events.some(x=>x.startsWith('PUT ')||x==='reserve:upload_transfer'));
});

test('signed playlist requires exact Test signing key, anonymous denial, signed response and private binding',async()=>{
 const f=fixture();await complete(f.adapter);
 assert.equal(await f.adapter.signedPlayback(),'story_test_signed_playlist_verified');
 assert.equal(f.events.filter(x=>x.startsWith('GET https://stream.mux.com/')).length,2);
 assert.equal(f.events.filter(x=>x.startsWith('reserve:')).length,4);
});
test('wrong key, anonymous playback, malformed playlist or stopped run fails closed',async()=>{
 for(const opts of [{publicPlayback:true},{badPlaylist:true},{wrongSigningKey:true}]){
  const f=fixture(opts);await complete(f.adapter);await assert.rejects(f.adapter.signedPlayback());
 }
 const f=fixture();await complete(f.adapter);f.stop();await assert.rejects(f.adapter.signedPlayback());
});

test('unexpected provider unit consumption holds evidence and prevents next paid workflow',async()=>{
 const f=fixture({moderationUnits:301});await transfer(f.adapter);await f.adapter.moderate();assert.equal(await f.adapter.policy(),null);assert.equal((await f.adapter.result()).state,'held');assert.ok(!f.events.includes('reserve:policy_create'));
 const g=fixture({policyUnits:1010});assert.equal((await complete(g.adapter)).state,'held');await assert.rejects(g.adapter.signedPlayback());
 const h=fixture();assert.equal((await complete(h.adapter)).units_consumed,1101);
});

test('bounded protected driver stops exact attempt and returns only private candidate evidence',async()=>{
 const f=fixture();let stops=0;
 const r=await driveStoryMuxTestAttempt({adapter:f.adapter,video:bytes,thumbnail:thumb,deadlineMs:Date.now()+10000,stop:async()=>{stops++;return true;}});
 assert.equal(r.state,'stopped_signed_candidate');assert.equal(r.publication_authorized,false);assert.equal(r.privacy_complete,false);assert.equal(stops,1);
 assert.equal(f.events.filter(x=>x.startsWith('POST ')).length,3);
});
test('unknown or flagged attempt is stopped and not replayed; missing stop proof stays held',async()=>{
 for(const opts of [{lost:true},{flagged:true},{moderationUnits:301}]){
  const f=fixture(opts);let stops=0;
  const r=await driveStoryMuxTestAttempt({adapter:f.adapter,video:bytes,thumbnail:thumb,deadlineMs:Date.now()+10000,stop:async()=>{stops++;return true;}});
  assert.equal(r.state,'stopped_held');assert.equal(stops,1);assert.ok(!f.events.includes('reserve:policy_create'));
 }
 const f=fixture();const r=await driveStoryMuxTestAttempt({adapter:f.adapter,video:bytes,thumbnail:thumb,deadlineMs:Date.now()+10000,stop:async()=>false});
 assert.deepEqual(r,{state:'stop_unconfirmed',publication_authorized:false,privacy_complete:false});
});

test('exact Mux-issued modern destination is independently read back, never wildcard-persisted',async()=>{
 const url='https://test-ingestion.mux.com/opaque-provider-url?sig=fixture';
 const f=fixture({issuedUrl:url});await transfer(f.adapter);
 assert.ok(f.events.indexOf('GET https://api.mux.com/video/v1/uploads/'+uploadId)<f.events.indexOf('PUT '+url));
 assert.equal(f.env.HOOPCHECK_STORY_MUX_TEST_UPLOAD_HOSTS,'');
 for(const params of [
  {issuedUrl:url,readbackUrl:'https://different-ingestion.mux.com/opaque-provider-url?sig=fixture'},
  {issuedUrl:'https://test-ingestion.mux.com.evil.example/opaque?sig=fixture'},
  {issuedUrl:'https://dashboard.mux.com/opaque?sig=fixture'},
  {issuedUrl:'http://test-ingestion.mux.com/opaque?sig=fixture'},
  {issuedUrl:url,explicitHosts:'other-ingestion.mux.com'},
  {issuedUrl:'https://test-ingestion.mux.com:8443/opaque?sig=fixture'}
 ]){
  const held=fixture(params);await held.adapter.create(bytes,thumb);await assert.rejects(held.adapter.transfer(bytes));
  assert.ok(held.events.includes('reserve:upload_transfer'));assert.equal(held.events.filter(x=>x.startsWith('PUT ')).length,0);
  await assert.rejects(held.adapter.transfer(bytes));assert.equal(held.events.filter(x=>x==='reserve:upload_transfer').length,1);
 }
});

test('live 201 response shape permits only explicit consistent test upload evidence',async()=>{
 const f=fixture();await transfer(f.adapter);assert.equal(f.events.filter(x=>x.startsWith('PUT ')).length,1);
 const compat=fixture({nestedTest:true});await transfer(compat.adapter);
 for(const opts of [{uploadTest:null},{uploadTest:false},{nestedTest:false},{nestedTest:null}]){
  const bad=fixture(opts);await assert.rejects(bad.adapter.create(bytes,thumb));assert.ok(!bad.events.some(x=>x.startsWith('PUT ')||x==='reserve:upload_transfer'));
 }
});

test('spoken fixture requires signed private generated captions with expected words',async()=>{
 const f=fixture({withAudio:true,captionProof:true});await complete(f.adapter);
 assert.equal(await f.adapter.signedPlayback(),'story_test_signed_playlist_verified');
 assert.equal(f.events.filter(x=>x.includes('/text/track_fixture.vtt')).length,2);
 for(const opts of [{publicCaption:true},{wrongCaption:true}]){const bad=fixture({withAudio:true,captionProof:true,...opts});await complete(bad.adapter);await assert.rejects(bad.adapter.signedPlayback());}
});

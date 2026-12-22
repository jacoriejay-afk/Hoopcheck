import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {runStorySupplementalWorker} from '../lib/hoopfeed/story-supplemental-worker.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const video=Buffer.from('synthetic'),thumbnail=Buffer.from([255,216,255,217]);
function setup(audio=false){
 const events=[],claim={state:'claimed',job_id:id(1),scan_id:id(2),fence:id(3),video_id:id(4),thumbnail_id:id(5),source_sha256:'a'.repeat(64),video_sha256:sha(video),thumbnail_sha256:sha(thumbnail),video_version:'v1',thumbnail_version:'v2',audio,duration_ms:1000,expires_at:new Date(5000).toISOString()};
 const approval={scope:'story-supplemental-review',job_id:claim.job_id,scan_id:claim.scan_id,video_sha256:claim.video_sha256,permit_id:id(6),max_requests:20,expires_at:claim.expires_at};
 const mux={state:'limited_clear_candidate',scan_id:claim.scan_id,video_sha256:claim.video_sha256,evidence_sha256:'b'.repeat(64),asset_id:'asset123456'};
 const receipt={asset:{id:mux.asset_id,status:'ready',duration:1,playback_ids:[{policy:'signed',id:'playback123'}],tracks:[{id:'caption123',status:'ready',type:'text',text_type:'subtitles',text_source:'generated_vod',language_code:'en'}]},trackId:'caption123',languageAllowlist:['en'],token:'mock.token.only'};
 let n=0;
 const broker={begin:async()=>{events.push('begin');return true;},assertScanCurrent:async()=>true,readExact:async()=>({video,thumbnail}),readMuxEvidence:async()=>mux,readCaption:async()=>receipt,reserveCaptionRead:async()=>{events.push('captionReserve');return true;},querySupplemental:async(q,p)=>{events.push(q.includes('reserve_')?'reserve':'settle');return {rows:[{accepted:true}]};},stop:async()=>{events.push('stop');return true;},finishMachineScan:async x=>{events.push(['finish',x.visual,x.audio]);return true;}};
 const opts={claim,approval,broker,apiKey:'mock-only',now:()=>0,inspect:async()=>({state:'verified',sha256:sha(video),audio,duration_ms:1000}),extract:async()=>Array(4).fill(thumbnail),reviewTransport:async(url,req)=>{events.push('moderate');n++;const r=new Response(JSON.stringify({results:[{flagged:false}]}),{status:200,headers:{'Content-Type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;},captionTransport:async url=>{events.push('captionRead');const r=new Response('WEBVTT\n\n00:00.000 --> 00:01.000\nBasketball\n',{status:200,headers:{'Content-Type':'text/vtt'}});Object.defineProperty(r,'url',{value:url});return r;}};
 return {opts,events,mux};
}
test('complete silent composition records only held; stop precedes exact acknowledgement',async()=>{const {opts,events}=setup();const r=await runStorySupplementalWorker(opts);assert.equal(r.state,'stopped_held');assert.equal(r.publication_authorized,false);assert.equal(events.filter(x=>x==='moderate').length,5);assert.equal(events.filter(x=>x==='reserve').length,5);assert.equal(events.filter(x=>x==='settle').length,5);assert.deepEqual(events.slice(-2),['stop',['finish','incomplete','no_audio']]);});
test('audio composition checks signed captions and six reserved review requests',async()=>{const {opts,events}=setup(true);const r=await runStorySupplementalWorker(opts);assert.equal(r.state,'stopped_held');assert.equal(events.filter(x=>x==='moderate').length,6);assert.ok(events.indexOf('captionReserve')<events.indexOf('captionRead'));assert.deepEqual(events.at(-1),['finish','incomplete','incomplete']);});
test('Mux flag never contacts either provider and records flagged',async()=>{const {opts,events,mux}=setup(true);mux.state='flagged';assert.equal((await runStorySupplementalWorker(opts)).state,'stopped_flagged');assert.ok(!events.includes('moderate')&&!events.includes('captionRead'));assert.deepEqual(events.at(-1),['finish','flagged','incomplete']);});
test('denied admission and exact byte mismatch never reach provider',async()=>{for(const change of [o=>o.broker.begin=async()=>false,o=>o.broker.readExact=async()=>({video:Buffer.from('wrong'),thumbnail})]){const {opts,events}=setup();change(opts);assert.ok(['admission_unconfirmed','stopped_held'].includes((await runStorySupplementalWorker(opts)).state));assert.ok(!events.includes('moderate'));}});
test('provider unknown reply stops without new request or release',async()=>{const {opts,events}=setup();opts.reviewTransport=async()=>{events.push('moderate');throw Error('timeout');};assert.equal((await runStorySupplementalWorker(opts)).state,'stopped_held');assert.equal(events.filter(x=>x==='moderate').length,1);assert.ok(!events.includes('settle'));});
test('failed stop never acknowledges decision; no replay',async()=>{const {opts,events}=setup();opts.broker.stop=async()=>false;assert.equal((await runStorySupplementalWorker(opts)).state,'stop_unconfirmed');assert.ok(!events.some(x=>Array.isArray(x)&&x[0]==='finish'));});
test('lost finish acknowledgement stops and never retries',async()=>{const {opts,events}=setup();opts.broker.finishMachineScan=async()=>{events.push('finish');throw Error('lost');};assert.equal((await runStorySupplementalWorker(opts)).state,'ack_unconfirmed');assert.equal(events.filter(x=>x==='finish').length,1);});
test('async current failure after admission stops before media provider request',async()=>{const {opts,events}=setup();let n=0;opts.broker.assertScanCurrent=async()=>++n<3;assert.equal((await runStorySupplementalWorker(opts)).state,'stopped_held');assert.ok(!events.includes('moderate'));assert.ok(events.includes('stop'));});

test('real local synthetic audio-video inspection and frame extraction, mocked captions/provider',async()=>{
 const {execFileSync}=await import('node:child_process'),{mkdtempSync,readFileSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const {inspectVideoBytes}=await import('./run-story-video-inspection.mjs'),{extractStoryReviewFrames}=await import('../lib/hoopfeed/story-supplemental-review.mjs');
 const dir=mkdtempSync(join(tmpdir(),'hc-story-audio-offline-'));
 try{
  const path=join(dir,'clip.mp4');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=64x64:r=30:d=1','-f','lavfi','-i','sine=frequency=440:duration=1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',path]);
  const bytes=readFileSync(path),facts=await inspectVideoBytes(bytes,'video/mp4');assert.equal(facts.audio,true);assert.equal(facts.state,'verified');
  const images=await extractStoryReviewFrames(bytes,facts.duration_ms);
  assert.ok(images.length>=4);
  const {opts,events,mux}=setup(true);
  opts.claim={...opts.claim,video_sha256:sha(bytes),thumbnail_sha256:sha(images[0]),duration_ms:facts.duration_ms};
  opts.approval={...opts.approval,video_sha256:opts.claim.video_sha256};mux.video_sha256=opts.claim.video_sha256;
  opts.broker.readExact=async()=>({video:bytes,thumbnail:images[0]});opts.inspect=inspectVideoBytes;opts.extract=extractStoryReviewFrames;
  // Pure tone carries no speech. The deliberate missing-caption fixture must
  // remain held; it cannot be silently promoted to no_audio.
  opts.broker.readCaption=async()=>null;
  const result=await runStorySupplementalWorker(opts);
  assert.equal(result.state,'stopped_held');assert.equal(result.publication_authorized,false);
  assert.deepEqual(events.at(-1),['finish','incomplete','incomplete']);
  assert.equal(events.filter(x=>x==='moderate').length,images.length+1);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

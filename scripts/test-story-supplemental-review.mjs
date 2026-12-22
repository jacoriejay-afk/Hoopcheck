import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {extractStoryReviewFrames,reviewStorySupplemental} from '../lib/hoopfeed/story-supplemental-review.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'), id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const thumb=Buffer.from([255,216,255,217]), video=Buffer.from('synthetic'), now=()=>0;
function setup(audio=false){
 const claim={state:'claimed',job_id:id(1),scan_id:id(2),fence:id(3),video_id:id(4),thumbnail_id:id(5),source_sha256:'a'.repeat(64),video_sha256:sha(video),thumbnail_sha256:sha(thumb),video_version:'v1',thumbnail_version:'v2',audio,duration_ms:1000,expires_at:new Date(5000).toISOString()};
 const mux={state:'limited_clear_candidate',scan_id:claim.scan_id,video_sha256:claim.video_sha256,evidence_sha256:'b'.repeat(64)};
 const calls=[];
 return {calls,args:{claim,video,thumbnail:thumb,mux,now,assertCurrent:()=>true,inspect:async()=>({state:'verified',sha256:sha(video),audio,duration_ms:1000}),extract:async()=>Array(4).fill(thumb),review:async input=>{calls.push(input);return {state:'no_signal',input_sha256:input.input_sha256};}}};
}
test('silent candidate scans four frames and thumbnail; never approves',async()=>{const {args,calls}=setup();const r=await reviewStorySupplemental(args);assert.equal(r.state,'supplemental_candidate');assert.equal(r.visual,'incomplete');assert.equal(r.audio,'no_audio');assert.equal(r.publication_authorized,false);assert.equal(calls.length,5);assert.match(r.evidence_sha256,/^[a-f0-9]{64}$/);});
test('exact byte mismatch, Mux receipt mismatch, stale lease never call provider',async()=>{for(const mutate of [a=>a.video=Buffer.from('wrong'),a=>a.mux.scan_id=id(99),a=>a.now=()=>5000,a=>a.assertCurrent=()=>false]){const {args,calls}=setup();mutate(args);assert.equal((await reviewStorySupplemental(args)).state,'held');assert.equal(calls.length,0);}});
test('Mux flag stops before supplemental calls',async()=>{const {args,calls}=setup();args.mux.state='flagged';assert.equal((await reviewStorySupplemental(args)).state,'flagged');assert.equal(calls.length,0);});
test('missing frame or uncertain/malformed/missing provider response holds',async()=>{for(const mutate of [a=>a.extract=async()=>[thumb],a=>a.review=async()=>null,a=>a.review=async i=>({state:'uncertain',input_sha256:i.input_sha256}),a=>a.review=async()=>({state:'no_signal',input_sha256:'bad'})]){const {args}=setup();mutate(args);assert.equal((await reviewStorySupplemental(args)).state,'held');}});
test('mid-scan withdrawal stops before another provider call',async()=>{const {args}=setup();let n=0;args.assertCurrent=()=>n===0;args.review=async i=>{n++;return {state:'no_signal',input_sha256:i.input_sha256};};assert.equal((await reviewStorySupplemental(args)).state,'held');assert.equal(n,1);});
test('visual flag stops',async()=>{const {args}=setup();args.review=async i=>({state:'review',input_sha256:i.input_sha256});const r=await reviewStorySupplemental(args);assert.equal(r.state,'flagged');assert.equal(r.visual,'flagged');});
test('audio never clears without an exact complete supported transcript',async()=>{for(const transcript of [undefined,{state:'verified',video_sha256:sha(video),segments:[{start_ms:0,end_ms:900,text:'basketball',language_supported:true}]},{state:'verified',video_sha256:sha(video),segments:[{start_ms:0,end_ms:1000,text:'basketball',language_supported:false}]}]){const {args,calls}=setup(true);args.transcript=transcript;assert.equal((await reviewStorySupplemental(args)).state,'held');assert.equal(calls.length,5);}});
test('exact transcript is reviewed and a flag blocks; no signal remains only candidate',async()=>{for(const state of ['review','no_signal']){const {args}=setup(true);args.transcript={state:'verified',video_sha256:sha(video),segments:[{start_ms:0,end_ms:1000,text:'basketball',language_supported:true}]};args.review=async i=>({state:i.input.type==='text'?state:'no_signal',input_sha256:i.input_sha256});const r=await reviewStorySupplemental(args);assert.equal(r.state,state==='review'?'flagged':'supplemental_candidate');assert.equal(r.audio,state==='review'?'flagged':'incomplete');assert.equal(r.publication_authorized,false);}});
test('real local synthetic MP4 yields four bounded JPEGs and no network',async()=>{const dir=mkdtempSync(join(tmpdir(),'hc-synthetic-'));try{const path=join(dir,'test.mp4');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=64x64:r=30:d=1','-c:v','libx264','-pix_fmt','yuv420p',path]);const frames=await extractStoryReviewFrames(readFileSync(path),1000);assert.equal(frames.length,4);assert.ok(frames.every(f=>f[0]===255&&f[1]===216));}finally{rmSync(dir,{recursive:true,force:true});}});

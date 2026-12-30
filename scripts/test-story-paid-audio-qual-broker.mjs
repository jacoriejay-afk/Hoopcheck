import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStoryPaidAudioQualificationBroker,STORY_PAID_AUDIO_QUAL_SQL as sql} from '../lib/hoopfeed/story-paid-audio-qual-broker.mjs';
const hash='a'.repeat(64),expiry='2026-12-30T06:10:00.000Z';
const claim={state:'claimed',audio:true,duration_ms:4000,job_id:randomUUID(),scan_id:randomUUID(),fence:randomUUID(),video_id:randomUUID(),video_version:'version',source_sha256:hash,video_sha256:hash,thumbnail_sha256:hash,expires_at:expiry};
const approval={scope:'story-paid-audio-review',model:'gpt-6.3-astra',qualification_only:true,permit_id:randomUUID(),job_id:claim.job_id,scan_id:claim.scan_id,fence:claim.fence,video_version:claim.video_version,source_sha256:claim.source_sha256,video_sha256:claim.video_sha256,authorization_sha256:hash,provider_budget_sha256:hash,fixture_evidence_sha256:hash,max_requests:2,expires_at:expiry};
function fixture(overrides={}){
 const seen=[];
 const broker=createStoryPaidAudioQualificationBroker({claim,approval,query:async (s,p)=>{seen.push([s,p]);return {rows:[{accepted:true}]};},assertRoleBinding:async (role,id)=>role==='hoopcheck_story_paid_audio_qualifier'&&id.job_id===claim.job_id,now:()=>Date.parse('2026-12-30T06:00:00Z'),...overrides});
 return {seen,broker};
}
const req={permit_id:approval.permit_id,job_id:claim.job_id,scan_id:claim.scan_id,fence:claim.fence,video_sha256:hash,video_version:'version',model:approval.model,sequence:1,input_sha256:hash,samples:192000,sample_rate:48000};
test('exact role / source / permit and byte-bound SQL selectors',async()=>{
 const {seen,broker}=fixture();
 assert.equal(await broker.assertCurrent(claim,approval),true);
 assert.equal(await broker.reserve(req),true);
 assert.equal(await broker.settle({...req,state:'audio_candidate',receipt_sha256:hash,usage_input_tokens:600,usage_output_tokens:100}),true);
 assert.equal(await broker.stop(),true);
 assert.deepEqual(seen.map(x=>x[0]),[sql.current,sql.reserve,sql.settle,sql.stop]);
 assert.deepEqual(seen[0][1],[approval.permit_id,claim.job_id,claim.scan_id,claim.fence,hash,claim.video_id,'version',hash,hash,hash,hash,hash,4000,2,expiry]);
 assert.deepEqual(seen[1][1].slice(-4),[1,hash,192000,48000]);
 assert.deepEqual(seen[2][1].slice(-4),['audio_candidate',hash,600,100]);
});
test('no query for wrong identity, scope, samples, receipt or role',async()=>{
 const {seen,broker}=fixture();
 assert.equal(await broker.assertCurrent({...claim,video_id:randomUUID()},approval),false);
 assert.equal(await broker.reserve({...req,video_version:'wrong'}),false);
 assert.equal(await broker.reserve({...req,samples:1000}),false);
 assert.equal(await broker.reserve({...req,sequence:3}),false);
 assert.equal(await broker.settle({...req,state:'approved',receipt_sha256:hash,usage_input_tokens:600,usage_output_tokens:100}),false);
 assert.equal(await broker.settle({...req,state:'audio_candidate',receipt_sha256:hash,usage_input_tokens:3001,usage_output_tokens:100}),false);
 assert.equal(seen.length,0);
 const denied=fixture({assertRoleBinding:async()=>false});
 assert.equal(await denied.broker.reserve(req),false);assert.equal(denied.seen.length,0);
 assert.throws(()=>fixture({approval:{...approval,qualification_only:false}}));
 assert.throws(()=>fixture({claim:{...claim,duration_ms:10001}}));
});
test('expiry and ambiguous acknowledgement fail closed; no automatic retries',async()=>{
 const expired=fixture({now:()=>Date.parse(expiry)});
 assert.equal(await expired.broker.reserve(req),false);
 assert.equal(expired.seen.length,0);
 assert.equal(await expired.broker.stop(),true);
 let calls=0;
 const unknown=fixture({query:async()=>{calls++;throw Error('ambiguous');}});
 assert.equal(await unknown.broker.reserve(req),false);
 assert.equal(calls,1);
});

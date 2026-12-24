// Stories clear adapter — the ONE finish path authorized to assert a
// `clear` verdict for a Story machine scan (owner authorization, Dec 24,
// 2026, CLOSE-ALL-BLOCKERS item 1; design evidence:
// docs/story-supplemental-clear-adapter-2026-12-24.md and the Dec 23 WS29
// provider audit).
//
// Coverage definition (the ONLY set on which `clear` may be asserted):
//   * Provider: OpenAI `omni-moderation-latest` (the house provider; the
//     moderation endpoint is free to use — $0), consumed through the
//     existing supplemental reviewer, so every provider call is reserved
//     and settled inside the scan's supplemental permit with a SHA-256
//     receipt, exactly as in the capped supplemental seam.
//   * Visual: EVERY frame of the exact claimed video at the seam's fixed
//     extraction density (4 fps over the full duration, exact expected
//     count, each frame a valid bounded JPEG) PLUS the exact claimed
//     thumbnail — every one classified `no_signal` by the provider.
//   * Audio: if the claimed media has NO audio track, the audio axis is
//     the verified fact `no_audio`. If it HAS an audio track, a complete
//     transcript must exist (verified state, segments contiguous from 0
//     to the exact duration, every segment language-supported) and EVERY
//     segment must be classified `no_signal`. Speech transcript is not
//     acoustic moderation; non-speech audio is therefore never cleared
//     beyond what its transcript covers, and an audio-bearing Story with
//     no complete transcript can NEVER clear here.
//   * Any provider flag anywhere -> the flagged lane. Any incomplete
//     coverage, provider error/uncertainty, digest mismatch, stale claim,
//     or ambiguity -> held (`incomplete`), exactly as the capped seam
//     behaves today. Nothing in this module weakens the held posture for
//     uncovered media, and the local ffmpeg scanner's held-by-design
//     behavior is untouched: this adapter is the supplemental seam's
//     finish, not a bypass of it.
//   * A `clear` finish maps to the database's `clean_candidate`; it is
//     NOT approval and NOT publication — the review lifecycle (file #8)
//     remains the publisher.
// The canonical evidence digest binds the claim identity, the exact byte
// digests, the coverage counts and every per-input provider signal, so a
// clear verdict is receipt-bound to the exact coverage set that produced
// it.
import {createHash} from 'node:crypto';
import {inspectVideoBytes} from '../../scripts/run-story-video-inspection.mjs';
import {extractStoryReviewFrames} from './story-supplemental-review.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const hex=/^[a-f0-9]{64}$/, uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const MAX=50*1024*1024, FPS=4, MAX_FRAMES=240, MAX_IMAGE=750000, MAX_FRAME_BYTES=32*1024*1024;
const PROVIDER='omni-moderation-latest';
const jpeg=b=>Buffer.isBuffer(b)&&b.length>=4&&b.length<=MAX_IMAGE&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217;
const held=()=>Object.freeze({state:'held',visual:'incomplete',audio:'incomplete',evidence_sha256:null,coverage:null,publication_authorized:false});
function claimValid(c){
 return c?.state==='claimed'&&[c.job_id,c.scan_id,c.fence,c.video_id,c.thumbnail_id].every(v=>typeof v==='string'&&uuid.test(v))&&
 [c.source_sha256,c.video_sha256,c.thumbnail_sha256].every(v=>typeof v==='string'&&hex.test(v))&&
 [c.video_version,c.thumbnail_version].every(v=>typeof v==='string'&&v.length>0&&v.length<=1024)&&
 typeof c.audio==='boolean'&&Number.isSafeInteger(c.duration_ms)&&c.duration_ms>0&&c.duration_ms<=60000&&Number.isFinite(Date.parse(c.expires_at));
}
// Normalized transcript contract, mirroring the capped seam's reader:
// exact video/scan binding, explicit contiguous time coverage ending at
// the exact duration, no unsupported language or empty segment. A
// transcript that is present but partial is NOT complete coverage.
export function validateStoryClearTranscript(t,c){
 if(!['verified','partial'].includes(t?.state)||t.video_sha256!==c.video_sha256||t.scan_id!==c.scan_id||!hex.test(t.evidence_sha256??'')||!Array.isArray(t.segments)||!t.segments.length||t.segments.length>240)return null;
 let end=0,total=0,priorStart=0,complete=t.state==='verified';
 const segments=[];
 for(const s of t.segments){
  if(!Number.isSafeInteger(s?.start_ms)||!Number.isSafeInteger(s?.end_ms)||s.start_ms<priorStart||s.end_ms<=s.start_ms||s.end_ms>c.duration_ms||typeof s.text!=='string'||s.text.length>4000||!s.text.trim()||s.language_supported!==true)return null;
  if(s.start_ms!==end)complete=false;
  priorStart=s.start_ms;end=Math.max(end,s.end_ms);total+=s.text.length;segments.push(Object.freeze({...s}));
 }
 if(total>24000)return null;
 return {complete:complete&&end===c.duration_ms,segments,evidence_sha256:t.evidence_sha256};
}
// Full-coverage OpenAI review. `review` is the supplemental reviewer
// (createStorySupplementalReviewer): every call is permit-reserved and
// receipt-settled by that module; this function only consumes its
// normalized signals and refuses to clear on anything but a complete,
// fully `no_signal` coverage set.
export async function reviewStorySupplementalClear({claim,video,thumbnail,transcript,review,assertCurrent,inspect=inspectVideoBytes,extract=extractStoryReviewFrames,now=Date.now}={}){
 try{
  if(!claimValid(claim)||typeof review!=='function'||typeof assertCurrent!=='function'||typeof now!=='function'||!Buffer.isBuffer(video)||!video.length||video.length>MAX||!jpeg(thumbnail))return held();
  const c=Object.freeze({...claim}),v=Buffer.from(video),thumb=Buffer.from(thumbnail);
  const current=async()=>{if(now()>=Date.parse(c.expires_at)||await assertCurrent(c)!==true||now()>=Date.parse(c.expires_at))throw Error('Stale claim');};
  await current();
  if(sha(v)!==c.video_sha256||sha(thumb)!==c.thumbnail_sha256)return held();
  const coverage={provider:PROVIDER,frames_expected:0,frames_classified:0,thumbnail_classified:false,transcript_required:c.audio,transcript_complete:null,transcript_segments_expected:0,transcript_segments_classified:0};
  const proof={adapter:'story-supplemental-clear/1',job:c.job_id,scan:c.scan_id,fence:c.fence,source:c.source_sha256,video:c.video_sha256,videoVersion:c.video_version,thumbnail:c.thumbnail_sha256,thumbnailVersion:c.thumbnail_version,coverage,signals:[]};
  const finish=async(state,visual,audio)=>{await current();return Object.freeze({state,visual,audio,evidence_sha256:sha(Buffer.from(JSON.stringify({...proof,state,visual,audio}))),coverage:Object.freeze({...coverage}),publication_authorized:false});};
  const facts=await inspect(v,'video/mp4');await current();
  if(facts?.state!=='verified'||facts.sha256!==c.video_sha256||facts.audio!==c.audio||Math.abs(facts.duration_ms-c.duration_ms)>250||!Number.isSafeInteger(facts.duration_ms))return held();
  const frames=await extract(v,facts.duration_ms);await current();
  coverage.frames_expected=Math.ceil(facts.duration_ms*FPS/1000);
  if(!Array.isArray(frames)||frames.length!==coverage.frames_expected||frames.length<1||frames.length>MAX_FRAMES||!frames.every(jpeg)||frames.reduce((n,f)=>n+f.length,0)>MAX_FRAME_BYTES)return held();
  async function check(kind,value){
   await current();const bytes=kind==='image'?Buffer.from(value):Buffer.from(value,'utf8'),input_sha256=sha(bytes);
   const input=kind==='image'?{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+bytes.toString('base64')}}:{type:'text',text:value};
   const r=await review(Object.freeze({model:PROVIDER,input,input_sha256}));await current();
   if(r?.input_sha256!==input_sha256||!['review','uncertain','no_signal'].includes(r.state))throw Error('Missing review');
   proof.signals.push([kind,input_sha256,r.state]);return r.state;
  }
  const images=[...frames,thumb];
  for(let i=0;i<images.length;i++){
   const result=await check('image',images[i]);
   if(result==='review')return await finish('flagged','flagged',c.audio?'incomplete':'no_audio');
   if(result!=='no_signal')return await finish('held','incomplete',c.audio?'incomplete':'no_audio');
   if(i<frames.length)coverage.frames_classified++;else coverage.thumbnail_classified=true;
  }
  // Defensive recount: classified frames must equal the expected full
  // set and the thumbnail must be classified before any clear is even
  // considered by the finish decision.
  if(coverage.frames_classified!==coverage.frames_expected||coverage.thumbnail_classified!==true)return await finish('held','incomplete',c.audio?'incomplete':'no_audio');
  if(!c.audio)return await finish('clear_candidate','clear','no_audio');
  const t=validateStoryClearTranscript(transcript,c);
  if(!t)return await finish('held','incomplete','incomplete');
  proof.transcript=t.evidence_sha256;coverage.transcript_segments_expected=t.segments.length;
  for(const segment of t.segments){
   const result=await check('text',segment.text);
   if(result==='review')return await finish('flagged','incomplete','flagged');
   if(result!=='no_signal')return await finish('held','incomplete','incomplete');
   coverage.transcript_segments_classified++;
  }
  coverage.transcript_complete=t.complete;
  if(!t.complete||coverage.transcript_segments_classified!==coverage.transcript_segments_expected)return await finish('held','incomplete','incomplete');
  return await finish('clear_candidate','clear','clear');
 }catch{return held();}
}
// The finish decision — the ONLY route from a review verdict to a
// `clear` finish. Pure and total: anything that is not the complete
// coverage set maps back to the capped seam's vocabulary (flagged stays
// flagged; everything else is incomplete / no_audio), so the caller can
// finish held through the pre-existing capped broker method.
export function decideStoryClearFinish(verdict,claim){
 const noClear=(visual,audio)=>Object.freeze({clear:false,visual,audio});
 if(!verdict||verdict.publication_authorized!==false||!hex.test(verdict.evidence_sha256??''))return noClear('incomplete',claim?.audio?'incomplete':'no_audio');
 if(verdict.state!=='clear_candidate'){
  // Preserve the review's own axes in the capped vocabulary, with the
  // same silent-media normalization the capped worker applies: a
  // no-audio claim finishes its audio axis as the verified fact
  // `no_audio`, never `incomplete`.
  if(!['flagged','incomplete'].includes(verdict.visual)||!['flagged','incomplete','no_audio'].includes(verdict.audio))return noClear('incomplete',claim?.audio?'incomplete':'no_audio');
  return noClear(verdict.visual,claim?.audio?verdict.audio:(verdict.audio==='flagged'?'flagged':'no_audio'));
 }
 if(verdict.state!=='clear_candidate'||verdict.visual!=='clear'||!['clear','no_audio'].includes(verdict.audio))return noClear('incomplete',claim?.audio?'incomplete':'no_audio');
 const cov=verdict.coverage;
 if(!cov||cov.provider!==PROVIDER||!Number.isSafeInteger(cov.frames_expected)||cov.frames_expected<1||cov.frames_classified!==cov.frames_expected||cov.thumbnail_classified!==true)return noClear('incomplete',claim?.audio?'incomplete':'no_audio');
 if(claim?.audio){
  if(verdict.audio!=='clear'||cov.transcript_required!==true||cov.transcript_complete!==true||!Number.isSafeInteger(cov.transcript_segments_expected)||cov.transcript_segments_expected<1||cov.transcript_segments_classified!==cov.transcript_segments_expected)return noClear('incomplete','incomplete');
 }else if(verdict.audio!=='no_audio'||cov.transcript_required!==false)return noClear('incomplete','no_audio');
 return Object.freeze({clear:true,visual:'clear',audio:verdict.audio});
}

// Clear-capable worker composition for the Story supplemental seam.
// Mirrors the capped composition (story-supplemental-worker.mjs) step
// for step — durable begin, exact-byte reads, permit-bound provider
// review, stop before finish, never a retry of an unconfirmed
// acknowledgement — with exactly two differences, both inside the
// Dec 24, 2026 owner authorization:
//   1. The review is reviewStorySupplementalClear (OpenAI
//      omni-moderation over the full frame set + complete transcript),
//      and no Mux evidence is required: the coverage set that may clear
//      is the OpenAI set defined in story-supplemental-clear-adapter.mjs.
//   2. The finish routes through decideStoryClearFinish: only a
//      complete-coverage verdict reaches the broker's
//      finishMachineScanClear; flagged and held outcomes finish through
//      the pre-existing capped finishMachineScan, byte-for-byte the
//      same vocabulary as today.
// Source-only composition. No route, cron, credentials, or production
// entry point by default; the ops runner supplies the broker, the
// permit approval, and the provider transport.
import {createHash} from 'node:crypto';
import {reviewStorySupplementalClear,decideStoryClearFinish} from './story-supplemental-clear-adapter.mjs';
import {createStorySupplementalReviewer,createStorySupplementalReservation} from './story-supplemental-provider.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hex=/^[a-f0-9]{64}$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=()=>Error('Story supplemental clear attempt held');
const safe=(state)=>Object.freeze({state,publication_authorized:false});
const opts=['begin','assertScanCurrent','readExact','readTranscript','querySupplemental','stop','finishMachineScan','finishMachineScanClear'];
export async function runStorySupplementalClearWorker({claim,approval,broker,reviewTransport,apiKey,inspect,extract,now=Date.now}={}){
 if(!claim||claim.state!=='claimed'||![claim.job_id,claim.scan_id,claim.fence].every(x=>uuid.test(x??''))||![claim.video_sha256,claim.thumbnail_sha256,claim.source_sha256].every(x=>hex.test(x??''))||
 typeof claim.audio!=='boolean'||!Number.isFinite(Date.parse(claim.expires_at))||!Number.isSafeInteger(claim.duration_ms)||claim.duration_ms<1||claim.duration_ms>60000||
 approval?.scope!=='story-supplemental-review'||approval.job_id!==claim.job_id||approval.scan_id!==claim.scan_id||approval.video_sha256!==claim.video_sha256||!uuid.test(approval.permit_id??'')||
 !Number.isSafeInteger(approval.max_requests)||approval.max_requests<1||approval.max_requests>481||!Number.isFinite(Date.parse(approval.expires_at))||Date.parse(approval.expires_at)>Date.parse(claim.expires_at)||
 !broker||!opts.every(k=>typeof broker[k]==='function')||typeof reviewTransport!=='function'||typeof now!=='function'||typeof apiKey!=='string'||!apiKey)return safe('not_admitted');
 const c=Object.freeze({...claim}),a=Object.freeze({...approval});
 const identity=Object.freeze({permit_id:a.permit_id,job_id:c.job_id,scan_id:c.scan_id,fence:c.fence,video_sha256:c.video_sha256,thumbnail_sha256:c.thumbnail_sha256,source_sha256:c.source_sha256});
 const current=async()=>now()<Date.parse(a.expires_at)&&now()<Date.parse(c.expires_at)&&await broker.assertScanCurrent(identity)===true&&now()<Date.parse(a.expires_at)&&now()<Date.parse(c.expires_at);
 let admitted=false,stopConfirmed=false,verdict=null;
 try{
  if(!await current())return safe('not_admitted');
  // begin must be a durable compare-and-set, bound to this exact permit.
  // An unknown acknowledgement is not authorization and must never be retried.
  if(await broker.begin(identity)!==true)throw fail();
  admitted=true;if(!await current())throw fail();
  const exact=await broker.readExact(c);
  if(!await current()||!Buffer.isBuffer(exact?.video)||exact.video.length<1||exact.video.length>50*1024*1024||!Buffer.isBuffer(exact?.thumbnail)||exact.thumbnail.length<4||exact.thumbnail.length>1048576||sha(exact.video)!==c.video_sha256||sha(exact.thumbnail)!==c.thumbnail_sha256)throw fail();
  const video=Buffer.from(exact.video),thumbnail=Buffer.from(exact.thumbnail);
  // Transcript is optional evidence supplied by the broker. An
  // audio-bearing claim without a complete transcript can never clear
  // (the adapter holds it); a silent claim needs none.
  let transcript=null;
  if(c.audio){transcript=await broker.readTranscript(identity);if(!await current())throw fail();}
  const reservations=createStorySupplementalReservation((q,p)=>broker.querySupplemental(q,p));
  const review=createStorySupplementalReviewer({claim:c,approval:a,apiKey,request:reviewTransport,...reservations,assertCurrent:current,now});
  verdict=await reviewStorySupplementalClear({claim:c,video,thumbnail,transcript,review,assertCurrent:current,inspect,extract,now});
 }catch{verdict=null;}
 finally{if(admitted){try{stopConfirmed=await broker.stop(identity)===true;}catch{}}}
 // A refused or unknown begin does not establish ownership. In particular,
 // a racing duplicate must never stop the attempt that another worker owns.
 // No provider work happens before affirmative admission; unknown admission
 // is held to natural permit expiry, never retried or used to stop another.
 if(!admitted)return safe('not_admitted');
 if(!stopConfirmed)return safe('stop_unconfirmed');
 // Never submit an unsigned / incomplete proof as clear. The DB finish
 // boundary rechecks the exact current job and object versions itself.
 // A stopped permit and active scan are separate; no provider calls after stop.
 if(!verdict||!hex.test(verdict.evidence_sha256??'')||verdict.publication_authorized!==false||!['flagged','held','clear_candidate'].includes(verdict.state))return safe('stopped_held');
 const decision=decideStoryClearFinish(verdict,c);
 const receipt=Object.freeze({...identity,evidence_sha256:verdict.evidence_sha256,visual:decision.visual,audio:decision.audio});
 try{
  const finished=decision.clear?await broker.finishMachineScanClear(receipt):await broker.finishMachineScan(receipt);
  if(finished!==true)return safe('ack_unconfirmed');
  return Object.freeze({state:decision.clear?'stopped_clear':(decision.visual==='flagged'||decision.audio==='flagged'?'stopped_flagged':'stopped_held'),evidence_sha256:receipt.evidence_sha256,publication_authorized:false});
 }catch{return safe('ack_unconfirmed');}
}

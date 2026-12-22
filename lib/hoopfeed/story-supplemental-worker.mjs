// Source-only worker composition. No route, cron, credentials, real provider
// request, publication, or role assumption by default. A separately verified
// broker supplies exact-version evidence, durable one-use admission and stop.
import {createHash} from 'node:crypto';
import {reviewStorySupplemental} from './story-supplemental-review.mjs';
import {createStorySupplementalReviewer,createStorySupplementalReservation} from './story-supplemental-provider.mjs';
import {readStoryMuxGeneratedTranscript} from './story-mux-transcript-review.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hex=/^[a-f0-9]{64}$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=()=>Error('Story supplemental attempt held');
const safe=(state)=>Object.freeze({state,publication_authorized:false});
const opts=['begin','assertScanCurrent','readExact','readMuxEvidence','readCaption','reserveCaptionRead','querySupplemental','stop','finishMachineScan'];
export async function runStorySupplementalWorker({claim,approval,broker,reviewTransport,captionTransport,apiKey,inspect,extract,now=Date.now}={}){
 if(!claim||claim.state!=='claimed'||![claim.job_id,claim.scan_id,claim.fence].every(x=>uuid.test(x??''))||![claim.video_sha256,claim.thumbnail_sha256,claim.source_sha256].every(x=>hex.test(x??''))||
 typeof claim.audio!=='boolean'||!Number.isFinite(Date.parse(claim.expires_at))||!Number.isSafeInteger(claim.duration_ms)||claim.duration_ms<1||claim.duration_ms>60000||
 approval?.scope!=='story-supplemental-review'||approval.job_id!==claim.job_id||approval.scan_id!==claim.scan_id||approval.video_sha256!==claim.video_sha256||!uuid.test(approval.permit_id??'')||
 !Number.isSafeInteger(approval.max_requests)||approval.max_requests<1||approval.max_requests>481||!Number.isFinite(Date.parse(approval.expires_at))||Date.parse(approval.expires_at)>Date.parse(claim.expires_at)||
 !broker||!opts.every(k=>typeof broker[k]==='function')||typeof reviewTransport!=='function'||typeof captionTransport!=='function'||typeof now!=='function'||typeof apiKey!=='string'||!apiKey)return safe('not_admitted');
 const c=Object.freeze({...claim}),a=Object.freeze({...approval});
 const identity=Object.freeze({permit_id:a.permit_id,job_id:c.job_id,scan_id:c.scan_id,fence:c.fence,video_sha256:c.video_sha256,thumbnail_sha256:c.thumbnail_sha256,source_sha256:c.source_sha256});
 const current=async()=>now()<Date.parse(a.expires_at)&&now()<Date.parse(c.expires_at)&&await broker.assertScanCurrent(identity)===true&&now()<Date.parse(a.expires_at)&&now()<Date.parse(c.expires_at);
 let admitted=false,beginAttempted=false,stopConfirmed=false,verdict=null;
 try{
  if(!await current())return safe('not_admitted');
  // begin must be a durable compare-and-set, bound to this exact permit.
  // An unknown acknowledgement is not authorization and must never be retried.
  beginAttempted=true;
  if(await broker.begin(identity)!==true)throw fail();
  admitted=true;if(!await current())throw fail();
  const exact=await broker.readExact(c);
  if(!await current()||!Buffer.isBuffer(exact?.video)||exact.video.length<1||exact.video.length>50*1024*1024||!Buffer.isBuffer(exact?.thumbnail)||exact.thumbnail.length<4||exact.thumbnail.length>1048576||sha(exact.video)!==c.video_sha256||sha(exact.thumbnail)!==c.thumbnail_sha256)throw fail();
  const video=Buffer.from(exact.video),thumbnail=Buffer.from(exact.thumbnail);
  const mux=await broker.readMuxEvidence(identity);
  if(!await current()||mux?.scan_id!==c.scan_id||mux.video_sha256!==c.video_sha256||!hex.test(mux.evidence_sha256??'')||!['flagged','limited_clear_candidate'].includes(mux.state))throw fail();
  let transcript;
  if(c.audio&&mux.state!=='flagged'){
   const track=await broker.readCaption(identity,mux);
   if(!await current())throw fail();
   if(track){
    transcript=await readStoryMuxGeneratedTranscript({claim:c,mux,asset:track.asset,trackId:track.trackId,languageAllowlist:track.languageAllowlist,token:track.token,request:captionTransport,reserveRead:x=>broker.reserveCaptionRead(identity,x),assertCurrent:async x=>await current()&&await broker.assertScanCurrent(identity,x)===true,now});
   }
  }
  const reservations=createStorySupplementalReservation((q,p)=>broker.querySupplemental(q,p));
  const review=createStorySupplementalReviewer({claim:c,approval:a,apiKey,request:reviewTransport,...reservations,assertCurrent:current,now});
  verdict=await reviewStorySupplemental({claim:c,video,thumbnail,mux,transcript,review,assertCurrent:current,inspect,extract,now});
 }catch{verdict=null;}
 finally{if(beginAttempted){try{stopConfirmed=await broker.stop(identity)===true;}catch{}}}
 if(!admitted)return safe(stopConfirmed?'admission_unconfirmed':'stop_unconfirmed');
 if(!stopConfirmed)return safe('stop_unconfirmed');
 // Never submit an unsigned / incomplete proof as clean. The existing DB
 // finish boundary rechecks the exact current job and object versions itself.
 // A stopped permit and active scan are separate; no provider calls after stop.
 if(!verdict||!hex.test(verdict.evidence_sha256??'')||verdict.publication_authorized!==false||!['flagged','held','supplemental_candidate'].includes(verdict.state))return safe('stopped_held');
 const visual=verdict.visual==='flagged'?'flagged':'incomplete';
 const audio=c.audio?(verdict.audio==='flagged'?'flagged':'incomplete'):'no_audio';
 const receipt=Object.freeze({...identity,evidence_sha256:verdict.evidence_sha256,visual,audio});
 try{
  if(await broker.finishMachineScan(receipt)!==true)return safe('ack_unconfirmed');
  return Object.freeze({state:visual==='flagged'||audio==='flagged'?'stopped_flagged':'stopped_held',evidence_sha256:receipt.evidence_sha256,publication_authorized:false});
 }catch{return safe('ack_unconfirmed');}
}

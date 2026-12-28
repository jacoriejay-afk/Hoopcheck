// Local storage-backed Reel candidate. No Mux, web route, live job claim,
// provider API, storage write, signed URL, or publishing privilege.
import {createHash} from "node:crypto";
import {validateReelLease} from "./reel-source-lease.mjs";
import {inspectVideoBytes} from "../../scripts/run-story-video-inspection.mjs";
import {transcodeVerifiedVideo} from "../../scripts/run-story-video-transcode.mjs";
import {reviewStorySupplementalClear} from "../hoopfeed/story-supplemental-clear-adapter.mjs";

const MAX=50*1024*1024,THUMB=750000;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{64}$/;
const sha=b=>createHash("sha256").update(b).digest("hex");
const hashObject=v=>sha(Buffer.from(JSON.stringify(v),"utf8"));
const held=()=>Object.freeze({state:"held",publication_authorized:false});
const dimensions=f=>Number.isSafeInteger(f?.width)&&Number.isSafeInteger(f?.height)&&
 Math.min(f.width,f.height)>0&&Math.min(f.width,f.height)<=1080&&Math.max(f.width,f.height)<=1920;
const duration=f=>Number.isSafeInteger(f?.duration_ms)&&f.duration_ms>=1&&f.duration_ms<=60000;
const jpeg=b=>Buffer.isBuffer(b)&&b.length>=4&&b.length<=THUMB&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217;
const bind=(j)=>Object.freeze({post_id:j.post_id,owner_id:j.owner_id,fence:j.fence,source_id:j.source_id,source_sha256:j.approved_sha256,source_reference:j.source_reference,source_bytes:j.source_bytes,content_type:j.content_type});

export async function prepareStorageReel({postId,lease,bytes,assertCurrent,inspect=inspectVideoBytes,transcode=transcodeVerifiedVideo}={}){
 let input,encoded,thumbnail;
 try{
  if(typeof postId!=="string"||!UUID.test(postId)||typeof assertCurrent!=="function"||!lease)return held();
  const j=bind(validateReelLease(lease,postId));
  if(!Buffer.isBuffer(bytes)||bytes.length!==j.source_bytes||bytes.length>MAX)return held();
  input=Buffer.from(bytes);
  const current=async()=>{if(await assertCurrent(j)!==true)throw Error("Reel lease held");};
  await current();
  if(sha(input)!==j.source_sha256)return held();
  const f=await inspect(input,j.content_type);
  await current();
  if(f?.state!=="verified"||f.sha256!==j.source_sha256||!dimensions(f)||!duration(f)||typeof f.audio!=="boolean"||sha(input)!==j.source_sha256)return held();
  const out=await transcode(input,{content_type:j.content_type,size_bytes:j.source_bytes,source_digest:j.source_sha256,duration_ms:f.duration_ms,audio:f.audio});
  await current();
  if(!Buffer.isBuffer(out?.encoded)||out.encoded.length<1||out.encoded.length>MAX||
   !jpeg(out?.thumbnail)||sha(input)!==j.source_sha256)return held();
  encoded=Buffer.from(out.encoded);thumbnail=Buffer.from(out.thumbnail);
  const videoDigest=sha(encoded),thumbDigest=sha(thumbnail);
  const v=await inspect(encoded,"video/mp4");
  await current();
  if(v?.state!=="verified"||v.sha256!==videoDigest||sha(encoded)!==videoDigest||sha(thumbnail)!==thumbDigest||
   !dimensions(v)||!duration(v)||Math.abs(f.duration_ms-v.duration_ms)>250||f.audio!==v.audio)return held();
  const evidence=Object.freeze({kind:"reel-storage-transcode/1",...j,video_sha256:videoDigest,
   thumbnail_sha256:thumbDigest,video_bytes:encoded.length,thumbnail_bytes:thumbnail.length,
   video_width:v.width,video_height:v.height,duration_ms:v.duration_ms,audio:v.audio});
  const result=Object.freeze({state:"prepared",evidence,evidence_sha256:hashObject(evidence),encoded,thumbnail,publication_authorized:false});
  encoded=undefined;thumbnail=undefined;
  return result;
 }catch{return held();}
 finally{input?.fill(0);encoded?.fill(0);thumbnail?.fill(0);}
}

// Only trusted receipt-bound output readbacks reach the shared visual analyzer.
// The Reel-specific authority must check the exact current object IDs/versions,
// the original source ownership/consent, and the immutable scan grant before and
// after every review. There is no Story database or Story permit impersonation.
export async function reviewStorageReel({receipt,video,thumbnail,assertCurrent,review,inspect=inspectVideoBytes,extract,now=Date.now}={}){
 let v,t;
 try{
  const r=receipt;
  if(!r||r.state!=="claimed"||r.kind!=="reel-storage-scan/1"||
   ![r.post_id,r.owner_id,r.source_id,r.fence,r.scan_id,r.video_id,r.thumbnail_id].every(x=>typeof x==="string"&&UUID.test(x))||
   r.video_id===r.thumbnail_id||![r.source_sha256,r.video_sha256,r.thumbnail_sha256,r.transcode_evidence_sha256].every(x=>typeof x==="string"&&SHA.test(x))||
   ![r.video_version,r.thumbnail_version].every(x=>typeof x==="string"&&x.length>0&&x.length<=1024)||
   !duration(r)||typeof r.audio!=="boolean"||!Number.isSafeInteger(r.video_bytes)||r.video_bytes<1||r.video_bytes>MAX||
   !Number.isSafeInteger(r.thumbnail_bytes)||r.thumbnail_bytes<4||r.thumbnail_bytes>THUMB||
   !Number.isFinite(Date.parse(r.expires_at))||typeof assertCurrent!=="function"||typeof review!=="function"||
   !Buffer.isBuffer(video)||video.length!==r.video_bytes||!jpeg(thumbnail)||thumbnail.length!==r.thumbnail_bytes)return held();
  const c=Object.freeze({...r});v=Buffer.from(video);t=Buffer.from(thumbnail);
  const alive=async()=>now()<Date.parse(c.expires_at)&&await assertCurrent(c)===true&&now()<Date.parse(c.expires_at);
  if(!await alive()||sha(v)!==c.video_sha256||sha(t)!==c.thumbnail_sha256)return held();
  const receipts=[],seenReceipts=new Set();
  const analysis=await reviewStorySupplementalClear({
   // The shared pure analyzer uses generic job/scan/fence and byte facts.
   // It performs zero database work and returns no publication permission.
   claim:{state:"claimed",job_id:c.post_id,scan_id:c.scan_id,fence:c.fence,
    source_sha256:c.source_sha256,video_sha256:c.video_sha256,thumbnail_sha256:c.thumbnail_sha256,
    video_id:c.video_id,thumbnail_id:c.thumbnail_id,video_version:c.video_version,thumbnail_version:c.thumbnail_version,
    audio:c.audio,duration_ms:c.duration_ms,expires_at:c.expires_at},
   video:v,thumbnail:t,assertCurrent:alive,inspect,extract,now,
   // Do not guess transcript coverage. Audio-bearing Reels may get flagged
   // on imagery but cannot clear until a trusted independent audio path exists.
   transcript:null,
   review:async input=>{
    if(!await alive())throw Error("Reel scan expired");
    const sequence=receipts.length+1,scope=Object.freeze({kind:c.kind,post_id:c.post_id,owner_id:c.owner_id,
     source_id:c.source_id,source_sha256:c.source_sha256,scan_id:c.scan_id,fence:c.fence,
     video_id:c.video_id,video_version:c.video_version,video_sha256:c.video_sha256,
     thumbnail_id:c.thumbnail_id,thumbnail_version:c.thumbnail_version,thumbnail_sha256:c.thumbnail_sha256,
     sequence,input_sha256:input.input_sha256});
    const result=await review(input,scope);
    if(!await alive()||!result||result.input_sha256!==input.input_sha256||
     result.scope_sha256!==hashObject(scope)||!SHA.test(result.receipt_sha256??"")||seenReceipts.has(result.receipt_sha256)||
     !["review","no_signal","uncertain"].includes(result.state))throw Error("Unverified Reel review receipt");
    seenReceipts.add(result.receipt_sha256);
    receipts.push([sequence,input.input_sha256,result.state,result.receipt_sha256]);
    return Object.freeze({state:result.state,input_sha256:result.input_sha256});
   }});
  if(!await alive()||!analysis||analysis.publication_authorized!==false||!SHA.test(analysis.evidence_sha256??"")||!receipts.length)return held();
  const state=analysis.state==="flagged"?"flagged":analysis.state==="clear_candidate"&&c.audio===false?"clear_candidate":"held";
  const evidence_sha256=hashObject({kind:c.kind,post_id:c.post_id,owner_id:c.owner_id,source_id:c.source_id,
   source_sha256:c.source_sha256,fence:c.fence,scan_id:c.scan_id,video_id:c.video_id,video_version:c.video_version,
   video_sha256:c.video_sha256,thumbnail_id:c.thumbnail_id,thumbnail_version:c.thumbnail_version,thumbnail_sha256:c.thumbnail_sha256,
   transcode_evidence_sha256:c.transcode_evidence_sha256,analysis_sha256:analysis.evidence_sha256,receipts,state});
  return Object.freeze({state,evidence_sha256,coverage:analysis.coverage,publication_authorized:false});
 }catch{return held();}
 finally{v?.fill(0);t?.fill(0);}
}

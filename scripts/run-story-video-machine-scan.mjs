// Automated machine-moderation scanner for private Story video. Claims one
// job's machine scan under the dedicated database role, downloads the exact
// transcoded bytes the claim binds, analyzes them locally, and finishes the
// scan with the claim/finish contract's verdict vocabulary and a canonical
// evidence digest. Never publishes, never records a human review, never
// deletes storage, and never sends media to a third-party provider.
//
// Honesty boundary (see docs/story-video-machine-scan-2026-12-23.md): local
// ffmpeg signals are technical evidence, not policy-coverage classification.
// The repository's own supplemental and frame-review libraries cap local
// signals below a clear verdict, so this worker never asserts 'clear' or
// 'flagged': a completed local scan finishes 'incomplete' on the uncovered
// axis and the database records 'held' for the review lifecycle, with the
// full local signal record bound into the evidence digest. The one verdict
// local verification can honestly produce is audio 'no_audio', which the
// finish function itself requires to match the inspected audio fact.
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {inspectVideoBytes,InvalidVideo,resolveStoryWorkerTarget,storyWorkerKeyMatches} from "./run-story-video-inspection.mjs";
import {extractStoryReviewFrames} from "../lib/hoopfeed/story-supplemental-review.mjs";
import {storyDecoderEnv} from "../lib/hoopfeed/story-decoder-env.mjs";
const exec=promisify(execFile);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,hex=/^[a-f0-9]{64}$/;
const MAX=50*1024*1024,MAX_THUMB=1048576,ANALYZER="hoopcheck-story-local-scan/1";
const digest=b=>createHash("sha256").update(b).digest("hex");
const jpeg=b=>Buffer.isBuffer(b)&&b.length>=4&&b.length<=MAX_THUMB&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217;
export {resolveStoryWorkerTarget};
export function validateMachineScanClaim(v){
 if(!v||v.state!=="claimed"||![v.job_id,v.scan_id,v.fence,v.video_id,v.thumbnail_id].every(x=>typeof x==="string"&&uuid.test(x))
 ||![v.source_sha256,v.video_sha256,v.thumbnail_sha256].every(x=>typeof x==="string"&&hex.test(x))
 ||![v.video_version,v.thumbnail_version].every(x=>typeof x==="string"&&x.length>0&&x.length<=1024)
 ||typeof v.audio!=="boolean"||!Number.isSafeInteger(v.duration_ms)||v.duration_ms<1||v.duration_ms>60000
 ||!Number.isFinite(Date.parse(v.expires_at))
 ||typeof v.video_path!=="string"||typeof v.thumbnail_path!=="string")throw Error("Invalid machine scan claim.");
 const prefix="story-processed/",suffix="/"+v.job_id+"/"+v.fence+"/";
 if(!v.video_path.startsWith(prefix)||!v.video_path.endsWith(suffix+"video.mp4")||!v.thumbnail_path.startsWith(prefix)||!v.thumbnail_path.endsWith(suffix+"thumbnail.jpg")
 ||v.video_path.slice(0,-("video.mp4".length))!==v.thumbnail_path.slice(0,-("thumbnail.jpg".length)))throw Error("Invalid machine scan claim.");
 return Object.freeze({...v});
}
// The verdicts a local scan can honestly finish with. 'no_audio' is a
// verified fact carried by the claim (and enforced again by the finish
// function); every content axis stays 'incomplete' because no local
// component produces policy-coverage classification.
export function machineScanVerdicts(claim){
 return Object.freeze({visual:"incomplete",audio:claim.audio?"incomplete":"no_audio"});
}
export function buildScanEvidence(claim,analysis){
 const doc={analyzer:ANALYZER,job:claim.job_id,scan:claim.scan_id,fence:claim.fence,
  source_sha256:claim.source_sha256,video_sha256:claim.video_sha256,video_version:claim.video_version,
  thumbnail_sha256:claim.thumbnail_sha256,thumbnail_version:claim.thumbnail_version,
  duration_ms:claim.duration_ms,audio:claim.audio,ok:analysis.ok===true,reason:analysis.reason??null,
  signals:analysis.signals??null,
  coverage:{visual_classification:"not_produced_locally",audio_classification:claim.audio?"not_produced_locally":"not_applicable",frame_sampling:"4fps_full_duration",decode:"full_file"}};
 return Object.freeze({doc,evidence_sha256:digest(Buffer.from(JSON.stringify(doc)))});
}
function parseTimedEvents(text,label){
 const starts=[...text.matchAll(new RegExp(label+"_start:\\s*([0-9.]+)","g"))].map(m=>Number(m[1]));
 const ends=[...text.matchAll(new RegExp(label+"_end:\\s*([0-9.]+)","g"))].map(m=>Number(m[1]));
 let seconds=0;for(let i=0;i<Math.min(starts.length,ends.length);i++)if(ends[i]>starts[i])seconds+=ends[i]-starts[i];
 return {events:starts.length,seconds:Math.round(seconds*1000)/1000};
}
// Real local signal processing over the exact claimed bytes: full inspection
// re-verification, contract-density frame extraction, black/freeze segment
// measurement, and (when audio exists) silence and loudness measurement.
// Any failure is reported as a reason, never converted into a verdict.
export async function analyzeStoryMedia(video,thumbnail,claim,{inspect=inspectVideoBytes,extract=extractStoryReviewFrames,binary="ffmpeg"}={}){
 if(!Buffer.isBuffer(video)||digest(video)!==claim.video_sha256||!jpeg(thumbnail)||digest(thumbnail)!==claim.thumbnail_sha256)return {ok:false,reason:"digest_mismatch",signals:null};
 let facts;
 try{facts=await inspect(Buffer.from(video),"video/mp4");}
 catch(e){return {ok:false,reason:e instanceof InvalidVideo?"decode_failed":"inspector_unavailable",signals:null};}
 if(facts?.state!=="verified"||facts.sha256!==claim.video_sha256||facts.audio!==claim.audio||Math.abs(facts.duration_ms-claim.duration_ms)>250)return {ok:false,reason:"inspection_mismatch",signals:null};
 let frames;
 try{frames=await extract(Buffer.from(video),facts.duration_ms,{binary});}
 catch{return {ok:false,reason:"frame_extraction_failed",signals:null};}
 if(!Array.isArray(frames)||frames.length!==Math.ceil(facts.duration_ms*4/1000)||!frames.every(jpeg))return {ok:false,reason:"frame_coverage_incomplete",signals:null};
 const dir=await mkdtemp(join(tmpdir(),"hc-story-scan-")),src=join(dir,"video.mp4");
 try{
  await writeFile(src,video,{mode:0o600});
  const base=["-nostdin","-v","info","-xerror","-protocol_whitelist","file,pipe","-f","mov","-enable_drefs","0","-use_absolute_path","0","-threads","2","-i",src];
  let visualText;
  try{visualText=(await exec(binary,[...base,"-map","0:v:0","-an","-vf","blackdetect=d=0.5:pix_th=0.98,freezedetect=n=0.003:d=1","-f","null","-"],{timeout:60000,maxBuffer:512*1024,windowsHide:true,env:storyDecoderEnv()})).stderr;}
  catch(e){if(e?.code==="ENOENT"||e?.killed||e?.signal)return {ok:false,reason:"analyzer_unavailable",signals:null};return {ok:false,reason:"signal_pass_failed",signals:null};}
  const black=parseTimedEvents(visualText,"black"),freeze=parseTimedEvents(visualText,"freeze");
  const signals={frames:frames.length,black_segments:black.events,black_seconds:black.seconds,freeze_segments:freeze.events,freeze_seconds:freeze.seconds,silence_seconds:null,silence_events:null,mean_volume_db:null,max_volume_db:null};
  if(claim.audio){
   let audioText;
   try{audioText=(await exec(binary,[...base,"-map","0:a:0","-vn","-af","silencedetect=noise=-50dB:d=0.5,volumedetect","-f","null","-"],{timeout:60000,maxBuffer:512*1024,windowsHide:true,env:storyDecoderEnv()})).stderr;}
   catch(e){if(e?.code==="ENOENT"||e?.killed||e?.signal)return {ok:false,reason:"analyzer_unavailable",signals:null};return {ok:false,reason:"signal_pass_failed",signals:null};}
   const silence=parseTimedEvents(audioText,"silence");
   const mean=audioText.match(/mean_volume:\s*(-?[0-9.]+|-inf) dB/),max=audioText.match(/max_volume:\s*(-?[0-9.]+|-inf) dB/);
   signals.silence_seconds=silence.seconds;signals.silence_events=silence.events;
   signals.mean_volume_db=mean?(mean[1]==="-inf"?-Infinity:Number(mean[1])):null;
   signals.max_volume_db=max?(max[1]==="-inf"?-Infinity:Number(max[1])):null;
  }
  return {ok:true,reason:null,signals};
 }finally{await rm(dir,{recursive:true,force:true});}
}
async function fetchBounded(origin,key,path,type,max,request){
 const url=new URL(origin);
 if(url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname))||url.username||url.password||url.pathname!=="/"||url.search||url.hash||typeof key!=="string"||!key||/\s/.test(key))throw Error("Invalid worker configuration.");
 url.pathname="/storage/v1/object/authenticated/hoopfeed-private-videos/"+path;
 const res=await request(url,{headers:{Authorization:"Bearer "+key,apikey:key,"Accept-Encoding":"identity"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)});
 if(!res.ok||!res.body||res.headers.get("content-type")?.split(";")[0]!==type||res.headers.has("content-encoding")&&res.headers.get("content-encoding")!=="identity")throw Error("Private processed object unavailable.");
 const declared=res.headers.get("content-length");
 if(declared!==null&&Number(declared)>max)throw Error("Processed object too large.");
 const reader=res.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error("Processed object too large.");}chunks.push(Buffer.from(value));}}
 finally{reader.releaseLock();}
 return Buffer.concat(chunks,size);
}
export async function fetchScanMedia(origin,key,claim,request=fetch){
 const video=await fetchBounded(origin,key,claim.video_path,"video/mp4",MAX,request);
 const thumbnail=await fetchBounded(origin,key,claim.thumbnail_path,"image/jpeg",MAX_THUMB,request);
 return {video,thumbnail};
}
// One job per invocation. transport.claim/finish run under the machine
// database role (see the transport in main); download/analyze are injected
// so the contract is testable offline. A digest mismatch aborts WITHOUT a
// finish call: the worker must not attest evidence over bytes it did not
// receive. Every other completed analysis finishes the scan; the database
// maps the local verdicts to 'held'.
export async function runStoryMachineScan(jobId,{transport,download,analyze=analyzeStoryMedia,now=Date.now}={}){
 if(typeof jobId!=="string"||!uuid.test(jobId)||!transport||typeof transport.claim!=="function"||typeof transport.finish!=="function"||typeof download!=="function")throw Error("Invalid machine scan request.");
 const raw=await transport.claim(jobId);
 if(raw===null||raw===undefined)return "unavailable";
 if(raw.state==="disabled")return "disabled";
 if(raw.state==="held")return "held";
 const claim=validateMachineScanClaim(raw);
 const {video,thumbnail}=await download(claim);
 if(!Buffer.isBuffer(video)||digest(video)!==claim.video_sha256||!Buffer.isBuffer(thumbnail)||digest(thumbnail)!==claim.thumbnail_sha256)return "digest_mismatch";
 let analysis;
 try{analysis=await analyze(video,thumbnail,claim);}
 catch{analysis={ok:false,reason:"analysis_error",signals:null};}
 if(!analysis||typeof analysis!=="object")analysis={ok:false,reason:"analysis_error",signals:null};
 const {evidence_sha256}=buildScanEvidence(claim,analysis);
 if(now()>=Date.parse(claim.expires_at))return "expired";
 const verdicts=machineScanVerdicts(claim);
 const finished=await transport.finish({job:claim.job_id,scan:claim.scan_id,fence:claim.fence,video_sha256:claim.video_sha256,thumbnail_sha256:claim.thumbnail_sha256,evidence_sha256,visual:verdicts.visual,audio:verdicts.audio});
 if(finished!==true)throw Error("Machine scan finish not confirmed.");
 return analysis.ok?"held":"held_with_findings";
}
// Direct-Postgres machine-role transport, mirroring the reviewed ops broker
// (ops/hoopstories-mux-smoke/paid-index.mjs): the connection is pinned to
// db.<ref>.supabase.co for the resolved target and authenticates as the
// restricted login hoopcheck_story_scan_login (migration 20261225090000),
// whose only privilege is membership in the Story machine/supplemental
// roles, and every claim/finish runs
// in its own transaction under SET LOCAL ROLE with the effective role read
// back before the call. The database password never leaves this process.
export function validateMachineScanDbUrl(value,ref){
 const url=new URL(value??"");
 if(!["postgres:","postgresql:"].includes(url.protocol)||url.hostname!=="db."+ref+".supabase.co"||(url.port!==""&&url.port!=="5432")||url.pathname!=="/postgres"||url.search||url.hash||decodeURIComponent(url.username)!=="hoopcheck_story_scan_login"||!url.password)throw Error("Unapproved machine scan database.");
 return url;
}
async function createMachineTransport(dbUrl,ref){
 const url=validateMachineScanDbUrl(dbUrl,ref);
 const {default:postgres}=await import("postgres");
 const db=postgres({host:url.hostname,port:5432,database:"postgres",user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),ssl:"verify-full",max:1,prepare:false,connect_timeout:5,idle_timeout:10});
 const asMachine=fn=>db.begin(async tx=>{
  await tx.unsafe("SET LOCAL statement_timeout = '20s'");
  await tx.unsafe("SET LOCAL ROLE hoopcheck_story_machine_moderator");
  const r=await tx.unsafe("SELECT current_user AS effective_role");
  if(r.length!==1||r[0].effective_role!=="hoopcheck_story_machine_moderator")throw Error("Machine role not effective.");
  return fn(tx);
 });
 return {
  claim:job=>asMachine(async tx=>{const r=await tx.unsafe("SELECT hoopcheck_story_inspection.claim_machine_story_scan($1::uuid) AS claim",[job]);return r[0]?.claim??null;}),
  finish:a=>asMachine(async tx=>{const r=await tx.unsafe("SELECT hoopcheck_story_inspection.finish_machine_story_scan($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text,$7::text,$8::text) AS finished",[a.job,a.scan,a.fence,a.video_sha256,a.thumbnail_sha256,a.evidence_sha256,a.visual,a.audio]);return r[0]?.finished===true;}),
  close:()=>db.end({timeout:5})
 };
}
async function main(){
 if(process.env.HOOPCHECK_STORY_MACHINE_SCAN_ENABLED!=="true"){console.log("story_machine_scan: disabled");return;}
 let transport;
 try{
  const job=process.argv[2],key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(typeof job!=="string"||!uuid.test(job)||!key)throw Error("Invalid machine scan request.");
  const target=resolveStoryWorkerTarget(process.env);
  if(!storyWorkerKeyMatches(target,key))throw Error("Unapproved machine scan key.");
  // This diagnostic cannot produce genuine content-policy approval and has
  // no approved production egress budget. Never consume live scan leases.
  if(target.mode==="production"){console.log("story_machine_scan: held");return;}
  transport=await createMachineTransport(process.env.HOOPCHECK_STORY_MACHINE_SCAN_DB_URL,target.ref);
  const status=await runStoryMachineScan(job,{transport,download:claim=>fetchScanMedia(target.origin,key,claim)});
  console.log("story_machine_scan: "+status);
 }catch{console.error("story_machine_scan: unavailable");process.exitCode=1;}
 finally{if(transport)await transport.close().catch(()=>{});}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();

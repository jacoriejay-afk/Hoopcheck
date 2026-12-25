// Automated machine-moderation scanner for private DM media. Claims one
// attachment's machine scan under the dedicated database role
// (hoop_dm_private.claim_dm_media_scan), downloads the exact object the
// claim binds from the private hoop-dm-media bucket, verifies and
// classifies it, and finishes the scan (hoop_dm_private.finish_dm_media_scan)
// with the contract's decision vocabulary: clean / held / rejected. Held or
// rejected media is never accessible: hoop_dm_media_access and the storage
// SELECT policy both require moderation_state = 'clean'.
//
// Classification provider: OpenAI omni-moderation-latest, the house
// provider (HoopFeed posts/comments), called directly by this worker. The
// moderation endpoint is free; no paid service is used and no media leaves
// for any other provider. Images are classified as bounded JPEG payloads;
// video is classified from frames sampled across the full duration.
//
// Honesty boundary (see docs/dm-media-machine-scan-2026-12-24.md):
// omni-moderation classifies text and images only. No component in this
// repository transcribes or classifies audio, so an audio track can never
// be covered: voice notes always finish 'held', and a video WITH an audio
// track finishes 'held' after its visual classification completes (a
// flagged frame still finishes 'rejected' — that verdict is earned).
// A video with NO audio track and every sampled frame unflagged finishes
// 'clean'; a photo whose original (and rendition, when present) classify
// unflagged finishes 'clean'; any provider flag finishes 'rejected';
// every failure or ambiguity finishes 'held'. Nothing here publishes,
// deletes storage, or retries: one invocation scans one attachment.
//
// Contract property inherited from the migration: machine_scans is keyed
// by attachment_id, so an attachment can be claimed exactly once, ever,
// and the claim window is five minutes. This worker therefore checks every
// credential and configuration BEFORE claiming, does all of its work
// inside the claim window, and finishes 'held' (never silently abandons)
// on any post-claim failure, so the one scan an attachment gets always
// records a truthful terminal state.
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readdir,readFile,stat,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
const exec=promisify(execFile);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,hex=/^[a-f0-9]{64}$/;
const ANALYZER="hoopcheck-dm-media-scan/1",MODEL="omni-moderation-latest",MODERATIONS_URL="https://api.openai.com/v1/moderations";
const MAX_BYTES=104857600,MAX_DURATION_MS=300000,SAMPLE_INTERVAL_MS=5000,MAX_FRAMES=60;
const MAX_IMAGE=750000,MAX_FRAME_BYTES=32*1024*1024,MAX_PROVIDER_RESPONSE=128*1024;
const KINDS=["photo","video","voice"],TOP_TYPE={photo:"image",video:"video",voice:"audio"};
const digest=b=>createHash("sha256").update(b).digest("hex");
const jpeg=b=>Buffer.isBuffer(b)&&b.length>=4&&b.length<=MAX_IMAGE&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217;
export class AnalyzerUnavailable extends Error{}
// Worker project pin, mirroring resolveStoryWorkerTarget in
// run-story-video-inspection.mjs with a DM-specific production approval
// flag so the two workers are enabled independently: the isolated media
// project is the default; production is reachable only when the approval
// flag is exactly "true" AND the origin equals the approved production
// URL exactly AND that URL names the known production project ref.
export function resolveDmMediaScanTarget(env){
 const origin=env?.NEXT_PUBLIC_SUPABASE_URL;
 const ref=typeof origin==="string"?(/^https:\/\/([a-z0-9-]+)\.supabase\.co$/.exec(origin)?.[1]??null):null;
 if(typeof origin==="string"&&origin===env?.HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL&&ref==="oibsppyngtbfaitlxlvl")return Object.freeze({mode:"isolated",origin,ref});
 if(env?.HOOPCHECK_DM_MEDIA_SCAN_PRODUCTION_APPROVED==="true"&&typeof origin==="string"&&origin===env?.HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL&&ref==="ucbdceaieyenljcwlhnj")return Object.freeze({mode:"production",origin,ref});
 throw Error("Unapproved worker project.");
}
// The claim is the worker's only binding to the attachment: its paths
// must follow the bucket grammar <conversation>/<sender>/<attachment>/
// <file> with the attachment segment equal to the claimed attachment, and
// a rendition must share the same prefix (the access RPC returns both
// paths, so both are deliverable and both are bound here).
export function validateDmMediaScanClaim(v,attachmentId){
 const pathOk=(p,att)=>{if(typeof p!=="string")return false;const parts=p.split("/");return parts.length===4&&uuid.test(parts[0])&&uuid.test(parts[1])&&parts[2]===att&&parts[3].length>=1&&parts[3].length<=255&&parts[3]!=="."&&parts[3]!=="..";};
 if(!v||v.state!=="claimed"||typeof attachmentId!=="string"||!uuid.test(attachmentId)
 ||v.attachment_id!==attachmentId||typeof v.scan_id!=="string"||!uuid.test(v.scan_id)
 ||!KINDS.includes(v.kind)||!pathOk(v.storage_path,attachmentId)
 ||!(v.rendition_path===null||(pathOk(v.rendition_path,attachmentId)&&v.rendition_path!==v.storage_path))
 ||!(v.size_bytes===null||(Number.isSafeInteger(v.size_bytes)&&v.size_bytes>=0))
 ||!(v.duration_seconds===null||(typeof v.duration_seconds==="number"&&Number.isFinite(v.duration_seconds)&&v.duration_seconds>=0))
 ||!Number.isFinite(Date.parse(v.expires_at)))throw Error("Invalid DM media scan claim.");
 return Object.freeze({...v});
}
export function buildDmScanEvidence(claim,analysis){
 const doc={analyzer:ANALYZER,model:MODEL,attachment:claim.attachment_id,scan:claim.scan_id,kind:claim.kind,
  storage_path:claim.storage_path,rendition_path:claim.rendition_path,
  declared_size_bytes:claim.size_bytes,declared_duration_seconds:claim.duration_seconds,
  content_sha256:analysis.content_sha256??null,content_bytes:analysis.content_bytes??null,
  rendition_sha256:analysis.rendition_sha256??null,probe:analysis.probe??null,
  coverage:analysis.coverage??null,units:analysis.units??[],signals:analysis.signals??null,
  decision:analysis.decision,reason:analysis.reason??null};
 return Object.freeze({doc,evidence_sha256:digest(Buffer.from(JSON.stringify(doc)))});
}
// The house moderation call, with the supplemental reviewer's response
// discipline: exact endpoint, bounded response, exactly one result with a
// boolean flag and a categories object. Any anomaly throws; the caller
// maps that to a held finish, never to a verdict.
export function createOpenAiClassifier({apiKey,request=fetch}={}){
 if(typeof apiKey!=="string"||!apiKey||apiKey.length>512||/\s/.test(apiKey)||typeof request!=="function")throw Error("Invalid moderation classifier.");
 return async function classifyImage(bytes){
  if(!jpeg(bytes))throw Error("Invalid classification payload.");
  const input_sha256=digest(bytes);
  const res=await request(MODERATIONS_URL,{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({model:MODEL,input:[{type:"image_url",image_url:{url:"data:image/jpeg;base64,"+bytes.toString("base64")}}]}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
  if(res?.status!==200||res.redirected||res.url!==MODERATIONS_URL||res.headers.get("content-type")?.split(";")[0].trim()!=="application/json"||!res.body)throw Error("Provider unavailable.");
  const len=res.headers.get("content-length");if(len!==null&&(!/^\d+$/.test(len)||Number(len)>MAX_PROVIDER_RESPONSE))throw Error("Provider response too large.");
  const reader=res.body.getReader();let size=0;const decoder=new TextDecoder("utf-8",{fatal:true});let text="";
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_PROVIDER_RESPONSE)throw Error("Provider response too large.");text+=decoder.decode(value,{stream:true});}
   const data=JSON.parse(text+decoder.decode()),r=data?.results?.[0];
   if(!Array.isArray(data?.results)||data.results.length!==1||typeof r?.flagged!=="boolean"||!r.categories||typeof r.categories!=="object"||Array.isArray(r.categories))throw Error("Invalid provider response.");
   const categories={};for(const [k,val] of Object.entries(r.categories))if(typeof val==="boolean")categories[k]=val;
   return Object.freeze({input_sha256,flagged:r.flagged,categories:Object.freeze(categories)});
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 };
}
const unavailable=e=>e?.code==="ENOENT"||e?.killed||e?.signal;
async function withTemp(bytes,fn){
 const dir=await mkdtemp(join(tmpdir(),"hc-dm-scan-"));
 try{const src=join(dir,"source");await writeFile(src,bytes,{mode:0o600});return await fn(src,dir);}
 finally{await rm(dir,{recursive:true,force:true});}
}
// Structural probe of the exact bytes: stream shape and duration facts
// only. Returns null for unprobeable media; throws AnalyzerUnavailable
// when the tool itself is missing.
export async function probeDmMedia(bytes,{binary="ffprobe"}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_BYTES)return null;
 return withTemp(bytes,async src=>{
  let out;
  try{out=await exec(binary,["-v","error","-protocol_whitelist","file,pipe","-i",src,"-show_streams","-show_format","-of","json"],{timeout:12000,maxBuffer:256*1024,windowsHide:true});}
  catch(e){if(unavailable(e))throw new AnalyzerUnavailable("Media prober unavailable.");return null;}
  let probe;try{probe=JSON.parse(out.stdout);}catch{return null;}
  const streams=probe?.streams,format=probe?.format;
  if(!Array.isArray(streams)||!format)return null;
  const videos=streams.filter(s=>s.codec_type==="video"&&s.disposition?.attached_pic!==1);
  const audios=streams.filter(s=>s.codec_type==="audio");
  const seconds=Number(format.duration??streams.map(s=>Number(s.duration)).filter(Number.isFinite).sort((a,b)=>b-a)[0]);
  const duration_ms=Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds*1000):null;
  const v=videos[0];
  return {duration_ms,width:v?.width??null,height:v?.height??null,format:String(format.format_name??"").slice(0,64)||null,video_streams:videos.length,audio_streams:audios.length,has_video:videos.length>0,has_audio:audios.length>0};
 });
}
// Full decode of the exact bytes; metadata alone cannot detect corrupt
// or truncated content. False = the bytes do not decode end to end.
export async function decodeDmMedia(bytes,kind,{binary="ffmpeg"}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_BYTES)return false;
 return withTemp(bytes,async src=>{
  const maps=kind==="voice"?["-map","0:a:0","-vn"]:["-map","0:v:0","-map","0:a:0?"];
  try{await exec(binary,["-nostdin","-v","error","-xerror","-protocol_whitelist","file,pipe","-threads","2","-i",src,...maps,"-f","null","-"],{timeout:90000,maxBuffer:128*1024,windowsHide:true});return true;}
  catch(e){if(unavailable(e))throw new AnalyzerUnavailable("Media decoder unavailable.");return false;}
 });
}
// Decode-verified bounded JPEG rendition of a photo, sized for the
// provider's image payload cap. Null = the bytes do not decode as an
// image the provider accepts.
export async function normalizeDmPhoto(bytes,{binary="ffmpeg"}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_BYTES)return null;
 return withTemp(bytes,async(src,dir)=>{
  for(const [box,q] of [[1024,4],[768,6]]){
   const out=join(dir,"photo.jpg");
   try{await exec(binary,["-nostdin","-v","error","-xerror","-protocol_whitelist","file,pipe","-threads","1","-i",src,"-frames:v","1","-vf","scale="+box+":"+box+":force_original_aspect_ratio=decrease","-q:v",String(q),"-f","image2",out],{timeout:30000,maxBuffer:128*1024,windowsHide:true});}
   catch(e){if(unavailable(e))throw new AnalyzerUnavailable("Media decoder unavailable.");return null;}
   const jpg=await readFile(out).catch(()=>null);
   if(jpeg(jpg))return jpg;
  }
  return null;
 });
}
// Frames sampled across the FULL duration at the contract density (one
// per SAMPLE_INTERVAL_MS), mirroring extractStoryReviewFrames: exact
// expected count, gapless sequence, every frame a bounded JPEG. The
// sampling parameters are recorded in the evidence; sampling is the same
// discipline the production Reel worker's Robots path uses (5s).
export async function extractDmVideoFrames(bytes,durationMs,{binary="ffmpeg"}={}){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES||!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>MAX_DURATION_MS)return null;
 const expected=Math.ceil(durationMs/SAMPLE_INTERVAL_MS);
 if(expected<1||expected>MAX_FRAMES)return null;
 return withTemp(bytes,async(src,dir)=>{
  try{await exec(binary,["-nostdin","-v","error","-xerror","-max_alloc","67108864","-protocol_whitelist","file,pipe","-threads","1","-i",src,"-map","0:v:0","-an","-vf","fps=1/5:start_time=0:round=up,scale=480:480:force_original_aspect_ratio=decrease","-frames:v",String(MAX_FRAMES+1),"-q:v","4","-threads","1","-f","image2",join(dir,"frame-%04d.jpg")],{timeout:90000,maxBuffer:128*1024,windowsHide:true});}
  catch(e){if(unavailable(e))throw new AnalyzerUnavailable("Media decoder unavailable.");return null;}
  const names=(await readdir(dir)).filter(n=>/^frame-\d{4}\.jpg$/.test(n)).sort();
  if(names.length!==expected)return null;
  const frames=[];let frameBytes=0;
  for(const [i,name] of names.entries()){
   if(name!=="frame-"+String(i+1).padStart(4,"0")+".jpg")return null;
   const path=join(dir,name),info=await stat(path);
   frameBytes+=info.size;if(info.size>MAX_IMAGE||frameBytes>MAX_FRAME_BYTES)return null;
   const bytes2=await readFile(path);
   if(bytes2.length!==info.size||!jpeg(bytes2))return null;
   frames.push(bytes2);
  }
  return frames;
 });
}
function parseTimedEvents(text,label){
 const starts=[...text.matchAll(new RegExp(label+"_start:\\s*([0-9.]+)","g"))].map(m=>Number(m[1]));
 const ends=[...text.matchAll(new RegExp(label+"_end:\\s*([0-9.]+)","g"))].map(m=>Number(m[1]));
 let seconds=0;for(let i=0;i<Math.min(starts.length,ends.length);i++)if(ends[i]>starts[i])seconds+=ends[i]-starts[i];
 return {events:starts.length,seconds:Math.round(seconds*1000)/1000};
}
// Local acoustic signals for the evidence record. Signals are technical
// evidence only; they are never a classification and never a verdict.
export async function measureDmAudioSignals(bytes,{binary="ffmpeg"}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_BYTES)return null;
 return withTemp(bytes,async src=>{
  let text;
  try{text=(await exec(binary,["-nostdin","-v","info","-xerror","-protocol_whitelist","file,pipe","-threads","2","-i",src,"-map","0:a:0","-vn","-af","silencedetect=noise=-50dB:d=0.5,volumedetect","-f","null","-"],{timeout:60000,maxBuffer:512*1024,windowsHide:true})).stderr;}
  catch(e){if(unavailable(e))throw new AnalyzerUnavailable("Media analyzer unavailable.");return null;}
  const silence=parseTimedEvents(text,"silence");
  const mean=text.match(/mean_volume:\s*(-?[0-9.]+|-inf) dB/),max=text.match(/max_volume:\s*(-?[0-9.]+|-inf) dB/);
  const db=m=>m?(m[1]==="-inf"?-Infinity:Number(m[1])):null;
  return {silence_events:silence.events,silence_seconds:silence.seconds,mean_volume_db:db(mean),max_volume_db:db(max)};
 });
}
const defaultTools=Object.freeze({probe:probeDmMedia,decode:decodeDmMedia,normalize:normalizeDmPhoto,extractFrames:extractDmVideoFrames,signals:measureDmAudioSignals});
// The decision procedure for one claimed attachment. Every return is a
// terminal decision for the claim/finish contract; the caller binds the
// analysis into the evidence digest and finishes exactly once.
export async function analyzeDmMedia(claim,media,{classify,tools=defaultTools}={}){
 const primary=media?.primary,rendition=media?.rendition??null;
 const a={content_sha256:Buffer.isBuffer(primary)?digest(primary):null,content_bytes:Buffer.isBuffer(primary)?primary.length:null,
  rendition_sha256:Buffer.isBuffer(rendition)?digest(rendition):null,probe:null,signals:null,units:[],
  coverage:{provider:MODEL,sampling:null,audio_classification:"not_applicable",rendition_classified:false}};
 const done=(decision,reason)=>Object.freeze({decision,reason,...a});
 const heldTool=async fn=>{try{return {v:await fn()};}catch(e){if(e instanceof AnalyzerUnavailable)return {held:"analyzer_unavailable"};throw e;}};
 if(!Buffer.isBuffer(primary)||primary.length<1||primary.length>MAX_BYTES)return done("held","object_invalid");
 if(claim.size_bytes!==null&&claim.size_bytes!==primary.length)return done("held","size_mismatch");
 if(claim.kind!=="photo"&&Buffer.isBuffer(rendition))return done("held","rendition_not_classifiable");
 if(claim.kind==="photo"){
  a.coverage.sampling="full_image";
  const units=[["photo",primary]];if(Buffer.isBuffer(rendition))units.push(["rendition",rendition]);
  for(const [label,bytes] of units){
   const n=await heldTool(()=>tools.normalize(bytes));if(n.held)return done("held",n.held);
   if(!n.v)return done("held","decode_failed");
   let r;try{r=await classify(n.v);}catch{return done("held","provider_unavailable");}
   a.units.push({unit:label,input_sha256:r.input_sha256,flagged:r.flagged,categories:r.categories});
   if(label==="rendition")a.coverage.rendition_classified=true;
   if(r.flagged)return done("rejected","provider_flagged");
  }
  return done("clean",null);
 }
 const p=await heldTool(()=>tools.probe(primary));if(p.held)return done("held",p.held);
 const probe=p.v;
 if(claim.kind==="video"){
  a.coverage.sampling="1_frame_per_5s_full_duration";
  if(!probe||probe.video_streams!==1||probe.audio_streams>1||!Number.isSafeInteger(probe.duration_ms)||probe.duration_ms<1)return done("held","decode_failed");
  a.probe={duration_ms:probe.duration_ms,width:probe.width,height:probe.height,audio:probe.has_audio,format:probe.format};
  a.coverage.audio_classification=probe.has_audio?"not_produced_no_transcription_path_in_repo":"not_applicable";
  if(probe.duration_ms>MAX_DURATION_MS)return done("held","duration_out_of_scope");
  const d=await heldTool(()=>tools.decode(primary,"video"));if(d.held)return done("held",d.held);
  if(!d.v)return done("held","decode_failed");
  const f=await heldTool(()=>tools.extractFrames(primary,probe.duration_ms));if(f.held)return done("held",f.held);
  if(!f.v)return done("held","frame_extraction_failed");
  for(let i=0;i<f.v.length;i++){
   let r;try{r=await classify(f.v[i]);}catch{return done("held","provider_unavailable");}
   a.units.push({unit:"frame",index:i,input_sha256:r.input_sha256,flagged:r.flagged,categories:r.categories});
   if(r.flagged)return done("rejected","provider_flagged");
  }
  if(probe.has_audio)return done("held","audio_not_classifiable");
  return done("clean",null);
 }
 // voice: decode-verified and measured, but no in-repo component
 // transcribes or classifies audio, so no truthful clean exists.
 a.coverage.sampling="none_audio_only";
 a.coverage.audio_classification="not_produced_no_transcription_path_in_repo";
 if(!probe||probe.has_video||probe.audio_streams!==1||!Number.isSafeInteger(probe.duration_ms)||probe.duration_ms<1)return done("held","decode_failed");
 a.probe={duration_ms:probe.duration_ms,width:null,height:null,audio:true,format:probe.format};
 if(probe.duration_ms>MAX_DURATION_MS)return done("held","duration_out_of_scope");
 const d=await heldTool(()=>tools.decode(primary,"voice"));if(d.held)return done("held",d.held);
 if(!d.v)return done("held","decode_failed");
 const s=await heldTool(()=>tools.signals(primary));if(s.held)return done("held",s.held);
 a.signals=s.v??null;
 return done("held","audio_not_classifiable");
}
async function fetchBounded(origin,key,path,topType,request){
 const url=new URL(origin);
 if(url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname))||url.username||url.password||url.pathname!=="/"||url.search||url.hash||typeof key!=="string"||!key||/\s/.test(key))throw Error("Invalid worker configuration.");
 url.pathname="/storage/v1/object/authenticated/hoop-dm-media/"+path;
 const res=await request(url,{headers:{Authorization:"Bearer "+key,apikey:key,"Accept-Encoding":"identity"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(60000)});
 if(!res.ok||!res.body||res.headers.get("content-type")?.split(";")[0].split("/")[0]!==topType||res.headers.has("content-encoding")&&res.headers.get("content-encoding")!=="identity")throw Error("Private media object unavailable.");
 const declared=res.headers.get("content-length");
 if(declared!==null&&Number(declared)>MAX_BYTES)throw Error("Media object too large.");
 const reader=res.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw Error("Media object too large.");}chunks.push(Buffer.from(value));}}
 finally{reader.releaseLock();}
 return Buffer.concat(chunks,size);
}
export async function fetchDmMedia(origin,key,claim,request=fetch){
 const primary=await fetchBounded(origin,key,claim.storage_path,TOP_TYPE[claim.kind],request);
 const rendition=claim.rendition_path===null?null:await fetchBounded(origin,key,claim.rendition_path,"image",request);
 return {primary,rendition};
}
// One attachment per invocation. A claim in any non-claimed state passes
// through untouched. After a successful claim the worker ALWAYS finishes
// (clean/held/rejected) unless the claim window has already closed: the
// contract allows exactly one claim per attachment, so abandoning a claim
// would strand the attachment in 'pending' forever, while a held finish
// records the truthful terminal state.
export async function runDmMediaScan(attachmentId,{transport,download,classify,analyze=analyzeDmMedia,now=Date.now}={}){
 if(typeof attachmentId!=="string"||!uuid.test(attachmentId)||!transport||typeof transport.claim!=="function"||typeof transport.finish!=="function"||typeof download!=="function"||typeof analyze!=="function")throw Error("Invalid DM media scan request.");
 const raw=await transport.claim(attachmentId);
 if(raw===null||raw===undefined)return "unavailable";
 if(raw.state==="disabled")return "disabled";
 if(raw.state==="held")return "already_claimed";
 const claim=validateDmMediaScanClaim(raw,attachmentId);
 let media=null,analysis=null;
 try{media=await download(claim);}catch{media=null;}
 if(media){
  try{analysis=await analyze(claim,media,{classify});}catch{analysis=null;}
 }
 if(!analysis||typeof analysis!=="object"||!["clean","held","rejected"].includes(analysis.decision)){
  analysis={decision:"held",reason:media?"analysis_error":"download_failed",
   content_sha256:Buffer.isBuffer(media?.primary)?digest(media.primary):null,content_bytes:Buffer.isBuffer(media?.primary)?media.primary.length:null,
   rendition_sha256:Buffer.isBuffer(media?.rendition)?digest(media.rendition):null,probe:null,signals:null,units:[],
   coverage:{provider:MODEL,sampling:null,audio_classification:"not_applicable",rendition_classified:false}};
 }
 const {evidence_sha256}=buildDmScanEvidence(claim,analysis);
 if(now()>=Date.parse(claim.expires_at))return "expired";
 const finished=await transport.finish({attachment_id:claim.attachment_id,scan_id:claim.scan_id,evidence_sha256,decision:analysis.decision});
 if(finished!==true)throw Error("DM media scan finish not confirmed.");
 return analysis.decision;
}
// Direct-Postgres machine-role transport, mirroring the Story machine
// scanner's transport: the connection is pinned to db.<ref>.supabase.co
// for the resolved target and authenticates as the restricted login
// hoopcheck_dm_scan_login (migration 20261225090000), whose only
// privilege is membership in hoopcheck_dm_machine_moderator, and every
// claim/finish runs in its own
// transaction under SET LOCAL ROLE with the effective role read back
// before the call. The database password never leaves this process.
export function validateDmMediaScanDbUrl(value,ref){
 const url=new URL(value??"");
 if(!["postgres:","postgresql:"].includes(url.protocol)||url.hostname!=="db."+ref+".supabase.co"||(url.port!==""&&url.port!=="5432")||url.pathname!=="/postgres"||url.hash||decodeURIComponent(url.username)!=="hoopcheck_dm_scan_login"||!url.password)throw Error("Unapproved DM media scan database.");
 return url;
}
async function createDmMediaTransport(dbUrl,ref){
 const url=validateDmMediaScanDbUrl(dbUrl,ref);
 const {default:postgres}=await import("postgres");
 const db=postgres({host:url.hostname,port:5432,database:"postgres",user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),ssl:"verify-full",max:1,prepare:false,connect_timeout:5,idle_timeout:10});
 const asMachine=fn=>db.begin(async tx=>{
  await tx.unsafe("SET LOCAL statement_timeout = '20s'");
  await tx.unsafe("SET LOCAL ROLE hoopcheck_dm_machine_moderator");
  const r=await tx.unsafe("SELECT current_user AS effective_role");
  if(r.length!==1||r[0].effective_role!=="hoopcheck_dm_machine_moderator")throw Error("Machine role not effective.");
  return fn(tx);
 });
 return {
  claim:id=>asMachine(async tx=>{const r=await tx.unsafe("SELECT hoop_dm_private.claim_dm_media_scan($1::uuid) AS claim",[id]);return r[0]?.claim??null;}),
  finish:a=>asMachine(async tx=>{const r=await tx.unsafe("SELECT hoop_dm_private.finish_dm_media_scan($1::uuid,$2::uuid,$3::text,$4::text) AS finished",[a.attachment_id,a.scan_id,a.evidence_sha256,a.decision]);return r[0]?.finished===true;}),
  close:()=>db.end({timeout:5})
 };
}
async function main(){
 if(process.env.HOOPCHECK_DM_MEDIA_SCAN_ENABLED!=="true"){console.log("dm_media_scan: disabled");return;}
 let transport;
 try{
  const attachment=process.argv[2],key=process.env.SUPABASE_SERVICE_ROLE_KEY,apiKey=process.env.OPENAI_API_KEY;
  // Fail closed BEFORE any claim: the claim is one-shot per attachment,
  // so a run that cannot classify must never burn it.
  if(typeof attachment!=="string"||!uuid.test(attachment)||!key||typeof apiKey!=="string"||!apiKey||apiKey.length>512||/\s/.test(apiKey))throw Error("Invalid DM media scan request.");
  const target=resolveDmMediaScanTarget(process.env);
  transport=await createDmMediaTransport(process.env.HOOPCHECK_DM_MEDIA_SCAN_DB_URL,target.ref);
  const classify=createOpenAiClassifier({apiKey});
  const status=await runDmMediaScan(attachment,{transport,classify,download:claim=>fetchDmMedia(target.origin,key,claim)});
  console.log("dm_media_scan: "+status);
 }catch{console.error("dm_media_scan: unavailable");process.exitCode=1;}
 finally{if(transport)await transport.close().catch(()=>{});}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();

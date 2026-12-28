// Dedicated, approved operator host only. Never callable from a web route.
// Existing test-only ingest and public playback gates are unchanged.
import {createHash} from "node:crypto";
import {reviewedReelRobotsSamplingIntervalSeconds,reviewedReelRobotsMaxSamples} from "./reviewed-reel-moderation-policy.mjs";
import {classifyReviewedVideoScan} from "./reviewed-video-scan.mjs";
import {boundedJson,safeUploadUrl} from "./mux-ingest.mjs";
import {inspectVideoBytes} from "../../scripts/run-story-video-inspection.mjs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const providerId=/^[A-Za-z0-9_-]{8,120}$/;
const hash=/^[0-9a-f]{64}$/;
const MAX=50*1024*1024;
// Direct operator acceptance is one watermarked Mux test asset and one Robots
// job; the existing durable CAS allows each allocation once per exact Reel ID.
export const directMuxTestClipLimitMs=10000;
const directMuxTestMaxSamples=3;
const fail=()=>Error("Reel worker unavailable or requires reconciliation");
const validId=v=>typeof v==="string"&&providerId.test(v);
const types={mp4:"video/mp4",mov:"video/quicktime",webm:"video/webm"};
const digest=b=>createHash("sha256").update(b).digest("hex");
export function validateReelLease(v,postId){
 if(!v||v.state!=="claimed"||v.post_id!==postId||![v.post_id,v.owner_id,v.fence,v.source_id].every(x=>typeof x==="string"&&uuid.test(x))||
 !Number.isSafeInteger(v.source_bytes)||v.source_bytes<1||v.source_bytes>MAX||typeof v.approved_sha256!=="string"||!hash.test(v.approved_sha256)||
 typeof v.source_reference!=="string"||!new RegExp("^hoopfeed-private-videos/"+v.owner_id+"/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](mp4|mov|webm)$").test(v.source_reference))throw fail();
 return {...v,content_type:types[v.source_reference.split(".").at(-1)]};
}
export function createReviewedReelProvider({env=process.env,fetcher=fetch,subjectKind="feed_post",autoPublish,autoPublishCaptionLabel}={}){
 if(subjectKind!=="feed_post"&&subjectKind!=="direct_draft")throw fail();
 const testAsset=subjectKind==="direct_draft";
 if(testAsset&&(env.HOOPREELS_ISOLATED_AUTO_PUBLISH==="true"||env.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED!=="true"))throw fail();
 const approvedReel=env.HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID;
 if(testAsset&&!uuid.test(approvedReel??""))throw fail();
 const reference=subjectKind==="direct_draft"?"hc-reel-direct:":"hc-reel:";
 if(env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true")throw fail();
 const token=env.MUX_TOKEN_ID,secret=env.MUX_TOKEN_SECRET;
 if(!token||!secret||token.length>512||secret.length>512||/[\s:]/.test(token)||/\s/.test(secret))throw fail();
 const raw=env.HOOPREELS_MUX_REVIEWED_UPLOAD_HOSTS??"";
 const autoSetting=env.HOOPREELS_ISOLATED_AUTO_PUBLISH;
 // Automated AI moderation is driven by the caller's own gate set, not by
 // a shared environment switch: isolated callers leave autoPublish unset
 // and keep the historical HOOPREELS_ISOLATED_AUTO_PUBLISH behaviour,
 // while the production worker passes its production automation decision
 // (and its own caption label) explicitly. The isolated switch itself is
 // still captured above and asserted unchanged by stillApproved, so an
 // explicit production decision can never be smuggled in through it.
 if(autoPublish!==undefined&&typeof autoPublish!=="boolean")throw fail();
 if(autoPublishCaptionLabel!==undefined&&
  (typeof autoPublishCaptionLabel!=="string"||!/^[A-Za-z0-9-]{1,64}$/.test(autoPublishCaptionLabel)))throw fail();
 const automationEnabled=autoPublish??(autoSetting==="true");
 const generatedCaptionLabel=autoPublishCaptionLabel??"hoopcheck-isolated-reel-scan";
 const readyCaptionProof=a=>{
  if(!Array.isArray(a.tracks))return null;
  const track=a.tracks.find(t=>t?.type==="text"&&t.text_type==="subtitles"&&t.text_source==="generated_vod"&&t.passthrough===generatedCaptionLabel);
  if(!track||track.status==="preparing")return null;
  if(track.status!=="ready"||!validId(track.id))throw fail();
  const ready=a.tracks.filter(t=>t?.type==="text"&&t.text_type==="subtitles"&&t.status==="ready");
  if(ready.length!==1)throw fail();
  return track;
 };
 if(typeof raw!=="string"||raw.length>1024)throw fail();
 const hosts=new Set(raw?raw.split(","):[]);
 if(hosts.size>10||[...hosts].some(h=>! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+mux\.com$/.test(h)||["api.mux.com","stream.mux.com","image.mux.com","www.mux.com","dashboard.mux.com"].includes(h)))throw fail();
 const auth="Basic "+Buffer.from(token+":"+secret).toString("base64");
 const stillApproved=()=>{
  if(testAsset&&(env.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED!=="true"||env.HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID!==approvedReel))throw fail();
  if(env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true"||
     env.MUX_TOKEN_ID!==token||env.MUX_TOKEN_SECRET!==secret||env.HOOPREELS_ISOLATED_AUTO_PUBLISH!==autoSetting||(env.HOOPREELS_MUX_REVIEWED_UPLOAD_HOSTS??"")!==raw)throw fail();
 };
 async function req(path,method="GET",body){
  stillApproved();
  const response=await fetcher("https://api.mux.com"+path,{method,headers:{Authorization:auth,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  const r=await boundedJson(response);
  stillApproved();
  if(!r?.data||typeof r.data!=="object"||Array.isArray(r.data))throw fail();
  return r.data;
 }
 const matchUpload=(u,post)=>u?.new_asset_settings?.passthrough===reference+post&&
  (testAsset?(u.new_asset_settings.test===true&&(u.test===undefined||u.test===true)):
   ((u.test===undefined||u.test===false)&&(u.new_asset_settings.test===undefined||u.new_asset_settings.test===false)))&&
  Array.isArray(u.new_asset_settings.playback_policies)&&u.new_asset_settings.playback_policies.length===1&&u.new_asset_settings.playback_policies[0]==="signed";
 return {
  async readWhoami(){
   return req("/system/v1/whoami");
  },
  async create(post){
   if(!uuid.test(post)||(testAsset&&post!==approvedReel))throw fail();
   const u=await req("/video/v1/uploads","POST",{timeout:600,cors_origin:"https://hoopcheck.online",test:testAsset,new_asset_settings:{passthrough:reference+post,playback_policies:["signed"],video_quality:"basic",max_resolution_tier:"1080p",master_access:"none",test:testAsset,...(automationEnabled?{inputs:[{generated_subtitles:[{language_code:"auto",passthrough:generatedCaptionLabel}]}]}:{})}});
   if(!validId(u.id)||u.status!=="waiting"||u.timeout!==600||!matchUpload(u,post)||!safeUploadUrl(u.url,u.id,hosts))throw fail();
   return {uploadId:u.id,url:u.url};
  },
  async transfer(grant,bytes,contentType){
   if(!validId(grant?.uploadId)||!safeUploadUrl(grant.url,grant.uploadId,hosts)||!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX||!Object.values(types).includes(contentType))throw fail();
   let r;
   try{stillApproved();r=await fetcher(grant.url,{method:"PUT",headers:{"Content-Type":contentType,"Content-Length":String(bytes.length)},body:bytes,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(120000)});
    stillApproved();
    if(r.redirected||![200,201,204].includes(r.status))throw fail();
    return true;
   }finally{await r?.body?.cancel().catch(()=>{});}
  },
  async asset(post,uploadId,{requireGeneratedCaptions=false}={}){
   if(!uuid.test(post)||!validId(uploadId)||(testAsset&&post!==approvedReel))throw fail();
   const u=await req("/video/v1/uploads/"+uploadId);
   if(u.id!==uploadId||!matchUpload(u,post))throw fail();
   if(u.status==="waiting")return null;
   if(u.status!=="asset_created"||!validId(u.asset_id))throw fail();
   const a=await req("/video/v1/assets/"+u.asset_id);
   if(a.id!==u.asset_id||a.passthrough!==reference+post||(testAsset?a.test!==true:(a.test!==undefined&&a.test!==false)))throw fail();
   if(a.status==="preparing")return null;
   const p=a.playback_ids;
   if(a.status!=="ready"||typeof a.duration!=="number"||!Number.isFinite(a.duration)||a.duration<=0||a.duration>(testAsset?directMuxTestClipLimitMs/1000:60)||!Array.isArray(p)||p.length!==1||!validId(p[0]?.id)||p[0].policy!=="signed")throw fail();
   // Asset readiness is separate from generated captions. Do not launch a
   // transcript-dependent scan if this track has not completed yet.
   if(requireGeneratedCaptions===true){
    if(!automationEnabled)throw fail();
    if(!readyCaptionProof(a))return null;
   }
   return {assetId:a.id,playbackId:p[0].id};
  },
  async moderate(assetId){
   if(!validId(assetId))throw fail();
   if(testAsset){
    const a=await req("/video/v1/assets/"+assetId);
    if(a.id!==assetId||a.passthrough!==reference+approvedReel||a.test!==true||a.status!=="ready"||
     !Number.isFinite(a.duration)||a.duration<=0||a.duration>directMuxTestClipLimitMs/1000)throw fail();
   }
   const job=await req("/robots/v1/jobs/moderate","POST",{parameters:{asset_id:assetId,thresholds:{sexual:0.3,violence:0.4},sampling_interval:reviewedReelRobotsSamplingIntervalSeconds,max_samples:testAsset?directMuxTestMaxSamples:reviewedReelRobotsMaxSamples,include_transcript:true,on_flagged:{action:"delete_playback_ids"}}});
   if(!validId(job.id)||job.workflow!=="moderate"||job.parameters?.asset_id!==assetId||job.parameters?.on_flagged?.action!=="delete_playback_ids"||(job.parameters?.max_samples!==(testAsset?directMuxTestMaxSamples:reviewedReelRobotsMaxSamples)||job.parameters?.sampling_interval!==reviewedReelRobotsSamplingIntervalSeconds||job.parameters?.include_transcript!==true)||!["pending","running","processing","completed"].includes(job.status))throw fail();
   return job.id;
  },
  async moderation(assetId,jobId,{allowAutomation=false}={}){
   if(!validId(assetId)||!validId(jobId))throw fail();
   const j=await req("/robots/v1/jobs/moderate/"+jobId);
   if(j.id!==jobId||j.workflow!=="moderate"||j.parameters?.asset_id!==assetId||j.parameters?.on_flagged?.action!=="delete_playback_ids"||(testAsset&&j.parameters?.max_samples!==directMuxTestMaxSamples))throw fail();
   const scan=classifyReviewedVideoScan(j);
   if(scan==="pending")return null;
   if(scan==="hold")throw fail();
   if(scan==="visual_and_transcript"&&allowAutomation===true&&automationEnabled){
    const asset=await req("/video/v1/assets/"+assetId);
    if(asset.id!==assetId||asset.status!=="ready"||asset.test===true)throw fail();
    if(readyCaptionProof(asset))return "machine_clean";
   }
   return scan==="flagged"?"flagged":"human_review";
  }
 };
}
// Bounded private download on the dedicated host. Never expose a signed URL.
export async function downloadReviewedReel(lease,env=process.env,fetcher=fetch){
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!origin||origin!==env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL||!key||/\s/.test(key))throw fail();
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash||! /^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname))throw fail();
 url.pathname="/storage/v1/object/authenticated/"+lease.source_reference;
 const r=await fetcher(url,{headers:{Authorization:"Bearer "+key,apikey:key,"Accept-Encoding":"identity"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)});
 if(!r.ok||r.redirected||!r.body||r.headers.get("content-type")?.split(";")[0]!==lease.content_type||(r.headers.has("content-encoding")&&r.headers.get("content-encoding")!=="identity")){await r.body?.cancel().catch(()=>{});throw fail();}
 const reader=r.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>lease.source_bytes||size>MAX){await reader.cancel();throw fail();}chunks.push(Buffer.from(value));}}
 finally{reader.releaseLock();}
 if(size!==lease.source_bytes)throw fail();
 return Buffer.concat(chunks,size);
}
async function ack(client,post,fence,expected,next,value=null,extra=null){
 const r=await client.rpc("advance_reviewed_reel_work",{p_post:post,p_fence:fence,p_expected:expected,p_next:next,p_value:value,p_extra:extra});
 if(r.error||r.data!==true)throw fail();
}
// Explicitly resume only a pre-provider claim with the original fence and budget.
// The existing CAS authorizes one POST. Never replay an in-flight provider write.
export async function runReviewedReelUpload({client,postId,provider,download,inspect=inspectVideoBytes,resume=false,assertCurrent=()=>{},validateLease=validateReelLease,maxDurationMs=60000,silentTestOnly=false}){
 if(!uuid.test(postId)||typeof resume!=="boolean"||typeof silentTestOnly!=="boolean"||!Number.isSafeInteger(maxDurationMs)||maxDurationMs<1||maxDurationMs>60000)throw fail();
 assertCurrent();
 const r=await client.rpc(resume?"read_reviewed_reel_work":"claim_reviewed_reel_work",{p_post:postId});
 if(r.error)throw fail();
 if(r.data===null)return "held";
 if(resume&&r.data.state!=="claimed")return "requires_reconciliation";
 const j=validateLease(r.data,postId);
 assertCurrent();
 const bytes=await download(j);
 if(!Buffer.isBuffer(bytes)||bytes.length!==j.source_bytes||digest(bytes)!==j.approved_sha256)throw fail();
 const facts=await inspect(bytes,j.content_type);
 if(facts?.state!=="verified"||facts.sha256!==j.approved_sha256||!Number.isSafeInteger(facts.duration_ms)||facts.duration_ms<1||facts.duration_ms>maxDurationMs||!Number.isSafeInteger(facts.width)||!Number.isSafeInteger(facts.height)||facts.width<1||facts.height<1||Math.max(facts.width,facts.height)>1920||Math.min(facts.width,facts.height)>1080||typeof facts.audio!=="boolean"||(silentTestOnly&&facts.audio!==false)||digest(bytes)!==j.approved_sha256)throw fail();
 assertCurrent();
 await ack(client,postId,j.fence,"claimed","creating",j.approved_sha256);
 assertCurrent();
 const grant=await provider.create(postId);
 if(!validId(grant?.uploadId))throw fail();
 assertCurrent();
 await ack(client,postId,j.fence,"creating","issued",grant.uploadId);
 assertCurrent();
 await ack(client,postId,j.fence,"issued","transferring");
 assertCurrent();
 if(await provider.transfer(grant,bytes,j.content_type)!==true)throw fail();
 assertCurrent();
 await ack(client,postId,j.fence,"transferring","transferred");
 return "transferred";
}
// Separate invocation for provider status. It may poll safely; only a
// successful durable compare-and-set authorizes a new moderation POST.
export async function advanceReviewedReelModeration({client,postId,provider,allowAutomation=false,assertCurrent=()=>{}}){
 if(!uuid.test(postId))throw fail();
 assertCurrent();
 const r=await client.rpc("read_reviewed_reel_work",{p_post:postId});
 if(r.error)throw fail();
 const j=r.data;
 if(!j)return "held";
 if(j.post_id!==postId||typeof j.fence!=="string"||!uuid.test(j.fence))throw fail();
 if(j.state==="transferring"){
  // A completed PUT can lose its acknowledgement. Recover only after Mux
  // returns a ready, signed asset bound to this exact upload and post. This
  // path must never allocate a new upload, transfer bytes or start moderation.
  if(!validId(j.upload_id))throw fail();
  assertCurrent();
  const a=await provider.asset(postId,j.upload_id);
  if(a===null)return "processing";
  if(!validId(a.assetId)||!validId(a.playbackId))throw fail();
  assertCurrent();
  await ack(client,postId,j.fence,"transferring","transferred");
  return "transferred";
 }
 if(j.state==="transferred"){
  if(!validId(j.upload_id))throw fail();
  assertCurrent();
  const a=await provider.asset(postId,j.upload_id,{requireGeneratedCaptions:allowAutomation});
  if(a===null)return "processing";
  if(!validId(a.assetId)||!validId(a.playbackId))throw fail();
  assertCurrent();
  await ack(client,postId,j.fence,"transferred","moderation_creating",a.assetId,a.playbackId);
  assertCurrent();
  const jobId=await provider.moderate(a.assetId);
  if(!validId(jobId))throw fail();
  assertCurrent();
  await ack(client,postId,j.fence,"moderation_creating","moderation_submitted",jobId);
  return "moderation_submitted";
 }
 if(j.state==="moderation_submitted"){
  assertCurrent();
  const state=await provider.moderation(j.asset_id,j.moderation_id,{allowAutomation});
  if(state==="machine_clean"&&allowAutomation===true){
   if(!validId(j.asset_id)||!validId(j.moderation_id))throw fail();
   assertCurrent();
   const result=await client.rpc("finalize_clean_reel_scan",{p_post:postId,p_fence:j.fence,p_asset:j.asset_id,p_job:j.moderation_id});
   if(result.error||result.data!==true)throw fail();
   return "machine_approved";
  }
  if(state===null)return "processing";
  if(!["human_review","flagged"].includes(state))throw fail();
  assertCurrent();
  await ack(client,postId,j.fence,"moderation_submitted",state);
  return state;
 }
 return ["human_review","flagged"].includes(j.state)?j.state:"requires_reconciliation";
}

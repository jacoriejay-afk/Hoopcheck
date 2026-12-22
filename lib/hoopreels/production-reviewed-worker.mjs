// Production HoopReels worker. Dedicated, approved operator host only.
// Never callable from a web route, never scheduled, no automatic retry.
//
// Mirror of direct-reviewed-worker.mjs, inverted: the direct worker is
// hard-pinned to the isolated acceptance project and refuses production
// origins; this worker is hard-pinned to the production project and refuses
// every other origin, including the isolated acceptance project and the
// retired isolated project. Do not repoint either worker.
//
// Every gate defaults off. The worker returns "held" before any database or
// provider call unless the full production gate set is exactly "true", and
// it re-asserts the whole configuration before and after every step, exactly
// as the isolated worker does. Production work is never automated: the
// isolated auto-publish switch is refused outright, moderation always ends
// in human review, and this worker never publishes. Durable publication
// stays behind HOOPREELS_DURABLE_PUBLICATION_ENABLED on the separate
// catalog/publication path; that flag is only part of this worker's
// asserted configuration surface, so changing it mid-run aborts the run.
//
// Spend is controlled in the application, not by Mux dashboard alerts
// (which are not a hard cap): the worker reads the durable production spend
// ledger before claiming new work and records a conservative estimated
// charge for every completed submission and moderation job. Processing holds
// — never fails open — when the running total plus the next operation's
// estimate would exceed the configured monthly cap (default the approved
// $100/month; see production-spend.mjs), and any ambiguous spend readback
// holds processing rather than assuming headroom.
//
// Approved pilot caps, enforced on this path: Mux uploads are created by the
// reviewed provider with Basic quality, a 1080p maximum resolution tier and
// a single signed playback policy (no public playback); the upload flow
// rejects media over the reviewed 60-second / 1080p inspection limits; each
// asset gets exactly one Robots moderation job before any human review; and
// intake is fenced to the pilot ceiling below. The fence of record is the
// production intake trigger plus the reviewed claim contract's lifetime
// budget (database default 0, ceiling 10): a claim beyond the fence returns
// no work and this worker reports "held" without any provider call. One
// invocation processes exactly one post; an ambiguous provider outcome is
// held for reconciliation and never replayed.
import {createReviewedReelProvider,runReviewedReelUpload,advanceReviewedReelModeration,downloadReviewedReel} from "./reviewed-media-worker.mjs";
import {productionProjectOrigin,productionProjectRef,productionWorkerBindingMatches} from "../server/production-worker-project.mjs";
import {verifyProductionMuxIdentity} from "./production-mux-identity.mjs";
import {createReelCleanupProvider,runReelCleanup} from "./provider-cleanup.mjs";
import {productionMonthlyCapUsd,productionSpendMonth,effectiveProductionSpendUsd,estimateProductionSubmissionUsd,estimateProductionModerationUsd} from "./production-spend.mjs";

const uuidPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const bucketName="hoopfeed-private-videos";
const invalid=()=>Error("Production Reel worker held or requires reconciliation");
export const productionPilotSubmissionCap=10;

export async function runProductionReviewedReel({
 env=process.env,mode,postId,createClient,providerFactory=createReviewedReelProvider,
 cleanupProviderFactory=createReelCleanupProvider,verifyProviderIdentity=verifyProductionMuxIdentity,
 request=fetch,download,inspect,
}={}){
 if(mode==="cleanup"){
  if(env.HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED!=="true"||
   env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true"||
   env.HOOPREELS_PROVIDER_CLEANUP_ENABLED!=="true")return "held";
 }else if(env.HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED!=="true"||
  env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||
  env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true"||
  env.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED!=="true")return "held";
 // The monthly cap is configuration with an approved default; an invalid or
 // over-ceiling value is a misconfiguration, so processing holds.
 const capUsd=mode==="cleanup"?null:productionMonthlyCapUsd(env);
 if(mode!=="cleanup"&&capUsd===null)return "held";
 if(!["upload","resume","moderation","cleanup"].includes(mode)||
  typeof postId!=="string"||!uuidPattern.test(postId)||
  (download!==undefined&&typeof download!=="function")||
  (inspect!==undefined&&typeof inspect!=="function"))throw invalid();
 // Production processing is never automated and never a test asset.
 if(env.HOOPREELS_ISOLATED_AUTO_PUBLISH==="true")throw invalid();
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(origin!==productionProjectOrigin||env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL!==origin||
  !productionWorkerBindingMatches(origin,productionProjectRef,key))throw invalid();
 const environmentId=env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID,environmentName=env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME;
 const token=env.MUX_TOKEN_ID,secret=env.MUX_TOKEN_SECRET;
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/.test(environmentId??"")||
  typeof environmentName!=="string"||environmentName.trim()!==environmentName||
  environmentName.length<1||environmentName.length>=160||environmentName==="HoopCheck Test"||
  typeof token!=="string"||!token||token.length>512||/[\s:]/.test(token)||
  typeof secret!=="string"||!secret||secret.length>512||/\s/.test(secret))return "held";
 const autoSetting=env.HOOPREELS_ISOLATED_AUTO_PUBLISH;
 const publicationSetting=env.HOOPREELS_DURABLE_PUBLICATION_ENABLED;
 const cleanupSetting=env.HOOPREELS_PROVIDER_CLEANUP_ENABLED;
 const capSetting=env.HOOPREELS_PRODUCTION_MONTHLY_CAP_USD;
 const assertCurrent=()=>{
  if(env.HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED!=="true"||
   env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true"||
   (mode!=="cleanup"&&(env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||env.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED!=="true"))||
   (mode==="cleanup"&&env.HOOPREELS_PROVIDER_CLEANUP_ENABLED!=="true")||
   env.NEXT_PUBLIC_SUPABASE_URL!==origin||env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL!==origin||
   env.SUPABASE_SERVICE_ROLE_KEY!==key||env.HOOPREELS_ISOLATED_AUTO_PUBLISH!==autoSetting||
   env.HOOPREELS_DURABLE_PUBLICATION_ENABLED!==publicationSetting||
   env.HOOPREELS_PROVIDER_CLEANUP_ENABLED!==cleanupSetting||
   env.HOOPREELS_PRODUCTION_MONTHLY_CAP_USD!==capSetting||
   env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID!==environmentId||
   env.HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME!==environmentName||
   env.MUX_TOKEN_ID!==token||env.MUX_TOKEN_SECRET!==secret)throw invalid();
 };
 const factory=createClient??(await import("@supabase/supabase-js")).createClient;
 const client=factory(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 assertCurrent();
 const bucket=await client.storage.getBucket(bucketName);
 assertCurrent();
 if(bucket.error||bucket.data?.public!==false||bucket.data.id!==bucketName)throw invalid();
 const providerProject=await verifyProviderIdentity({authorizedEnvironmentId:environmentId,
  authorizedEnvironmentName:environmentName,
  authorization:"Basic "+Buffer.from(token+":"+secret).toString("base64"),request});
 assertCurrent();
 if(providerProject!==environmentId)throw invalid();
 if(mode==="cleanup"){
  // Provider cleanup deletes the Mux upload/asset only. It does not erase
  // Robots job data, so a confirmed cleanup is never a completed privacy
  // erasure: the receipt boundary stays privacy_complete: false on the
  // erasure path, exactly as the existing cleanup code carries it.
  const provider=cleanupProviderFactory({env});
  return runReelCleanup({client,postId,provider,assertCurrent:async()=>assertCurrent()});
 }
 // Spend gate: read the durable ledger before any new processing. An
 // errored, malformed, stale-month or over-cap readback holds processing;
 // headroom is never assumed. Cleanup is exempt: it only removes provider
 // assets and cannot add spend.
 const month=productionSpendMonth();
 if(month===null)return "held";
 const readback=await client.rpc("read_production_mux_spend",{p_month:month});
 assertCurrent();
 const effective=readback.error?null:effectiveProductionSpendUsd(readback.data,month);
 if(effective===null||effective>=capUsd)return "held";
 const submissionEstimate=estimateProductionSubmissionUsd();
 if(mode==="upload"&&(submissionEstimate===null||effective+submissionEstimate>capUsd))return "held";
 const record=async(kind,amountUsd)=>{
  const r=await client.rpc("record_production_mux_spend",{p_month:month,p_post:postId,p_kind:kind,p_amount_usd:amountUsd});
  if(r.error||r.data!==true)throw invalid();
 };
 const provider=providerFactory({env});
 if(mode==="moderation"){
  const result=await advanceReviewedReelModeration({client,postId,provider,allowAutomation:false,assertCurrent});
  if(result==="moderation_submitted"){assertCurrent();await record("moderation",estimateProductionModerationUsd());}
  return result;
 }
 const result=await runReviewedReelUpload({
  client,postId,provider,resume:mode==="resume",assertCurrent,inspect,
  download:download??(async lease=>{
   assertCurrent();
   const bytes=await downloadReviewedReel(lease,env);
   assertCurrent();
   return bytes;
  }),
 });
 // A completed transfer is a real provider charge whether or not the caller
 // retries: record it once (the ledger write is idempotent per post + kind)
 // and treat a failed record as a reconciliation hold, never a silent pass.
 if(result==="transferred"){assertCurrent();await record("submission",submissionEstimate);}
 return result;
}

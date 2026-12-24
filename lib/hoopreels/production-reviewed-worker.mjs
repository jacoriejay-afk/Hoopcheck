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
// as the isolated worker does.
//
// Moderation policy (owner directive, Dec 22, 2026): HoopCheck moderation
// is automated AI moderation, not mandatory staff approval. A Reel whose
// Robots scan completes clean on both the visual and transcript evidence
// ("machine_clean") is finalized by finalize_clean_reel_scan into a machine
// approval and proceeds through the durable publication pipeline (the
// catalog path, behind the database publication configuration and
// HOOPREELS_DURABLE_PUBLICATION_ENABLED at the catalog route — this worker
// never publishes anything itself). Content the scan cannot clear —
// visual-only evidence, incomplete or ambiguous results — lands in the
// human-review lane, and flagged content in the flagged lane; staff review
// is the exception path for that held/flagged lane only. Automation runs
// only when BOTH HOOPREELS_PRODUCTION_AUTO_PUBLISH_ENABLED and
// HOOPREELS_DURABLE_PUBLICATION_ENABLED are exactly "true": with either
// off, every non-flagged outcome lands in human review, which is the
// conservative resting state. The isolated auto-publish switch
// (HOOPREELS_ISOLATED_AUTO_PUBLISH) is refused outright on this path and
// can never enable production automation.
//
// Spend is controlled in the application, not by Mux dashboard alerts
// (which are not a hard cap): the worker reads the durable production spend
// ledger before claiming new work and before every billable provider
// operation, atomically reserves the operation's estimate against the
// monthly cap before the operation runs, and settles the reservation when
// the charge completes (see production-spend.mjs). Processing holds —
// never fails open — when the month-to-date accrued total (including
// outstanding reservations) plus the next operation's estimate would
// reach or exceed the explicitly configured monthly cap (no default), and any ambiguous spend readback holds processing rather
// than assuming headroom. A refused operation is never partially
// performed and never replayed; an ambiguous outcome leaves its
// reservation outstanding for operator reconciliation, never released on
// a guess.
//
// Pilot fence, enforced here in the claim path (not only by the database
// claim contract): before claiming new production work (upload mode), the
// worker reads the lifetime accepted/claimed submission count from the
// same spend-ledger readback (lifetime_submissions). At or over the pilot
// ceiling of 10 it returns "held" before any claim or provider call, and
// it fails closed — also "held" — when that count cannot be read or does
// not validate. Resume and moderation are not new work and do not consume
// the fence, but they still require a valid readback.
//
// Approved pilot caps, enforced on this path: Mux uploads are created by the
// reviewed provider with Basic quality, a 1080p maximum resolution tier and
// a single signed playback policy (no public playback); the upload flow
// rejects media over the reviewed 60-second / 1080p inspection limits; each
// asset gets exactly one Robots moderation job; and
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
import {productionMonthlyCapUsd,productionSpendMonth,validateProductionSpendReadback,validateProductionSpendReservation,productionSpendAllows,estimateProductionSubmissionUsd,estimateProductionModerationUsd} from "./production-spend.mjs";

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
 // No implied spending: an absent, zero or invalid explicit USD cap holds
 // before making a database or provider call. Free-plan use needs separate
 // authoritative organization-level evidence, not a dollar-cap bypass.
 const capUsd=mode==="cleanup"?null:productionMonthlyCapUsd(env);
 if(mode!=="cleanup"&&capUsd===null)return "held";
 if(!["upload","resume","moderation","cleanup"].includes(mode)||
  typeof postId!=="string"||!uuidPattern.test(postId)||
  (download!==undefined&&typeof download!=="function")||
  (inspect!==undefined&&typeof inspect!=="function"))throw invalid();
 // The isolated auto-publish switch never enables production automation,
 // and production work is never a test asset.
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
 const autoPublishSetting=env.HOOPREELS_PRODUCTION_AUTO_PUBLISH_ENABLED;
 // Automated AI moderation is live on this path only when the production
 // automation gate and the durable publication gate are both exactly
 // "true"; either one off keeps every non-flagged outcome in the
 // human-review lane. Both values are part of the asserted configuration
 // surface, so changing either mid-run aborts the run.
 const automationEnabled=autoPublishSetting==="true"&&publicationSetting==="true";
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
   env.HOOPREELS_PRODUCTION_AUTO_PUBLISH_ENABLED!==autoPublishSetting||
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
  authorizedEnvironmentName:environmentName,requireRobots:mode!=="cleanup",
  authorization:"Basic "+Buffer.from(token+":"+secret).toString("base64"),request});
 assertCurrent();
 if(providerProject!==environmentId)throw invalid();
 if(mode==="cleanup"){
  // Provider cleanup deletes the Mux upload/asset only. It does not erase
  // Robots job data, so a confirmed cleanup is never a completed privacy
  // erasure. That boundary is a field on the result object, not a comment:
  // a confirmed cleanup returns {state:"confirmed",privacy_complete:false}.
  const provider=cleanupProviderFactory({env});
  const cleaned=await runReelCleanup({client,postId,provider,assertCurrent:async()=>assertCurrent()});
  if(cleaned==="confirmed")return {state:"confirmed",privacy_complete:false};
  return cleaned;
 }
 // Spend gate: read the durable ledger before any new processing. An
 // errored, malformed, stale-month or over-cap readback holds processing;
 // headroom is never assumed. Cleanup is exempt: it only removes provider
 // assets and cannot add spend.
 const month=productionSpendMonth();
 if(month===null)return "held";
 const readback=await client.rpc("read_production_mux_spend",{p_month:month});
 assertCurrent();
 const ledger=readback.error?null:validateProductionSpendReadback(readback.data,month);
 if(ledger===null)return "held";
 const effective=ledger.effectiveUsd;
 // Pilot fence: claiming new production work requires a readable lifetime
 // count below the ceiling. Fail closed when it cannot be read (the
 // readback validation above already refuses a missing or malformed
 // lifetime_submissions field).
 if(mode==="upload"&&ledger.lifetimeSubmissions>=productionPilotSubmissionCap)return "held";
 // Pre-call hard cap, checked before EVERY billable operation: an upload
 // (asset creation) and a moderation job creation each carry their own
 // estimate, and either is refused — held, never partial, never replayed —
 // when accrued spend plus that estimate would reach or exceed the cap.
 const submissionEstimate=estimateProductionSubmissionUsd();
 const moderationEstimate=estimateProductionModerationUsd();
 if(mode==="upload"&&(submissionEstimate===null||
  !productionSpendAllows({effectiveUsd:effective,estimateUsd:submissionEstimate,capUsd})))return "held";
 if(mode==="moderation"&&(moderationEstimate===null||
  !productionSpendAllows({effectiveUsd:effective,estimateUsd:moderationEstimate,capUsd})))return "held";
 if((mode==="resume")&&!productionSpendAllows({effectiveUsd:effective,estimateUsd:0,capUsd}))return "held";
 const record=async(kind,amountUsd)=>{
  const r=await client.rpc("record_production_mux_spend",{p_month:month,p_post:postId,p_kind:kind,p_amount_usd:amountUsd});
  if(r.error||r.data!==true)throw invalid();
 };
 // Atomic spend reservation: the ledger — not this process — decides
 // whether headroom remains, inside one transaction on the month row, so
 // concurrent workers cannot both pass the pre-call check above against
 // the same headroom. "reserved" means this invocation holds the
 // headroom; "already_recorded" means the charge is already settled in
 // the ledger (a retry), so nothing is held and nothing may be released.
 const reserve=async(kind,amountUsd)=>{
  const r=await client.rpc("reserve_production_mux_spend",{p_month:month,p_post:postId,p_kind:kind,p_amount_usd:amountUsd,p_cap_usd:capUsd});
  assertCurrent();
  if(r.error)return null;
  return validateProductionSpendReservation(r.data);
 };
 // Release is only ever called on outcomes that provably created no
 // provider charge. A failed release leaves the reservation outstanding,
 // which is a reconciliation hold, never a silent pass.
 const release=async(kind)=>{
  const r=await client.rpc("release_production_mux_spend",{p_post:postId,p_kind:kind});
  if(r.error||r.data!==true)throw invalid();
 };
 const provider=providerFactory({env,autoPublish:automationEnabled,autoPublishCaptionLabel:"hoopcheck-production-reel-scan"});
 if(mode==="moderation"){
  const heldReservation=await reserve("moderation",moderationEstimate);
  if(heldReservation===null||heldReservation==="refused")return "held";
  // A throw out of the moderation advance is an ambiguous provider
  // outcome: the reservation stays outstanding for reconciliation and
  // the error propagates; it is never released on a guess.
  const result=await advanceReviewedReelModeration({client,postId,provider,allowAutomation:automationEnabled,assertCurrent});
  if(result==="moderation_submitted"){assertCurrent();await record("moderation",moderationEstimate);return result;}
  // Every other outcome — asset not ready, recovery acknowledgement, or a
  // poll of the already-submitted job (human_review / flagged /
  // machine_approved) — created no new moderation job in this invocation,
  // so the reservation is provably unspent and is released.
  if(heldReservation==="reserved")await release("moderation");
  return result;
 }
 if(mode==="upload"){
  const heldReservation=await reserve("submission",submissionEstimate);
  if(heldReservation===null||heldReservation==="refused")return "held";
  // As with moderation, a throw leaves the reservation outstanding: the
  // transfer may or may not have reached the provider.
  const result=await runReviewedReelUpload({
   client,postId,provider,resume:false,assertCurrent,inspect,
   download:download??(async lease=>{
    assertCurrent();
    const bytes=await downloadReviewedReel(lease,env);
    assertCurrent();
    return bytes;
   }),
  });
  // A completed transfer is a real provider charge whether or not the
  // caller retries: settle it once (the ledger write is idempotent per
  // post + kind) and treat a failed record as a reconciliation hold,
  // never a silent pass.
  if(result==="transferred"){assertCurrent();await record("submission",submissionEstimate);return result;}
  // "held": the claim returned no work. Because the reservation is taken
  // before any claim and the reserve RPC refuses a second holder, a
  // successful reservation proves no other worker invocation is mid-flight
  // for this post, so no provider call was possible and the reservation
  // is provably unspent.
  if(heldReservation==="reserved")await release("submission");
  return result;
 }
 // Resume takes no new reservation: it continues the original claim, whose
 // charge — if any — is already held by that claim's outstanding
 // reservation or settled entry. The zero-estimate cap check above is the
 // only new spend gate. If the resumed flow completes the transfer, the
 // charge is settled against the original claim's ledger entry (the
 // record RPC settles an outstanding reservation or records the entry
 // idempotently), exactly as an uninterrupted upload would.
 const resumed=await runReviewedReelUpload({
  client,postId,provider,resume:true,assertCurrent,inspect,
  download:download??(async lease=>{
   assertCurrent();
   const bytes=await downloadReviewedReel(lease,env);
   assertCurrent();
   return bytes;
  }),
 });
 if(resumed==="transferred"){assertCurrent();await record("submission",submissionEstimate);}
 return resumed;
}

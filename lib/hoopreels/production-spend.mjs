// Application-level Mux spend control for the production Reel worker.
//
// Mux dashboard alerts are not a hard cap, so the cap is enforced here, in
// code, before every billable provider operation. The running total is the
// durable production spend ledger (see
// supabase/candidates/hoopreels_production_spend_review_only.sql): every
// completed submission and moderation job records an estimated charge
// against the current UTC calendar month, and the worker reads the ledger
// back before claiming new work and before starting a moderation job. When
// the ledger also carries a provider-reported usage figure, the effective
// spend is the larger of the two. Any readback that errors, is malformed,
// names a different month, or cannot be parsed is ambiguous: the worker
// holds and never assumes headroom.
//
// The cap is configuration (HOOPREELS_PRODUCTION_MONTHLY_CAP_USD),
// requiring an explicit positive USD amount. An omitted, empty or zero
// cap holds all charge-bearing work; the old $100 ceiling is not a budget
// authorization. Never infer org-wide Free entitlement from environment
// identity. A separately approved paid path remains bounded by that ceiling.
//
// DB dependency (explicit): the ledger lives behind the service-role-only
// RPCs of the review-only candidate supabase/candidates/
// hoopreels_production_spend_review_only.sql, applied on top of the
// reviewed worker candidate's claim contract
// (hoopreels_reviewed_media_worker_review_only.sql):
// - read_production_mux_spend: monthly totals + reserved_usd (outstanding
//   atomic reservations) + lifetime_submissions (the lifetime
//   accepted/claimed submission count across all months, from the same
//   ledger's submission entries). Readback validation fails closed when
//   any of these is missing or malformed, so the candidate must be the
//   extended version before enablement.
// - reserve_production_mux_spend: atomic check-and-hold. Inside one
//   transaction on the month row it refuses when accrued + outstanding
//   reservations + the new estimate would reach or exceed the cap the
//   worker passes in, so two concurrent workers cannot both pass the
//   pre-call check against the same headroom.
// - record_production_mux_spend: settles a reservation (or records a
//   completed charge directly), idempotently per post + kind.
// - release_production_mux_spend: releases a reservation whose operation
//   provably never reached the provider. An ambiguous outcome is never
//   released by the worker: the reservation stays outstanding and keeps
//   counting against headroom until an operator reconciles it.
// - record_production_mux_provider_reported: the usage-sync write path.
//   Storage keeps accruing per stored minute for as long as an asset
//   exists, and delivered minutes are unknowable pre-call, so neither can
//   be enforced by pre-call estimates alone: an operator reconciliation
//   prices the provider's reported usage (estimateProductionDeliveryUsd /
//   estimateProductionStorageUsd) and writes the month-to-date total
//   here; the effective spend is the larger of the estimated ledger and
//   that reported figure, plus outstanding reservations. The sync only
//   ever raises the reported figure. What the cap therefore guarantees:
//   no new processing operation starts once KNOWN month-to-date spend
//   (estimated ledger or provider-reported, whichever is larger, plus
//   outstanding reservations) would reach the cap with its estimate
//   added. It is not a guaranteed total-invoice cap: delivery and storage
//   that accrue between syncs are invisible to the ledger until the next
//   sync lands, and other HoopCheck features sharing the Mux account
//   (Stories Test permits, the separately gated group-video worker) do
//   not accrue to this ledger at all. No migration is written by this
// change.
//
// Rate table (versioned; re-verify against Mux's published pay-as-you-go
// pricing at enablement — source: https://www.mux.com/pricing, read
// 2026-12-22):
// - Input/encoding at Basic quality: free ($0.00/min).
// - Storage: $0.0024/min/mo at 720p up to $0.003/min/mo at 1080p. This
//   path caps resolution at 1080p, so the ledger uses the top of the
//   range, $0.003/min/mo.
// - Delivery: 100,000 free minutes/month, then $0.0008/min at 720p up to
//   $0.001/min at 1080p; the ledger uses $0.001/min. Delivered minutes
//   cannot be known before a call, so delivery is NOT estimated
//   pre-call: it is accounted on read-back / usage sync (see
//   estimateProductionDeliveryUsd) through the ledger's
//   provider_reported_usd figure, and the effective spend takes the
//   larger of the estimated ledger and that reported figure.
// - Mux Robots content moderation: $0.001 per sample. Mux's pricing
//   published 10-second example is not this worker's provider settings.
//   The actual request uses 5-second sampling with an explicit maximum of
//   13. Reserve the ceiling conservatively, allowing an endpoint sample.
// Pre-call estimates are rounded up to the cent, so the ledger overstates
// rather than understates real spend at pilot scale.
import {reviewedReelRobotsSamplingIntervalSeconds,reviewedReelRobotsMaxSamples} from "./reviewed-reel-moderation-policy.mjs";
export const productionApprovedMonthlyCapCeilingUsd=100;
export const productionMaxDurationMs=60000;
export const productionMuxRateTable=Object.freeze({
 version:"mux-payg-2026-12-24-v3",
 source:"https://www.mux.com/pricing",
 encodingBasicPerMinuteUsd:0,
 storagePerMinutePerMonthUsd:0.003,
 storagePerMinutePerMonthRangeUsd:Object.freeze([0.0024,0.003]),
 deliveryPerMinuteUsd:0.001,
 deliveryPerMinuteRangeUsd:Object.freeze([0.0008,0.001]),
 deliveryFreeMinutesPerMonth:100000,
 robotsModerationPerSampleUsd:0.001,
 robotsSamplingIntervalSeconds:reviewedReelRobotsSamplingIntervalSeconds,
 robotsMaxSamples:reviewedReelRobotsMaxSamples,
});
const rates=productionMuxRateTable;
const cents=value=>Math.ceil(value*100)/100;
export function productionMonthlyCapUsd(env=process.env){
 const raw=env.HOOPREELS_PRODUCTION_MONTHLY_CAP_USD;
 if(raw===undefined||raw==="")return null;
 if(typeof raw!=="string"||!/^\d+(?:\.\d{1,2})?$/.test(raw))return null;
 const value=Number(raw);
 if(!Number.isFinite(value)||value<=0||value>productionApprovedMonthlyCapCeilingUsd)return null;
 return value;
}
export function productionSpendMonth(now=new Date()){
 if(!(now instanceof Date)||!Number.isFinite(now.getTime()))return null;
 return now.toISOString().slice(0,7);
}
export function estimateProductionSubmissionUsd(durationMs=productionMaxDurationMs){
 if(!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>productionMaxDurationMs)return null;
 const minutes=durationMs/60000;
 // Encoding (Basic) + one month of storage at the 1080p rate. Delivery
 // is deliberately excluded here: delivered minutes cannot be known
 // pre-call and are accounted on read-back / usage sync instead.
 return cents(minutes*(rates.encodingBasicPerMinuteUsd+rates.storagePerMinutePerMonthUsd));
}
export function productionRobotsSamples(durationMs=productionMaxDurationMs){
 if(!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>productionMaxDurationMs)return null;
 return Math.min(rates.robotsMaxSamples,Math.ceil(durationMs/(rates.robotsSamplingIntervalSeconds*1000))+1);
}
export function estimateProductionModerationUsd(durationMs=productionMaxDurationMs){
 const samples=productionRobotsSamples(durationMs);
 if(samples===null)return null;
 return cents(samples*rates.robotsModerationPerSampleUsd);
}
// Delivery accrual for read-back / usage sync only. The 100,000 free
// monthly delivery minutes are an account-level allowance, so they are
// netted in the operator reconciliation that writes provider_reported_usd,
// not per call here; this helper prices delivered minutes at the 1080p
// top-of-range rate for that sync.
export function estimateProductionDeliveryUsd(deliveredMinutes){
 if(typeof deliveredMinutes!=="number"||!Number.isFinite(deliveredMinutes)||deliveredMinutes<0)return null;
 return deliveredMinutes*rates.deliveryPerMinuteUsd;
}
// Storage accrual for the same usage sync: storage is charged per stored
// minute for every month an asset exists, so the one month of storage in
// the submission estimate cannot cover an asset's whole lifetime. The
// sync prices the provider's reported stored minutes at the 1080p
// top-of-range rate and folds them into provider_reported_usd.
export function estimateProductionStorageUsd(storedMinutes){
 if(typeof storedMinutes!=="number"||!Number.isFinite(storedMinutes)||storedMinutes<0)return null;
 return storedMinutes*rates.storagePerMinutePerMonthUsd;
}
// Strictly validates one ledger readback. Returns
// {effectiveUsd, lifetimeSubmissions, reservedUsd} or null when the
// readback is ambiguous in any way. lifetime_submissions is required:
// without a readable lifetime count the pilot fence cannot be enforced,
// so the worker fails closed. reserved_usd is required for the same
// reason: outstanding atomic reservations are part of the accrued total,
// and a readback that cannot report them cannot prove headroom. The
// effective spend is the larger of the estimated ledger and the
// provider-reported figure, plus outstanding reservations.
export function validateProductionSpendReadback(readback,month){
 if(!readback||typeof readback!=="object"||Array.isArray(readback)||readback.month!==month)return null;
 const estimated=readback.estimated_spend_usd,reported=readback.provider_reported_usd,reserved=readback.reserved_usd;
 if(typeof estimated!=="number"||!Number.isFinite(estimated)||estimated<0)return null;
 if(reported!==null&&reported!==undefined&&
  (typeof reported!=="number"||!Number.isFinite(reported)||reported<0))return null;
 if(typeof reserved!=="number"||!Number.isFinite(reserved)||reserved<0)return null;
 if(!Number.isSafeInteger(readback.submissions)||readback.submissions<0)return null;
 if(!Number.isSafeInteger(readback.lifetime_submissions)||
  readback.lifetime_submissions<readback.submissions)return null;
 return {effectiveUsd:Math.max(estimated,reported??0)+reserved,lifetimeSubmissions:readback.lifetime_submissions,reservedUsd:reserved};
}
// Validates one reserve_production_mux_spend result. The reservation RPC
// is the atomic half of the cap: "reserved" means this caller now holds
// headroom for exactly one operation; "already_recorded" means the charge
// for this post + kind is already in the ledger (a settled retry), so no
// headroom is held and none may be released; "refused" means the cap, a
// conflicting outstanding reservation, or a malformed request denied the
// hold. Anything else is ambiguous and validates to null (the worker
// holds).
export function validateProductionSpendReservation(value){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 return ["reserved","already_recorded","refused"].includes(value.result)?value.result:null;
}
export function effectiveProductionSpendUsd(readback,month){
 const validated=validateProductionSpendReadback(readback,month);
 return validated===null?null:validated.effectiveUsd;
}
// Pre-call hard-cap decision, shared by the production worker and any
// other production processing path. An operation is allowed only when
// the month-to-date accrued spend plus this operation's estimate stays
// strictly below the cap: an operation that would reach or exceed the
// cap is refused (held), never partially performed and never replayed.
// The comparison is done in integer cents: ledger amounts are decimal
// currency values, and binary floating point makes sums such as
// 0.09 + 0.01 land fractionally below 0.10, which would let an operation
// that exactly reaches the cap through. Values with sub-cent precision
// are refused outright rather than rounded into apparent headroom.
const centsExact=value=>{
 if(typeof value!=="number"||!Number.isFinite(value)||value<0)return null;
 const scaled=value*100,cents=Math.round(scaled);
 if(!Number.isSafeInteger(cents)||Math.abs(scaled-cents)>1e-6)return null;
 return cents;
};
export function productionSpendAllows({effectiveUsd,estimateUsd,capUsd}={}){
 const accrued=centsExact(effectiveUsd),estimate=centsExact(estimateUsd),cap=centsExact(capUsd);
 if(accrued===null||estimate===null||cap===null||cap<=0)return false;
 return accrued<cap&&accrued+estimate<cap;
}

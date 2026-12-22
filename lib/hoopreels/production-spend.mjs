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
// defaulting to the approved $100/month first cap. Code refuses any
// configured cap above that approved ceiling; raising the ceiling is an
// owner decision recorded in code, not an environment edit.
//
// DB dependency (explicit): the ledger lives behind the service-role-only
// RPCs read_production_mux_spend / record_production_mux_spend defined by
// the review-only candidate supabase/candidates/
// hoopreels_production_spend_review_only.sql, applied on top of the
// reviewed worker candidate's claim contract
// (hoopreels_reviewed_media_worker_review_only.sql). This remediation
// additionally requires the readback to carry lifetime_submissions (the
// lifetime accepted/claimed submission count across all months, from the
// same ledger's submission entries). The current candidate returns only
// the monthly submissions count, so it must be extended to return
// lifetime_submissions before enablement; until it is, this module's
// readback validation fails closed and the worker holds. No migration is
// written by this change.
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
//   estimator assumes 10-second sampling for content moderation, so a
//   clip of duration D is estimated at ceil(D / 10s) samples (6 samples
//   for the reviewed 60-second ceiling).
// Pre-call estimates are rounded up to the cent, so the ledger overstates
// rather than understates real spend at pilot scale.
export const productionApprovedMonthlyCapCeilingUsd=100;
export const productionMaxDurationMs=60000;
export const productionMuxRateTable=Object.freeze({
 version:"mux-payg-2026-12-22-v2",
 source:"https://www.mux.com/pricing",
 encodingBasicPerMinuteUsd:0,
 storagePerMinutePerMonthUsd:0.003,
 storagePerMinutePerMonthRangeUsd:Object.freeze([0.0024,0.003]),
 deliveryPerMinuteUsd:0.001,
 deliveryPerMinuteRangeUsd:Object.freeze([0.0008,0.001]),
 deliveryFreeMinutesPerMonth:100000,
 robotsModerationPerSampleUsd:0.001,
 robotsSamplingIntervalSeconds:10,
});
const rates=productionMuxRateTable;
const cents=value=>Math.ceil(value*100)/100;
export function productionMonthlyCapUsd(env=process.env){
 const raw=env.HOOPREELS_PRODUCTION_MONTHLY_CAP_USD;
 if(raw===undefined||raw==="")return productionApprovedMonthlyCapCeilingUsd;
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
 return Math.ceil(durationMs/(rates.robotsSamplingIntervalSeconds*1000));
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
// Strictly validates one ledger readback. Returns
// {effectiveUsd, lifetimeSubmissions} or null when the readback is
// ambiguous in any way. lifetime_submissions is required: without a
// readable lifetime count the pilot fence cannot be enforced, so the
// worker fails closed.
export function validateProductionSpendReadback(readback,month){
 if(!readback||typeof readback!=="object"||Array.isArray(readback)||readback.month!==month)return null;
 const estimated=readback.estimated_spend_usd,reported=readback.provider_reported_usd;
 if(typeof estimated!=="number"||!Number.isFinite(estimated)||estimated<0)return null;
 if(reported!==null&&reported!==undefined&&
  (typeof reported!=="number"||!Number.isFinite(reported)||reported<0))return null;
 if(!Number.isSafeInteger(readback.submissions)||readback.submissions<0)return null;
 if(!Number.isSafeInteger(readback.lifetime_submissions)||
  readback.lifetime_submissions<readback.submissions)return null;
 return {effectiveUsd:Math.max(estimated,reported??0),lifetimeSubmissions:readback.lifetime_submissions};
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
export function productionSpendAllows({effectiveUsd,estimateUsd,capUsd}={}){
 if(typeof effectiveUsd!=="number"||!Number.isFinite(effectiveUsd)||effectiveUsd<0)return false;
 if(typeof estimateUsd!=="number"||!Number.isFinite(estimateUsd)||estimateUsd<0)return false;
 if(typeof capUsd!=="number"||!Number.isFinite(capUsd)||capUsd<=0)return false;
 return effectiveUsd<capUsd&&effectiveUsd+estimateUsd<capUsd;
}

// Application-level Mux spend control for the production Reel worker.
//
// Mux dashboard alerts are not a hard cap, so the cap is enforced here, in
// code, before any new processing starts. The running total is the durable
// production spend ledger (see
// supabase/candidates/hoopreels_production_spend_review_only.sql): every
// completed submission and moderation job records a conservative estimated
// charge against the current month, and the worker reads the ledger back
// before claiming new work. When the ledger also carries a provider-reported
// usage figure, the effective spend is the larger of the two. Any readback
// that errors, is malformed, names a different month, or cannot be parsed is
// ambiguous: the worker holds and never assumes headroom.
//
// The cap is configuration (HOOPREELS_PRODUCTION_MONTHLY_CAP_USD), defaulting
// to the approved $100/month first cap. Code refuses any configured cap above
// that approved ceiling; raising the ceiling is an owner decision recorded in
// code, not an environment edit.
//
// Rates are conservative planning estimates from Mux's published
// pay-as-you-go rates, rounded up, and must be re-verified at enablement:
// Basic encoding is included ($0.00/min), storage is $0.03 per stored minute
// per month, delivery is $0.0012 per delivered minute, and one Robots
// moderation job is fenced at a flat $0.25. Estimates are taken at the
// reviewed 60-second clip ceiling and include a 100-view delivery allowance,
// so the ledger overstates rather than understates real spend.
export const productionApprovedMonthlyCapCeilingUsd=100;
export const productionMaxDurationMs=60000;
const rates=Object.freeze({
 encodingBasicPerMinuteUsd:0,
 storagePerMinutePerMonthUsd:0.03,
 deliveryPerMinuteUsd:0.0012,
 deliveryAllowanceViews:100,
 robotsModerationJobUsd:0.25,
});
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
 return cents(minutes*(rates.encodingBasicPerMinuteUsd+rates.storagePerMinutePerMonthUsd+
  rates.deliveryAllowanceViews*rates.deliveryPerMinuteUsd));
}
export function estimateProductionModerationUsd(){
 return rates.robotsModerationJobUsd;
}
// Strictly validates one ledger readback. Returns the effective spend in USD
// or null when the readback is ambiguous in any way.
export function effectiveProductionSpendUsd(readback,month){
 if(!readback||typeof readback!=="object"||Array.isArray(readback)||readback.month!==month)return null;
 const estimated=readback.estimated_spend_usd,reported=readback.provider_reported_usd;
 if(typeof estimated!=="number"||!Number.isFinite(estimated)||estimated<0)return null;
 if(reported!==null&&reported!==undefined&&
  (typeof reported!=="number"||!Number.isFinite(reported)||reported<0))return null;
 if(!Number.isSafeInteger(readback.submissions)||readback.submissions<0)return null;
 return Math.max(estimated,reported??0);
}

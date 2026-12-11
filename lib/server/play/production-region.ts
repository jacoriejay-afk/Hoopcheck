import "server-only";
type Session={owner:string;sessionId:string;role:string};
const regionPattern=/^[A-Z]{2}$/;
/** ER-2 H1 — approvedRegion resolver (owner decision adopted 2026-12-11,
 * hoopcheck-er2-operational-decisions-2026-12-11.md). Determines the
 * region whose Play regional catalog prices a user's quotes:
 *  1. PRIMARY: the region of record — the regionCode Google returned for
 *     the user's most recent server-verified purchase, stored server-side
 *     by the fulfillment path (play_account_regions). Never client data.
 *  2. FALLBACK (no purchase history): the storefront country the
 *     BillingClient reports, sent with the intent request. It is used
 *     for catalog read and quoting ONLY: fulfillment requires the
 *     verified token's regionCode to equal the region bound to the
 *     intent, and a mismatch is held for reconciliation — a spoofed or
 *     stale hint can misprice a display, never mint an entitlement.
 *  3. ABSENCE/CONFLICT: neither source yields a region -> null -> the
 *     production catalog adapter returns an empty catalog -> no intent
 *     issuance (the pre-decision behavior). Identity and sync unaffected.
 * Profile/account country and IP geolocation are never consulted
 * (evaluated and rejected in the decision document). */
export function createPlayApprovedRegionResolver(deps:{
 regionOfRecord(owner:string):Promise<string|null>;
}){
 return async(s:Session,hint?:{storefrontCountry?:unknown}):Promise<string|null>=>{
  let primary:string|null=null;
  try{primary=await deps.regionOfRecord(s.owner);}catch{primary=null;}
  if(typeof primary==="string"&&regionPattern.test(primary))return primary;
  const fallback=hint?.storefrontCountry;
  if(typeof fallback==="string"&&regionPattern.test(fallback))return fallback;
  return null;
 };
}

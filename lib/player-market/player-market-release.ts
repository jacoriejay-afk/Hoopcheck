// Preserve the existing production navigation state after restricted executor
// database acceptance. Physical device acceptance is still required before release.
export const PLAYER_MARKET_NAVIGATION_ACCEPTED:boolean=true;
export function marketRole(role:unknown):"player"|"recruiter"|null {
 if(role==="player")return "player";
 return ["coach","agent","scout","manager"].some(x=>x===role)?"recruiter":null;
}

/** Server-verified entitlement snapshot; keep the testable predicate in the shared Market bundle. */
export function hasActiveMarketPremium(membership:{plan?:unknown;status?:unknown;current_period_end?:unknown}|null|undefined,now=Date.now()):boolean {
 if(membership?.plan!=="premium"||(membership.status!=="active"&&membership.status!=="trialing"))return false;
 const end=membership.current_period_end;
 return end==null||(typeof end==="string"&&Number.isFinite(now)&&Date.parse(end)>now);
}

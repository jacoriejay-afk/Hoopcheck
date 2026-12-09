// Preserve the existing production navigation state after restricted executor
// database acceptance. Physical device acceptance is still required before release.
export const PLAYER_MARKET_NAVIGATION_ACCEPTED:boolean=true;
export function marketRole(role:unknown):"player"|"recruiter"|null {
 if(role==="player")return "player";
 return ["coach","agent","scout","manager"].some(x=>x===role)?"recruiter":null;
}

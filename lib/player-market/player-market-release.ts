// Release hold. The native transport remains disabled until the production
// baseline, execution privileges, security acceptance and physical QA are approved.
// Keep navigation unavailable while the client cannot make authorized requests.
export const PLAYER_MARKET_NAVIGATION_ACCEPTED:boolean=false;
export function marketRole(role:unknown):"player"|"recruiter"|null {
 if(role==="player")return "player";
 return ["coach","agent","scout","manager"].some(x=>x===role)?"recruiter":null;
}

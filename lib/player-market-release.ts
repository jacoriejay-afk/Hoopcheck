// Release hold. Navigation and mounted account data remain unavailable until
// actual baseline acceptance, verified execution privileges and physical QA.
export const PLAYER_MARKET_NAVIGATION_ACCEPTED:boolean=false;
export function marketRole(role:unknown):"player"|"recruiter"|null {
 if(role==="player")return "player";
 return ["coach","agent","scout","team_manager"].some(x=>x===role)?"recruiter":null;
}

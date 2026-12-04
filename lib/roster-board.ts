export const rosterFields="id,team_id,title,description,season,status,expires_at,created_at";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const rosterId=(v:unknown):v is string=>typeof v==="string"&&uuid.test(v);
export type Spot={id:string;team_id:string;title:string;description:string|null;season:string|null;status:"open"|"closed";expires_at:string|null;created_at:string};
export function parseRosterSpot(value:unknown,teamId:string,status:"open"|"closed",now=Date.now()):Spot|null{
 if(!value||typeof value!=="object")return null;
 const r=value as Record<string,unknown>;
 if(!rosterId(r.id)||!rosterId(teamId)||r.team_id!==teamId||r.status!==status||typeof r.title!=="string"||r.title.trim().length<3||r.title.length>160||typeof r.created_at!=="string"||!Number.isFinite(Date.parse(r.created_at)))return null;
 if(!(r.description===null||typeof r.description==="string"&&r.description.length<=2000)||!(r.season===null||typeof r.season==="string"&&r.season.length<=80))return null;
 if(!(r.expires_at===null||typeof r.expires_at==="string"&&Number.isFinite(Date.parse(r.expires_at))&&(status==="closed"||Date.parse(r.expires_at)>now)))return null;
 return {id:r.id,team_id:teamId,title:r.title,description:r.description as string|null,season:r.season as string|null,status,expires_at:r.expires_at as string|null,created_at:r.created_at};
}
export function rosterDraft(title:string,season:string,description:string){
 const t=title.trim(),s=season.trim(),d=description.trim();
 if(t.length<3||t.length>160||s.length>80||d.length>2000)return null;
 return {title:t,season:s||null,description:d||null};
}
export function canManageRoster(role:unknown,adult:unknown,moderation:unknown,claim:unknown){
 return (role==="manager"||role==="coach"||role==="club_admin")&&adult===true&&moderation==="normal"&&claim===true;
}

// A partially malformed or duplicated server response is unavailable, not
// proof that a team has no openings. Never silently drop a broken row.
export function parseRosterPage(value:unknown,teamId:string,now=Date.now()):Spot[]|null{
 if(!Array.isArray(value)||value.length>20||!rosterId(teamId)||!Number.isFinite(now))return null;
 const seen=new Set<string>(),rows:Spot[]=[];
 for(const item of value){
  const spot=parseRosterSpot(item,teamId,"open",now);
  if(!spot||seen.has(spot.id))return null;
  seen.add(spot.id);rows.push(spot);
 }
 return rows;
}

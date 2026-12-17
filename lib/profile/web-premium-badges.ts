const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idPattern=/^[a-z0-9][a-z0-9_-]{0,79}$/;
export const isBadgeProfileId=(value:unknown):value is string=>typeof value==="string"&&uuid.test(value);
export type PremiumBadge={id:string;label:string;description:string};
export type BadgeCase={eligible:boolean;catalog:PremiumBadge[];collected:string[];selected:string|null};
export type BadgeAction={action:"collect";badgeId:string}|{action:"select";badgeId:string|null};
const object=(value:unknown):Record<string,unknown>|null=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;
function badge(value:unknown):PremiumBadge|null {
 const v=object(value);
 if(!v||typeof v.id!=="string"||!idPattern.test(v.id)||typeof v.label!=="string"||!v.label.trim()||v.label.length>80||typeof v.description!=="string"||v.description.length>250)return null;
 return {id:v.id,label:v.label,description:v.description};
}
export function parseBadgeCase(value:unknown):BadgeCase|null {
 const v=object(value);
 if(!v||typeof v.eligible!=="boolean"||!Array.isArray(v.catalog)||v.catalog.length>40||!Array.isArray(v.collected)||v.collected.length>200||!(v.selected===null||typeof v.selected==="string"))return null;
 const catalog=v.catalog.map(badge);
 if(catalog.some(b=>!b)||new Set(catalog.map(b=>b?.id)).size!==catalog.length||v.collected.some(id=>typeof id!=="string"||!idPattern.test(id)))return null;
 const collected=[...new Set<string>(v.collected)];
 return {eligible:v.eligible,catalog:catalog as PremiumBadge[],collected,selected:v.eligible&&v.selected&&collected.includes(v.selected)&&catalog.some(b=>b?.id===v.selected)?v.selected:null};
}
export function parseShownBadge(value:unknown):PremiumBadge|null {
 return badge(object(value)?.selected);
}
export function canChangeBadge(state:BadgeCase, change:BadgeAction):boolean {
 if(!state.eligible)return false;
 if(change.action==="select"&&change.badgeId===null)return state.selected!==null;
 const id=change.badgeId;
 if(id===null||!state.catalog.some(b=>b.id===id))return false;
 return change.action==="collect"?!state.collected.includes(id):state.collected.includes(id)&&state.selected!==id;
}
type Session={owner:string;token:string}|null;
export async function fetchBadgeData({getSession,signal,owner,target,change,request=fetch}:{getSession:()=>Promise<Session>;signal:AbortSignal;owner?:string;target?:string;change?:BadgeAction;request?:typeof fetch}):Promise<unknown>{
 if((owner!==undefined&&!isBadgeProfileId(owner))||(target!==undefined&&!isBadgeProfileId(target))||(!owner&&!target)||(target&&change))throw Error("Invalid badge scope");
 const before=await getSession();
 if(signal.aborted||!before||(owner&&before.owner!==owner))throw Error("Badge session unavailable");
 const headers:Record<string,string>={Authorization:"Bearer "+before.token};
 if(change)headers["Content-Type"]="application/json";
 const response=await request("/api/profile/badges"+(target?"?profileId="+encodeURIComponent(target):""), {
  method:change?"POST":"GET",headers,body:change?JSON.stringify(change):undefined,cache:"no-store",credentials:"same-origin",redirect:"error",signal,
 });
 if(!response.ok||response.redirected||signal.aborted)throw Error("Badges unavailable");
 const value:unknown=await response.json();
 const after=await getSession();
 if(signal.aborted||!after||after.owner!==before.owner||after.token!==before.token)throw Error("Badge session changed");
 return value;
}

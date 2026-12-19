export type BadgeOption={id:string;label:string;description:string};
export type BadgeCase={eligible:boolean;catalog:BadgeOption[];collected:string[];selected:string|null};
export const badgeProfileId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validBadgeId=(v:unknown):v is string=>typeof v==="string"&&/^[a-z][a-z0-9_-]{1,59}$/.test(v);
const object=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
export function badgeOption(v:unknown):BadgeOption|null{
 const x=object(v);
 return x&&validBadgeId(x.id)&&typeof x.label==="string"&&x.label.length>0&&x.label.length<=72
 &&typeof x.description==="string"&&x.description.length>0&&x.description.length<=200
 ?{id:x.id,label:x.label,description:x.description}:null;
}
export function badgeCase(v:unknown):BadgeCase|null{
 const x=object(v);
 if(!x||typeof x.eligible!=="boolean"||!Array.isArray(x.catalog)||x.catalog.length>24||!Array.isArray(x.collected)||x.collected.length>200)return null;
 const catalog=x.catalog.map(badgeOption).filter((b):b is BadgeOption=>b!==null);
 const collected=x.collected.filter(validBadgeId);
 if(catalog.length!==x.catalog.length||collected.length!==x.collected.length
 ||new Set(catalog.map(c=>c.id)).size!==catalog.length||new Set(collected).size!==collected.length
 ||(!x.eligible&&catalog.length>0))return null;
 if(x.selected!==null&&(!x.eligible||!validBadgeId(x.selected)||!collected.includes(x.selected)||!catalog.some(c=>c.id===x.selected)))return null;
 return {eligible:x.eligible,catalog,collected,selected:x.selected};
}
export function badgeAction(v:unknown):{action:"collect"|"select";badgeId:string|null}|null{
 const x=object(v);
 if(!x||Object.keys(x).length!==2||!(x.action==="collect"||x.action==="select")
 ||(!validBadgeId(x.badgeId)&&!(x.action==="select"&&x.badgeId===null)))return null;
 return {action:x.action,badgeId:x.badgeId as string|null};
}

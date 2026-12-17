import { awaitAbortable } from "./awaitAbortable.ts";

export const nativePremiumBadgesEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_PROFILE_BADGES_ENABLED==="true";
export type ProfileBadge={id:string;label:string;description:string};
export type BadgeCollection={eligible:boolean;catalog:ProfileBadge[];collected:string[];selected:string|null};
export type BadgeAction={action:"collect";badgeId:string}|{action:"select";badgeId:string|null};
const badgeId=/^[a-z0-9][a-z0-9_-]{0,59}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable="Profile badges could not be verified";
function plain(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error(unavailable);
  return value as Record<string,unknown>;
}
function badge(value:unknown):ProfileBadge{
  const row=plain(value);
  if(typeof row.id!=="string"||!badgeId.test(row.id)||typeof row.label!=="string"||!row.label.trim()||row.label.length>90
    ||typeof row.description!=="string"||row.description.length>240)throw Error(unavailable);
  return {id:row.id,label:row.label,description:row.description};
}
export function parseBadgeCollection(value:unknown):BadgeCollection{
  const row=plain(value);
  if(typeof row.eligible!=="boolean"||!Array.isArray(row.catalog)||row.catalog.length>24
    ||!Array.isArray(row.collected)||row.collected.length>24)throw Error(unavailable);
  if(!row.eligible)return {eligible:false,catalog:[],collected:[],selected:null};
  const catalog=row.catalog.map(badge), known=new Set(catalog.map(item=>item.id));
  if(known.size!==catalog.length||row.collected.some(id=>typeof id!=="string"||!badgeId.test(id)))throw Error(unavailable);
  const collected=[...new Set<string>(row.collected.filter((id):id is string=>typeof id==="string"&&known.has(id)))];
  if(row.selected!==null&&(typeof row.selected!=="string"||!collected.includes(row.selected)))throw Error(unavailable);
  return {eligible:true,catalog,collected,selected:row.selected as string|null};
}
export function parsePublicBadge(value:unknown):ProfileBadge|null{
  const row=plain(value);
  return row.selected===null?null:badge(row.selected);
}
type ReadSession=()=>PromiseLike<{data:{session:{user:{id:string};access_token:string}|null};error:unknown}>;
type BadgeRequest={scope:"owner";action?:BadgeAction}|{scope:"public";profileId:string};
export async function readProfileBadgePayload(args:{origin:string|undefined;viewer:string;request:BadgeRequest;signal:AbortSignal;getSession:ReadSession;fetcher?:typeof fetch}):Promise<unknown>{
  const {origin,viewer,request,signal,getSession,fetcher=fetch}=args;
  if(!origin||!uuid.test(viewer)||signal.aborted)throw Error(unavailable);
  const url=new URL(origin);
  if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error(unavailable);
  url.pathname="/api/profile/badges";
  if(request.scope==="public"){
    if(!uuid.test(request.profileId))throw Error(unavailable);
    url.searchParams.set("profileId",request.profileId);
  }
  const action=request.scope==="owner"?request.action:undefined;
  if(action&&(action.badgeId!==null&&!badgeId.test(action.badgeId)||action.action==="collect"&&action.badgeId===null))throw Error(unavailable);
  const before=await awaitAbortable(getSession,signal,unavailable);
  const token=before.data.session?.access_token;
  if(before.error||before.data.session?.user.id!==viewer||!token||token.length>16384||/\s/.test(token))throw Error(unavailable);
  const target=url.href;
  const response=await awaitAbortable(()=>fetcher(target,{
    method:action?"POST":"GET",
    headers:{Authorization:"Bearer "+token,...(action?{"Content-Type":"application/json"}:{})},
    body:action?JSON.stringify(action):undefined,
    redirect:"error",cache:"no-store",signal,
  }),signal,unavailable);
  if(!response.ok||response.redirected||response.url&&response.url!==target)throw Error(unavailable);
  const raw=await awaitAbortable(()=>response.text(),signal,unavailable);
  if(raw.length>24576)throw Error(unavailable);
  const after=await awaitAbortable(getSession,signal,unavailable);
  if(after.error||after.data.session?.user.id!==viewer||after.data.session.access_token!==token)throw Error(unavailable);
  return JSON.parse(raw);
}

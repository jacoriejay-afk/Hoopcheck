import {awaitAbortable} from "./awaitAbortable.ts";

/**
 * Native Creator Studio client (BA-5). Talks to the same owner-scoped API as
 * the web studio (/api/network/creator-studio) with the caller's Supabase
 * bearer token. The server re-verifies the token and scopes every read and
 * write to that owner; this client additionally refuses any response whose
 * profile id is not the expected owner, mirroring the web studio's
 * creatorStudioOwner discipline, and validates drafts against the API's own
 * field limits before anything is sent.
 */
export const creatorCategories=["media","podcast","trainer","photographer","analyst","other"] as const;
export type CreatorCategory=typeof creatorCategories[number];
export type CreatorDraft={publicName:string;country:string;category:CreatorCategory;headline:string;description:string;websiteUrl:string|null;isPublished:boolean};
export type CreatorStudioState={profileId:string;moderationStatus:string;creator:CreatorDraft|null};

const record=(v:unknown):v is Record<string,unknown>=>Boolean(v&&typeof v==="object"&&!Array.isArray(v));
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length<=max;

export function validCreatorWebsite(raw:unknown):string|null|false{
  if(raw===null||raw===undefined||raw==="")return null;
  if(typeof raw!=="string"||raw.length>250)return false;
  try{
    const parsed=new URL(raw.trim());
    if(parsed.protocol!=="https:"||parsed.username||parsed.password||!parsed.hostname.includes("."))return false;
    return parsed.href;
  }catch{return false;}
}

export function validateCreatorDraft(draft:CreatorDraft):CreatorDraft{
  if(!record(draft))throw Error("Invalid creator profile");
  if(!text(draft.publicName,80)||!text(draft.country,80)||!text(draft.headline,140)||!text(draft.description,600))throw Error("Invalid creator profile");
  if(!(creatorCategories as readonly string[]).includes(draft.category))throw Error("Invalid creator category");
  if(typeof draft.isPublished!=="boolean")throw Error("Invalid publication choice");
  if(draft.isPublished&&draft.publicName.trim().length<2)throw Error("Choose a public name for the creator directory.");
  const site=validCreatorWebsite(draft.websiteUrl);
  if(site===false)throw Error("Use a valid HTTPS website URL.");
  return {publicName:draft.publicName,country:draft.country,category:draft.category,headline:draft.headline,description:draft.description,websiteUrl:site,isPublished:draft.isPublished};
}

function parseCreator(value:unknown):CreatorDraft|null{
  if(value===null)return null;
  if(!record(value))throw Error("Creator Studio unavailable");
  const publicName=value.public_name,country=value.country,category=value.category,headline=value.headline,description=value.description,websiteUrl=value.website_url,isPublished=value.is_published;
  if(!text(publicName,80)||!text(country,80)||!text(headline,140)||!text(description,600))throw Error("Creator Studio unavailable");
  if(typeof category!=="string"||!(creatorCategories as readonly string[]).includes(category))throw Error("Creator Studio unavailable");
  if(typeof isPublished!=="boolean")throw Error("Creator Studio unavailable");
  if(websiteUrl!==null&&!text(websiteUrl,250))throw Error("Creator Studio unavailable");
  return {publicName,country,category:category as CreatorCategory,headline,description,websiteUrl:websiteUrl as string|null,isPublished};
}

export function parseCreatorStudio(value:unknown,ownerId:string):CreatorStudioState{
  if(!record(value)||!record(value.profile))throw Error("Creator Studio unavailable");
  const profileId=value.profile.id,moderationStatus=value.profile.moderation_status;
  if(profileId!==ownerId||typeof moderationStatus!=="string"||!moderationStatus)throw Error("Creator Studio unavailable");
  return {profileId:profileId as string,moderationStatus,creator:parseCreator(value.creator)};
}

function studioUrl(origin:string):string{
  const url=new URL(origin);
  if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error("Creator Studio unavailable");
  url.pathname="/api/network/creator-studio";
  return url.toString();
}

async function send(origin:string,token:string,init:RequestInit,signal:AbortSignal,fetcher:typeof fetch):Promise<unknown>{
  if(!token||token.length>8192||/\s/.test(token)||signal.aborted)throw Error("Creator Studio unavailable");
  const target=studioUrl(origin);
  const response=await awaitAbortable(()=>fetcher(target,{...init,headers:{Authorization:"Bearer "+token,...(init.headers as Record<string,string>|undefined)},cache:"no-store",redirect:"error",signal}),signal,"Creator Studio request cancelled");
  if(!response.ok||response.redirected||(response.url&&response.url!==target))throw Error("Creator Studio unavailable");
  const body:unknown=await awaitAbortable(()=>response.json(),signal,"Creator Studio request cancelled");
  if(signal.aborted)throw Error("Creator Studio unavailable");
  return body;
}

export async function readCreatorStudio(origin:string,token:string,ownerId:string,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<CreatorStudioState>{
  if(!ownerId)throw Error("Creator Studio unavailable");
  return parseCreatorStudio(await send(origin,token,{method:"GET"},signal,fetcher),ownerId);
}

export async function saveCreatorStudio(origin:string,token:string,ownerId:string,draft:CreatorDraft,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<{publiclyVisible:boolean}>{
  if(!ownerId)throw Error("Creator Studio unavailable");
  const clean=validateCreatorDraft(draft);
  const body=await send(origin,token,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({public_name:clean.publicName.trim(),country:clean.country.trim(),category:clean.category,headline:clean.headline.trim(),description:clean.description.trim(),website_url:clean.websiteUrl,is_published:clean.isPublished})},signal,fetcher);
  if(!record(body)||body.ok!==true||typeof body.publicly_visible!=="boolean")throw Error("Save not confirmed");
  return {publiclyVisible:body.publicly_visible};
}

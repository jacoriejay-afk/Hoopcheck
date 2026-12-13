import type { NativeJsonFetch, NativeJsonRequest } from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";

/**
 * Native Agent Studio client (BD-6 / BA-4). Talks to the same owner-scoped
 * API as the web studio (/api/network/agent-studio) with the caller's
 * Supabase bearer token. The server re-verifies the token, gates on
 * account_type agent|scout, and scopes every read and write to that owner;
 * this client validates drafts against the API's own field limits before
 * anything is sent and refuses malformed responses. Changing the public
 * name, agency or website resets the showcase to "unreviewed" server-side
 * (professional review is a separate HoopCheck process, surfaced read-only).
 */
export type AgentDraft={publicName:string;agencyName:string;headline:string;description:string;country:string;websiteUrl:string|null;isPublished:boolean};
export type AgentStudioState={accountType:"agent"|"scout";moderationStatus:string;identityChecked:boolean;reviewStatus:string|null;showcase:AgentDraft|null};

const record=(v:unknown):v is Record<string,unknown>=>Boolean(v&&typeof v==="object"&&!Array.isArray(v));
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length<=max;

export function validAgentWebsite(raw:unknown):string|null|false{
  if(raw===null||raw===undefined||raw==="")return null;
  if(typeof raw!=="string"||raw.length>250)return false;
  try{
    const parsed=new URL(raw.trim());
    if(parsed.protocol!=="https:"||parsed.username||parsed.password||!parsed.hostname.includes("."))return false;
    return parsed.href;
  }catch{return false;}
}

export function validateAgentDraft(draft:AgentDraft):AgentDraft{
  if(!record(draft))throw Error("Invalid professional profile");
  if(!text(draft.publicName,80)||!text(draft.agencyName,120)||!text(draft.headline,140)||!text(draft.description,600)||!text(draft.country,80))throw Error("Invalid professional profile");
  if(typeof draft.isPublished!=="boolean")throw Error("Invalid publication choice");
  if(draft.isPublished&&draft.publicName.trim().length<2)throw Error("Choose a public name for the professional directory.");
  const site=validAgentWebsite(draft.websiteUrl);
  if(site===false)throw Error("Use a valid HTTPS website URL.");
  return {publicName:draft.publicName,agencyName:draft.agencyName,headline:draft.headline,description:draft.description,country:draft.country,websiteUrl:site,isPublished:draft.isPublished};
}

function parseShowcase(value:unknown):AgentDraft|null{
  if(value===null||value===undefined)return null;
  if(!record(value))throw Error("Agent Studio unavailable");
  const {public_name:publicName,agency_name:agencyName,headline,description,country,website_url:websiteUrl,is_published:isPublished}=value;
  if(!text(publicName,80)||!text(agencyName,120)||!text(headline,140)||!text(description,600)||!text(country,80))throw Error("Agent Studio unavailable");
  if(typeof isPublished!=="boolean")throw Error("Agent Studio unavailable");
  if(websiteUrl!==null&&websiteUrl!==undefined&&!text(websiteUrl,250))throw Error("Agent Studio unavailable");
  const site=validAgentWebsite(websiteUrl);
  if(site===false)throw Error("Agent Studio unavailable");
  return {publicName,agencyName,headline,description,country,websiteUrl:site,isPublished};
}

export function parseAgentStudio(value:unknown,owner?:string):AgentStudioState{
  if(!record(value)||!record(value.profile))throw Error("Agent Studio unavailable");
  if(owner!==undefined&&(!owner||value.profile.id!==owner))throw Error("Agent Studio unavailable");
  const accountType=value.profile.account_type,moderationStatus=value.profile.moderation_status;
  if((accountType!=="agent"&&accountType!=="scout")||typeof moderationStatus!=="string"||!moderationStatus)throw Error("Agent Studio unavailable");
  const showcase=parseShowcase(value.showcase);
  const reviewStatus=record(value.showcase)?value.showcase.review_status:undefined;
  return {accountType,moderationStatus,identityChecked:value.profile.identity_checked===true,reviewStatus:typeof reviewStatus==="string"?reviewStatus:null,showcase};
}

function studioUrl(origin:string):string{
  const url=new URL(origin);
  if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error("Agent Studio unavailable");
  url.pathname="/api/network/agent-studio";
  return url.toString();
}

async function send(origin:string,token:string,init:Pick<NativeJsonRequest,"method"|"body"> & {headers?:Record<string,string>},signal:AbortSignal,fetcher:NativeJsonFetch):Promise<unknown>{
  if(!token||token.length>8192||/\s/.test(token)||signal.aborted)throw Error("Agent Studio unavailable");
  const target=studioUrl(origin);
  const response=await awaitAbortable(()=>fetcher(target,{...init,headers:{Authorization:"Bearer "+token,...init.headers},cache:"no-store",redirect:"error",signal}),signal,"Agent Studio request cancelled");
  if(!response.ok||response.redirected||response.url!==target)throw Error("Agent Studio unavailable");
  const body:unknown=await awaitAbortable(()=>response.json(),signal,"Agent Studio request cancelled");
  if(signal.aborted)throw Error("Agent Studio unavailable");
  return body;
}

export async function readAgentStudio(origin:string,token:string,owner:string,signal:AbortSignal,fetcher:NativeJsonFetch=fetch):Promise<AgentStudioState>{
  if(!owner)throw Error("Agent Studio unavailable");
  return parseAgentStudio(await send(origin,token,{method:"GET"},signal,fetcher),owner);
}

export async function saveAgentStudio(origin:string,token:string,owner:string,draft:AgentDraft,signal:AbortSignal,fetcher:NativeJsonFetch=fetch):Promise<{publiclyVisible:boolean;reviewStatus:string}>{
  if(!owner)throw Error("Agent Studio unavailable");
  const clean=validateAgentDraft(draft);
  const body=await send(origin,token,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({public_name:clean.publicName.trim(),agency_name:clean.agencyName.trim(),headline:clean.headline.trim(),description:clean.description.trim(),country:clean.country.trim(),website_url:clean.websiteUrl,is_published:clean.isPublished})},signal,fetcher);
  if(!record(body)||body.ok!==true||typeof body.publicly_visible!=="boolean"||typeof body.review_status!=="string")throw Error("Save not confirmed");
  // An acknowledgement alone is not a persisted showcase. Never repeat the PUT
  // when confirmation is unavailable; reload the owner-scoped state instead.
  const state=await readAgentStudio(origin,token,owner,signal,fetcher);
  const saved=state.showcase;
  if(!saved||saved.publicName!==clean.publicName.trim()||saved.agencyName!==clean.agencyName.trim()||
    saved.headline!==clean.headline.trim()||saved.description!==clean.description.trim()||saved.country!==clean.country.trim()||
    saved.websiteUrl!==clean.websiteUrl||saved.isPublished!==clean.isPublished||state.reviewStatus!==body.review_status||
    body.publicly_visible!==(saved.isPublished&&state.moderationStatus==="normal"))throw Error("Save not confirmed. Reload before retrying.");
  return {publiclyVisible:body.publicly_visible,reviewStatus:body.review_status};
}

import type { NativeJsonFetch, NativeJsonRequest } from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const record=(v:unknown):v is Record<string,unknown>=>Boolean(v&&typeof v==="object"&&!Array.isArray(v));
export const alertKeys=["alert_reviews","alert_ratings","alert_updates","alert_trust_score","alert_roster_spots","alert_pay_warning"] as const;
export type AlertKey=typeof alertKeys[number];
export type WatchEntry={id:string;targetType:"team"|"coach"|"league";targetId:string;targetName:string|null;targetSide?:"mens"|"womens"|null;notify:boolean;follow:boolean;muted?:boolean;supportedAlerts?:AlertKey[];createdAt:string;alerts:Record<AlertKey,boolean>};
function parseEntry(v:unknown):WatchEntry {
 if(!record(v)||!uuid(v.id)||!uuid(v.targetId)||typeof v.targetType!=="string"||!["team","coach","league"].includes(v.targetType)||typeof v.notify!=="boolean"||typeof v.follow!=="boolean"||typeof v.createdAt!=="string"||!Number.isFinite(Date.parse(v.createdAt))||!record(v.alerts))throw Error("Invalid watchlist entry");
 if(Object.keys(v).some(k=>!["id","targetType","targetId","targetName","targetSide","notify","follow","muted","supportedAlerts","createdAt","alerts"].includes(k))||v.targetName!==undefined&&v.targetName!==null&&typeof v.targetName!=="string")throw Error("Invalid watchlist projection");
 if(v.targetSide!==undefined&&v.targetSide!==null&&v.targetSide!=="mens"&&v.targetSide!=="womens")throw Error("Invalid target side");
 if(v.muted!==undefined&&typeof v.muted!=="boolean")throw Error("Invalid mute preference");
 const alerts=v.alerts;
 const supported=v.supportedAlerts;
 if(supported!==undefined&&(!Array.isArray(supported)||supported.some(k=>!alertKeys.includes(k as AlertKey))||new Set(supported).size!==supported.length))throw Error("Invalid alert availability");
 if(Object.keys(alerts).length!==alertKeys.length||!alertKeys.every(k=>typeof alerts[k]==="boolean"))throw Error("Invalid watchlist preferences");
 return {id:v.id,targetId:v.targetId,targetType:v.targetType as WatchEntry["targetType"],targetName:typeof v.targetName==="string"?v.targetName:null,...(v.targetSide===undefined?{}:{targetSide:v.targetSide as WatchEntry["targetSide"]}),notify:v.notify,follow:v.follow,...(typeof v.muted==="boolean"?{muted:v.muted}:{}),...(Array.isArray(supported)?{supportedAlerts:supported as AlertKey[]}:{}),createdAt:v.createdAt,alerts:Object.fromEntries(alertKeys.map(k=>[k,alerts[k]])) as WatchEntry["alerts"]};
}
export function parseWatchlist(v:unknown):WatchEntry[]{
 if(!record(v)||!Array.isArray(v.entries)||v.entries.length>1000)throw Error("Invalid watchlist response");
 const entries=v.entries.map(parseEntry);
 if(new Set(entries.map(e=>e.id.toLowerCase())).size!==entries.length||new Set(entries.map(e=>e.targetType+":"+e.targetId.toLowerCase())).size!==entries.length)throw Error("Duplicate watchlist entry");
 return entries;
}
export type WatchTargetType=WatchEntry["targetType"];
export type WatchAction={kind:"read"}|{kind:"read-target";targetType:WatchTargetType;targetId:string}|{kind:"follow-target";targetType:WatchTargetType;targetId:string}|{kind:"remove";id:string}|{kind:"update";id:string;key:AlertKey|"notify"|"follow"|"muted";value:boolean};
export async function requestWatchlist(origin:string,token:string,action:WatchAction,signal:AbortSignal,fetcher: NativeJsonFetch = fetch):Promise<WatchEntry[]> {
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||!token||token.length>8192||/\s/.test(token)||signal.aborted)throw Error("Invalid watchlist request");
 url.pathname="/api/watchlist";
 const options:NativeJsonRequest={headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal};
 if(action.kind==="read-target"||action.kind==="follow-target"){
  if(!uuid(action.targetId)||!["team","coach","league"].includes(action.targetType))throw Error("Invalid target");
  if(action.kind==="read-target"){url.searchParams.set("targetType",action.targetType);url.searchParams.set("targetId",action.targetId);}
  else{options.method="POST";options.headers={...options.headers,"Content-Type":"application/json"};options.body=JSON.stringify({targetType:action.targetType,targetId:action.targetId});}
 }else if(action.kind!=="read"){
  if(!uuid(action.id))throw Error("Invalid watchlist entry");
  if(action.kind==="remove"){options.method="DELETE";url.searchParams.set("id",action.id);}
  else{
   if(![...alertKeys,"notify","follow","muted"].includes(action.key)||typeof action.value!=="boolean")throw Error("Invalid preference");
   options.method="PATCH";options.headers={...options.headers,"Content-Type":"application/json"};options.body=JSON.stringify({id:action.id,patch:{[action.key]:action.value}});
  }
 }
 const response=await awaitAbortable(()=>fetcher(url.toString(),options),signal,"Watchlist request cancelled");
 if(!response.ok||response.redirected||(response.url&&response.url!==url.toString()))throw Error("Watchlist request unavailable");
 const body:unknown=await awaitAbortable(()=>response.json(),signal,"Watchlist request cancelled");
 if(action.kind==="read")return parseWatchlist(body);
 if(action.kind==="read-target"){
  const rows=parseWatchlist(body);
  if(rows.length>1||rows.some(e=>e.targetType!==action.targetType||e.targetId!==action.targetId))throw Error("Target lookup not confirmed");
  return rows;
 }
 if(action.kind==="follow-target"){
  if(!record(body))throw Error("Follow not confirmed");
  const entry=parseEntry(body.entry);
  if(entry.targetType!==action.targetType||entry.targetId!==action.targetId||!entry.follow)throw Error("Follow not confirmed");
  return [entry];
 }
 if(action.kind==="remove"){
  if(!record(body)||body.deleted!==true)throw Error("Removal not confirmed");
  return [];
 }
 if(!record(body))throw Error("Preference not confirmed");
 const entry=parseEntry(body.entry);
 const value=action.key==="notify"?entry.notify:action.key==="follow"?entry.follow:action.key==="muted"?entry.muted:entry.alerts[action.key];
 if(entry.id!==action.id||value!==action.value)throw Error("Preference not confirmed");
 return [entry];
}

// Confirm the exact target after an acknowledged mutation. A missing row
// is meaningful only after a successful target-scoped read, not a failed
// request or absence from a potentially truncated general list.
export function confirmWatchlistReadback(action:Extract<WatchAction,{kind:"remove"|"update"}>,before:WatchEntry,receipt:WatchEntry[],readback:WatchEntry[]){
 if(action.id!==before.id)return false;
 if(action.kind==="remove")return receipt.length===0&&readback.length===0;
 if(receipt.length!==1||readback.length!==1)return false;
 const a=receipt[0],b=readback[0];
 const same=(r:WatchEntry)=>r.id===before.id&&r.targetId===before.targetId&&r.targetType===before.targetType;
 const value=(r:WatchEntry)=>action.key==="notify"?r.notify:action.key==="follow"?r.follow:action.key==="muted"?r.muted:r.alerts[action.key];
 return same(a)&&same(b)&&value(a)===action.value&&value(b)===action.value&&a.notify===b.notify&&a.follow===b.follow&&a.muted===b.muted&&a.createdAt===b.createdAt&&alertKeys.every(k=>a.alerts[k]===b.alerts[k])&&JSON.stringify([...(a.supportedAlerts??[])].sort())===JSON.stringify([...(b.supportedAlerts??[])].sort());
}

/** Profile buttons use the same persisted, exact-target confirmation as the
 * dedicated Watchlist screen. Never replay an uncertain mutation. */
export async function requestProfileWatchlist(origin:string,token:string,action:WatchAction,target:{targetType:WatchTargetType;targetId:string},before:WatchEntry|null,signal:AbortSignal,verify:()=>Promise<void>,fetcher:NativeJsonFetch=fetch):Promise<WatchEntry[]> {
 const fail=()=>Error("Follow status unavailable. Reload before retrying.");
 if(!uuid(target.targetId)||!["team","coach","league"].includes(target.targetType)||signal.aborted)throw fail();
 const sameTarget=(entry:WatchEntry)=>entry.targetId===target.targetId&&entry.targetType===target.targetType;
 if(before&&!sameTarget(before))throw fail();
 if(action.kind==="read-target"||action.kind==="follow-target"){
  if(action.targetId!==target.targetId||action.targetType!==target.targetType)throw fail();
 }else if(action.kind!=="update"||action.key!=="follow"||action.value!==false||!before||before.id!==action.id||!before.follow)throw fail();
 const guard=async()=>{if(signal.aborted)throw fail();await verify();if(signal.aborted)throw fail();};
 // The native adapter must confirm the final endpoint even if a transport
 // supplies a synthetic/empty URL. Never accept a redirected response.
 const exactFetch:NativeJsonFetch=async(url,options)=>{
  const response=await fetcher(url,options);
  if(response.redirected||response.url!==url)throw fail();
  return response;
 };
 await guard();
 const receipt=await requestWatchlist(origin,token,action,signal,exactFetch);
 await guard();
 if(action.kind==="read-target")return receipt;
 const saved=receipt[0];
 if(receipt.length!==1||!saved||!sameTarget(saved)||before&&(saved.id!==before.id||saved.targetSide!==before.targetSide))throw fail();
 const readback=await requestWatchlist(origin,token,{kind:"read-target",...target},signal,exactFetch);
 await guard();
 const expected:Extract<WatchAction,{kind:"update"}>={kind:"update",id:saved.id,key:"follow",value:action.kind==="follow-target"};
 if(!confirmWatchlistReadback(expected,before??saved,receipt,readback)||readback[0]?.targetSide!==saved.targetSide)throw fail();
 return readback;
}

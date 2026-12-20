import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";

/** Isolated acceptance only. Do not add a production origin or mount this on
 * Studio Post before cleanup, moderation and signed playback are connected. */
const isolatedOrigin="https://oibsppyngtbfaitlxlvl.supabase.co";
const bucket="hoopreels-private-drafts";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const unavailable=()=>Error("Couldn’t confirm the private upload. Keep this draft and try again.");
type Clip={id:string;uri:string;size:number;durationMs:number;contentType:"video/mp4"};
type Upload=(input:{url:string;uri:string;headers:Record<string,string>;signal:AbortSignal})=>Promise<{status:number}>;
type Receipt={id:string;state:"awaiting_upload"|"staged_private"};

function parseReceipt(value:unknown,id:string):Receipt{
 if(!value||typeof value!=="object"||Array.isArray(value))throw unavailable();
 const row=value as Record<string,unknown>;
 if(Object.keys(row).length!==2||row.id!==id||(row.state!=="awaiting_upload"&&row.state!=="staged_private"))throw unavailable();
 return {id,state:row.state};
}

/** Stream one existing immutable local export through the native file adapter.
 * Never use a caller-returned URL, non-idempotent overwrite, media provider,
 * or Feed API. An upload result is not a receipt until the RPC confirms it. */
export async function stagePrivateReelDraftIsolated(
 client:SupabaseClient,
 options:{origin:string;apiKey:string;owner:string;clip:Clip;rights:boolean;enabled:boolean;signal:AbortSignal;current:()=>boolean},
 upload:Upload,
):Promise<{id:string;state:"staged_private"}>{
 const {origin,apiKey,owner,clip,rights,enabled,signal,current}=options;
 if(origin!==isolatedOrigin||enabled!==true||rights!==true||!uuid.test(owner)||!uuid.test(clip.id)
  || typeof apiKey!=="string"||!/^sb_publishable_[A-Za-z0-9_-]{10,120}$/.test(apiKey)
  ||clip.contentType!=="video/mp4"||!Number.isSafeInteger(clip.size)||clip.size<1||clip.size>52428800
  ||!Number.isSafeInteger(clip.durationMs)||clip.durationMs<1||clip.durationMs>60000
  ||!/^file:\/\/\/[a-zA-Z0-9%_./ -]+\.mp4$/i.test(clip.uri)||clip.uri.includes("..")
  ||signal.aborted||!current())throw unavailable();
 // Bind both the RPC client and the storage endpoint. In the pinned SDK,
 // auth.url is set by the project client; missing/renamed metadata fails closed.
 if(Reflect.get(client.auth,"url")!==isolatedOrigin+"/auth/v1")throw unavailable();
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,signal,unavailable().message);
 const alive=()=>{if(signal.aborted||!current())throw unavailable();};
 const first=await bounded(()=>client.auth.getSession());
 const token=first.data.session?.access_token;
 if(first.error||first.data.session?.user.id!==owner||!token||token.length>8192||/\s/.test(token))throw unavailable();
 const verified=await bounded(()=>client.auth.getUser(token));
 if(verified.error||verified.data.user?.id!==owner||!verified.data.user.email_confirmed_at||verified.data.user.is_anonymous===true)throw unavailable();
 async function check(){
  alive();
  const latest=await bounded(()=>client.auth.getSession());
  if(latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token)throw unavailable();
  alive();
 }
 async function call(action:"reserve"|"confirm"){
  await check();
  const payload=action==="reserve"
   ?{p_action:action,p_draft:clip.id,p_bytes:clip.size,p_ms:clip.durationMs,p_rights:true}
   :{p_action:action,p_draft:clip.id,p_rights:false};
  const result=await bounded(()=>client.rpc("my_direct_reel_draft",payload).setHeader("Authorization","Bearer "+token).abortSignal(signal));
  await check();
  if(result.error)throw unavailable();
  return parseReceipt(result.data,clip.id);
 }
 const reserved=await call("reserve");
 if(reserved.state==="staged_private")return {id:reserved.id,state:"staged_private"};
 await check();
 let response:{status:number}|undefined;
 try{
  response=await bounded(()=>upload({
   url:isolatedOrigin+"/storage/v1/object/"+bucket+"/"+owner+"/"+clip.id+".mp4",
   uri:clip.uri,
   headers:{apikey:apiKey,Authorization:"Bearer "+token,"Content-Type":"video/mp4","x-upsert":"false","Cache-Control":"no-store"},
   signal,
  }));
 }catch(error){
  await check();
  // An interrupted response can follow a successful object write. Re-read
  // the exact receipt, but never retry the upload inside this operation.
  if(!(error instanceof TypeError))throw unavailable();
 }
 await check();
 if(response&&(!Number.isInteger(response.status)||(response.status!==409&&(response.status<200||response.status>=300))))throw unavailable();
 const confirmed=await call("confirm");
 if(confirmed.state!=="staged_private")throw unavailable();
 return {id:confirmed.id,state:"staged_private"};
}

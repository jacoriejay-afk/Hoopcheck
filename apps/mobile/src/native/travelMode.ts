import type { SupabaseClient } from "@supabase/supabase-js";
import { NATIVE2_ENABLED } from "../lib/native2/contracts";
import { normalizeCountryCode } from "../lib/native2/policies";
import { readWithDeadline } from "./readDeadline";
import { awaitAbortable } from "./awaitAbortable";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type ManualTravel = {enabled:boolean;countryCode:string|null};
export function manualTravelPayload(owner:string,enabled:boolean,input:string) {
 if(!uuid.test(owner)) throw Error("Verify your account first.");
 const code=enabled?normalizeCountryCode(input):null;
 if(enabled&&!code) throw Error("Enter a two-letter country code, such as US or AZ.");
 return {user_id:owner,enabled,country_code:code,selection_mode:"manual" as const};
}
export function parseManualTravel(row:unknown):ManualTravel {
 if(row===null) return {enabled:false,countryCode:null};
 if(!row||typeof row!=="object"||Array.isArray(row)) throw Error("Travel preferences unavailable.");
 const value=row as Record<string,unknown>;
 if(typeof value.enabled!=="boolean"||value.selection_mode!=="manual") throw Error("Travel preferences unavailable.");
 if(!value.enabled){if(value.country_code!==null)throw Error("Travel preferences unavailable.");return {enabled:false,countryCode:null};}
 const code=typeof value.country_code==="string"?normalizeCountryCode(value.country_code):null;
 if(!code||code!==value.country_code) throw Error("Travel preferences unavailable.");
 return {enabled:true,countryCode:code};
}
async function ownerToken(client:SupabaseClient,owner:string) {
 if(!NATIVE2_ENABLED.travelMode) throw Error("Travel Mode is not available yet.");
 const {data,error}=await readWithDeadline(()=>client.auth.getSession());
 const token=data.session?.access_token;
 if(!uuid.test(owner)||error||data.session?.user.id!==owner||!token||token.length>8192||/\s/.test(token)) throw Error("Your session changed.");
 return token;
}
export async function readManualTravel(client:SupabaseClient,owner:string,signal:AbortSignal,current:()=>boolean):Promise<ManualTravel>{
 const token=await ownerToken(client,owner);
 if(signal.aborted||!current()) throw Error("Request canceled.");
 const result=await readWithDeadline(()=>client.from("native2_travel_preferences").select("user_id,enabled,country_code,selection_mode").eq("user_id",owner).setHeader("Authorization","Bearer "+token).abortSignal(signal).maybeSingle(),15000);
 if(result.error||signal.aborted||!current()||await ownerToken(client,owner)!==token||signal.aborted||!current()) throw Error("Travel preferences unavailable.");
 if(result.data!==null&&result.data?.user_id!==owner)throw Error("Travel preferences unavailable.");
 return parseManualTravel(result.data);
}
// Keep the write lock until the actual transport settles, not just its UI
// deadline. A late server commit remains possible; never retry automatically.
const pendingSaves=new Set<string>();
export async function saveManualTravel(client:SupabaseClient,owner:string,enabled:boolean,country:string,current:()=>boolean,signal?:AbortSignal):Promise<ManualTravel>{
 const row=manualTravelPayload(owner,enabled,country);
 if(!NATIVE2_ENABLED.travelMode)throw Error("Travel Mode is not available yet.");
 const key=owner.toLowerCase();
 if(pendingSaves.has(key)||signal?.aborted||!current())throw Error("A previous save may still be pending. Reload before trying again.");
 const controller=new AbortController();
 const cancel=()=>controller.abort();
 signal?.addEventListener("abort",cancel,{once:true});
 if(signal?.aborted)cancel();
 const timer=setTimeout(cancel,15000);
 const active=()=>!controller.signal.aborted&&current();
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,controller.signal,"Unable to confirm saved preference. Reopen Travel Mode before retrying.");
 const failure=()=>Error("Unable to confirm saved preference. Reopen Travel Mode before retrying.");
 pendingSaves.add(key);
 let write:Promise<unknown>|undefined;
 try{
  const token=await bounded(()=>ownerToken(client,owner));
  if(!active())throw failure();
  // Explicit user-initiated write. No client location or history is sent.
  const mutation=()=>client.from("native2_travel_preferences").upsert({...row,updated_at:new Date().toISOString()},{onConflict:"user_id"}).setHeader("Authorization","Bearer "+token).select("user_id,enabled,country_code,selection_mode").abortSignal(controller.signal).single();
  const request=Promise.resolve().then(()=>{if(!active())throw failure();return mutation();});
  write=request;
  const result=await bounded(()=>request);
  if(result.error||!active()||await bounded(()=>ownerToken(client,owner))!==token||!active()||result.data?.user_id!==owner)throw failure();
  const confirmed=parseManualTravel(result.data);
  if(confirmed.enabled!==row.enabled||confirmed.countryCode!==row.country_code)throw failure();
  // A successful mutation receipt alone does not establish persisted state.
  const readback=await bounded(()=>readManualTravel(client,owner,controller.signal,active));
  if(!active()||await bounded(()=>ownerToken(client,owner))!==token||!active()||readback.enabled!==row.enabled||readback.countryCode!==row.country_code)throw failure();
  return readback;
 }finally{
  clearTimeout(timer);signal?.removeEventListener("abort",cancel);controller.abort();
  // A stalled write keeps its owner lock until it settles; errors are observed.
  if(write)void write.then(()=>pendingSaves.delete(key),()=>pendingSaves.delete(key));
  else pendingSaves.delete(key);
 }
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { NATIVE2_ENABLED } from "../lib/native2/contracts";
import { normalizeCountryCode } from "../lib/native2/policies";
import { readWithDeadline } from "./readDeadline";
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
 if(!uuid.test(owner)||error||data.session?.user.id!==owner||!token||/\s/.test(token)) throw Error("Your session changed.");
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
export async function saveManualTravel(client:SupabaseClient,owner:string,enabled:boolean,country:string,current:()=>boolean):Promise<ManualTravel>{
 const row=manualTravelPayload(owner,enabled,country);
 const token=await ownerToken(client,owner);
 if(!current()) throw Error("Request canceled.");
 // Explicit user-initiated write. No client location or history is sent.
 const result=await client.from("native2_travel_preferences").upsert({...row,updated_at:new Date().toISOString()},{onConflict:"user_id"}).setHeader("Authorization","Bearer "+token).select("user_id,enabled,country_code,selection_mode").single();
 if(result.error||!current()||await ownerToken(client,owner)!==token||!current()||result.data?.user_id!==owner) throw Error("Unable to confirm saved preference. Reopen Travel Mode before retrying.");
 const confirmed=parseManualTravel(result.data);
 if(confirmed.enabled!==row.enabled||confirmed.countryCode!==row.country_code)throw Error("Unable to confirm saved preference. Reopen Travel Mode before retrying.");
 return confirmed;
}

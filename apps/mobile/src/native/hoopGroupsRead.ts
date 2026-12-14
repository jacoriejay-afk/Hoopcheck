import type {SupabaseClient} from "@supabase/supabase-js";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type GroupUnread=Record<string,number>;
function guard(id:string,bearer:string,signal:AbortSignal){
 if(typeof id!=="string"||!uuid.test(id)||typeof bearer!=="string"||bearer.length>16391||!/^Bearer \S+$/.test(bearer)||signal.aborted)throw Error("Group read state unavailable.");
}
// Some native transports ignore AbortSignal. Settle the caller immediately on
// cancellation, but never acknowledge a late read or repeat a possibly committed write.
function awaitGroupRead<T>(task:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  const unavailable=()=>Error("Group read state unavailable.");
  if(signal.aborted){reject(unavailable());return;}
  const cancel=()=>{signal.removeEventListener("abort",cancel);reject(unavailable());};
  signal.addEventListener("abort",cancel,{once:true});
  Promise.resolve().then(()=>{if(signal.aborted)throw unavailable();return task();}).then(
   value=>{signal.removeEventListener("abort",cancel);if(signal.aborted)reject(unavailable());else resolve(value);},
   error=>{signal.removeEventListener("abort",cancel);reject(error);}
  );
 });
}
export async function readGroupUnread(client:SupabaseClient,space:string,bearer:string,signal:AbortSignal):Promise<GroupUnread>{
 guard(space,bearer,signal);
 const r=await awaitGroupRead(()=>client.rpc("hoop_group_unread_counts",{p_space:space}).setHeader("Authorization",bearer).abortSignal(signal),signal);
 if(signal.aborted||r.error||!Array.isArray(r.data)||r.data.length>100)throw Error("Group unread counts unavailable.");
 const counts:GroupUnread=Object.create(null);
 const seen=new Set<string>();
 for(const row of r.data){
  if(!row||typeof row!=="object"||Array.isArray(row)||typeof row.channel_id!=="string"||!uuid.test(row.channel_id)||seen.has(row.channel_id.toLowerCase())||typeof row.unread_count!=="number"||!Number.isSafeInteger(row.unread_count)||row.unread_count<0)throw Error("Invalid group unread response.");
  seen.add(row.channel_id.toLowerCase());
  counts[row.channel_id]=row.unread_count;
 }
 return counts;
}
export async function markGroupVisibleRead(client:SupabaseClient,channel:string,ids:readonly string[],bearer:string,signal:AbortSignal){
 guard(channel,bearer,signal);
 if(!Array.isArray(ids)||ids.length>100||ids.some(id=>typeof id!=="string"||!uuid.test(id)))throw Error("Invalid visible message IDs.");
 const unique=[...new Map(ids.map(id=>[id.toLowerCase(),id])).values()];
 const r=await awaitGroupRead(()=>client.rpc("mark_hoop_group_posts_read",{p_channel:channel,p_posts:unique}).setHeader("Authorization",bearer).abortSignal(signal),signal);
 if(signal.aborted||r.error||!Number.isSafeInteger(r.data)||r.data<0||r.data>unique.length)throw Error("Group read state not confirmed.");
}

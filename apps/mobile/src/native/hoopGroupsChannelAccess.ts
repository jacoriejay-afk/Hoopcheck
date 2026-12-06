import {awaitAbortable} from "./awaitAbortable.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// The caller's RLS is the permission authority. No privileged client,
// subscription payload, or persisted local ACL may authorize a channel.
export async function readGroupChannelAccess(client:SupabaseClient,space:string,channel:string,bearer:string,signal:AbortSignal){
 if(!uuid.test(space)||!uuid.test(channel)||!/^Bearer [^\s]{1,16384}$/.test(bearer)||signal.aborted)throw Error("Channel access unavailable.");
 const [s,c]=await awaitAbortable(()=>Promise.all([
  client.from("hoop_group_spaces").select("id,visibility").eq("id",space).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle(),
  client.from("hoop_group_channels").select("id,space_id,visibility").eq("id",channel).eq("space_id",space).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle()
 ]),signal,"Channel access unavailable.");
 if(signal.aborted||s.error||c.error)throw Error("Channel access unavailable.");
 if(!s.data)return {spaceVisible:false,channelVisible:false,private:true};
 if(s.data.id!==space||!["public","private"].includes(s.data.visibility))throw Error("Unexpected community access.");
 if(!c.data)return {spaceVisible:true,channelVisible:false,private:true};
 if(c.data.id!==channel||c.data.space_id!==space||!["public","private"].includes(c.data.visibility))throw Error("Unexpected channel access.");
 return {spaceVisible:true,channelVisible:true,private:s.data.visibility==="private"||c.data.visibility==="private"};
}

/** Complete bounded keyset traversal. A short server-capped page is not
 * evidence of completion. Every read uses the caller's initiating bearer. */
export async function readGroupBlockedIds(client:SupabaseClient,owner:string,bearer:string,signal:AbortSignal,table:"user_blocks"|"hoop_group_blocks"="user_blocks"):Promise<Set<string>>{
 if(!["user_blocks","hoop_group_blocks"].includes(table)||!uuid.test(owner)||!/^Bearer [^\s]{1,16384}$/.test(bearer)||signal.aborted)throw Error("Blocked accounts could not be verified.");
 const ids=new Set<string>();let after:string|null=null;
 for(let page=0;page<=500;page++){
  if(signal.aborted)throw Error("Blocked accounts could not be verified.");
  let query=client.from(table).select("blocked_id").eq("blocker_id",owner).order("blocked_id",{ascending:true}).limit(100).setHeader("Authorization",bearer).abortSignal(signal);
  if(after!==null)query=query.gt("blocked_id",after);
  const result=await awaitAbortable(()=>query,signal,"Blocked accounts could not be verified.");
  if(result.error||signal.aborted||!Array.isArray(result.data)||result.data.length>100)throw Error("Blocked accounts could not be verified.");
  if(!result.data.length)return ids;
  for(const row of result.data){
   const id=row?.blocked_id;
   if(typeof id!=="string"||!uuid.test(id)||id===owner||ids.has(id)||after!==null&&id<=after||ids.size>=500)throw Error("Blocked accounts could not be verified.");
   ids.add(id);after=id;
  }
 }
 throw Error("Blocked accounts could not be verified.");
}

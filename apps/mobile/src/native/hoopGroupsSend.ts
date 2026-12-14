import type {SupabaseClient} from "@supabase/supabase-js";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type GroupSend={id:string;owner:string;channel:string;body:string;replyTo?:string};
/** Keep the exact client-generated ID for an uncertain send. Never reuse it
 * for a different identity, channel or body. Database primary key is the fence. */
export function prepareGroupSend(previous:GroupSend|null,owner:string,channel:string,text:string,newId:()=>string,replyTo?:string):GroupSend{
 const body=text.trim();
 if(!uuid.test(owner)||!uuid.test(channel)||!body||body.length>1200||(replyTo!==undefined&&!uuid.test(replyTo)))throw Error("Invalid message.");
 if(previous&&previous.owner===owner&&previous.channel===channel&&previous.body===body&&previous.replyTo===replyTo)return previous;
 const id=newId();if(!uuid.test(id)||id.toLowerCase()===replyTo?.toLowerCase()||id.toLowerCase()===previous?.id.toLowerCase())throw Error("Invalid message ID.");
 return Object.freeze({id,owner,channel,body,...(replyTo?{replyTo}:{})});
}
/** Settle the caller even if a native transport ignores AbortSignal.
 * Late responses cannot trigger another read or insert. */
function awaitGroupTransport<T>(task:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error("Message confirmation cancelled."));return;}
  const cancel=()=>reject(Error("Message confirmation cancelled."));
  signal.addEventListener("abort",cancel,{once:true});
  Promise.resolve().then(()=>{
   if(signal.aborted)throw Error("Message confirmation cancelled.");
   return task();
  }).then(resolve,reject).finally(()=>signal.removeEventListener("abort",cancel));
 });
}
export async function submitGroupSend(client:SupabaseClient,message:GroupSend,bearer:string,signal:AbortSignal){
 const {id,owner,channel,body,replyTo}=message;
 if(!uuid.test(id)||!uuid.test(owner)||!uuid.test(channel)||!body||body.length>1200||(replyTo!==undefined&&(!uuid.test(replyTo)||replyTo.toLowerCase()===id.toLowerCase()))||typeof bearer!=="string"||bearer.length>16391||!/^Bearer \S+$/.test(bearer)||signal.aborted)throw Error("Invalid message request.");
 async function check(){
  if(signal.aborted)throw Error("Message confirmation cancelled.");
  const r=await awaitGroupTransport(()=>client.from("hoop_group_posts").select(replyTo?"id,author_id,channel_id,body,moderation_status,reply_to_id":"id,author_id,channel_id,body,moderation_status")
   .eq("id",id).eq("author_id",owner).eq("channel_id",channel).setHeader("Authorization",bearer).abortSignal(signal).maybeSingle(),signal);
  if(signal.aborted||r.error)throw Error("Message confirmation unavailable.");
  if(!r.data)return false;
  const row=r.data as unknown as {id:string;author_id:string;channel_id:string;body:string;moderation_status:string;reply_to_id?:string};
  if((replyTo!==undefined&&row.reply_to_id!==replyTo)||row.id!==id||row.author_id!==owner||row.channel_id!==channel||row.body!==body||!["pending","approved","rejected","removed"].includes(row.moderation_status))throw Error("Message identity mismatch.");
  return true;
 }
 if(await check())return;
 if(signal.aborted)throw Error("Message confirmation cancelled.");
 const sent=await awaitGroupTransport(()=>client.from("hoop_group_posts").insert({id,channel_id:channel,author_id:owner,body,moderation_status:"pending",...(replyTo?{reply_to_id:replyTo}:{})})
  .setHeader("Authorization",bearer).abortSignal(signal),signal);
 // A duplicate primary key may represent an earlier successful attempt.
 // Slow-mode or unrelated conflicts never count as a successful send.
 if(signal.aborted)throw Error("Message confirmation cancelled.");
 if(await check())return;
 throw Error(sent.error?"Message not confirmed. Retry the unchanged draft; slow mode still applies.":"Message confirmation unavailable. Retry the unchanged draft.");
}

import type {SupabaseClient} from "@supabase/supabase-js";
import {sameAuthSessionToken} from "../auth/mfa-core";
import {dmArchiveMessage,dmArchiveThread,dmEntry,dmId,dmIsSelf,dmMessage,dmMessageBody,dmPeer,dmRequestEntry,dmRequestRow,dmRows,dmThread,type DirectCursor} from "./dm1-contract";

// A denied unread request should not become an endless background retry.
export class DirectMessageAccessUnavailable extends Error {
 constructor(){super("This conversation is not available for your account.");this.name="DirectMessageAccessUnavailable";}
}
export function directMessagesClient(client:SupabaseClient,owner:string){
 async function rpc(name:string,args:Record<string,unknown>,outer?:AbortSignal):Promise<unknown>{
  if(!dmId(owner)||outer?.aborted)throw Error("Your session changed.");
  const controller=new AbortController(),cancel=()=>controller.abort();
  outer?.addEventListener("abort",cancel,{once:true});
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   return await Promise.race([(async()=>{
    const before=await client.auth.getSession();
    const token=before.data.session?.access_token;
    if(before.error||before.data.session?.user.id!==owner||!token||controller.signal.aborted)throw Error("Sign in again to use direct messages.");
    const result=await client.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(controller.signal);
    const after=await client.auth.getSession();
    if(after.error||after.data.session?.user.id!==owner||!sameAuthSessionToken(token,after.data.session.access_token)||controller.signal.aborted)throw Error("Your session changed.");
    if(result.error){if(result.error.code==="42501")throw new DirectMessageAccessUnavailable();if(result.error.code==="54000")throw Error("Too many requests. Try again later.");if(result.error.code==="P0001")throw Error("Couldn’t complete that action. Try again shortly.");throw Error("Direct messages could not be reached. Try again.");}
    return result.data;
   })(),new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>controller.abort(),12000);
    controller.signal.addEventListener("abort",()=>reject(Error("Direct messages could not be confirmed. Try again.")),{once:true});
   })]);
  }finally{if(timer)clearTimeout(timer);controller.abort();outer?.removeEventListener("abort",cancel);}
 }
 const needId=(id:string)=>{if(!dmId(id))throw Error("Conversation unavailable.");return id;};
 const needPeer=(peer:string)=>{
  const id=needId(peer);
  if(dmIsSelf(owner,id))throw Error("You can’t message yourself.");
  return id;
 };
 return {
  async inbox(signal?:AbortSignal,before?:{last_message_at:string|null;id:string}){
   return dmRows(await rpc("hoop_dm_inbox",{p_limit:30,...(before?.last_message_at?{p_before_at:before.last_message_at,p_before_id:needId(before.id)}:{})},signal),dmThread,30).filter(row=>!dmIsSelf(owner,row.peer.id));
  },
  async archiveInbox(signal?:AbortSignal,before?:{last_message_at:string;id:string}){
   return dmRows(await rpc("hoop_dm_archive_inbox",{p_before_at:before?.last_message_at??null,p_before_id:before?needId(before.id):null},signal),dmArchiveThread,30);
  },
  async archiveMessages(thread:string,before:DirectCursor|null=null,signal?:AbortSignal){
   return dmRows(await rpc("hoop_dm_archive_history",{p_conversation_id:needId(thread),p_before_at:before?.created_at??null,p_before_id:before?needId(before.id):null},signal),row=>dmArchiveMessage(row,owner,thread),40);
  },
  async unread(signal?:AbortSignal){
   const value=await rpc("hoop_dm_unread",{},signal);
   if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw Error("Unread count unavailable.");
   return value;
  },
  async search(query:string,signal?:AbortSignal){const cleaned=query.trim().replace(/^@/,"");if(cleaned.length<2||cleaned.length>64)return [];return dmRows(await rpc("hoop_dm_search",{p_query:cleaned},signal),dmPeer,20).filter(row=>!dmIsSelf(owner,row.id));},
  async begin(peer:string,signal?:AbortSignal){return dmEntry(await rpc("hoop_dm_open",{p_member_id:needPeer(peer)},signal));},
  async request(peer:string,send:boolean,signal?:AbortSignal){return dmRequestEntry(await rpc("hoop_dm_request_open",{p_member_id:needPeer(peer),p_send:send},signal));},
  async requests(signal?:AbortSignal){return dmRows(await rpc("hoop_dm_requests",{},signal),dmRequestRow,50).filter(row=>!dmIsSelf(owner,row.member));},
  async respond(request:string,action:"accept"|"decline"|"block",signal?:AbortSignal){
   return dmRequestEntry(await rpc("hoop_dm_request_respond",{p_request_id:needId(request),p_action:action},signal));
  },
  async messages(thread:string,after:DirectCursor|null=null,before:DirectCursor|null=null,signal?:AbortSignal){
   const rows=dmRows(await rpc("hoop_dm_history",{p_conversation_id:needId(thread),p_limit:40,p_after_at:after?.created_at??null,p_after_id:after?.id??null,p_before_at:before?.created_at??null,p_before_id:before?.id??null},signal),dmMessage,40);
   if(rows.some(row=>row.conversation_id!==thread))throw Error("Conversation changed.");
   return rows;
  },
  mark(thread:string,through:DirectCursor,signal?:AbortSignal){return rpc("hoop_dm_read",{p_conversation_id:needId(thread),p_through_id:needId(through.id),p_through_at:through.created_at},signal);},
  async send(thread:string,id:string,body:string,signal?:AbortSignal){
   const result=dmMessage(await rpc("hoop_dm_send",{p_conversation_id:needId(thread),p_message_id:needId(id),p_body:dmMessageBody(body)},signal));
   if(result.conversation_id!==thread||result.id!==id||result.sender_id!==owner)throw Error("Delivery could not be verified.");
   return result;
  },
  async block(thread:string,signal?:AbortSignal){return rpc("hoop_dm_block",{p_conversation_id:needId(thread)},signal);},
  async report(thread:string,reason:string,signal?:AbortSignal){
   const value=reason.trim();if(value.length<3||value.length>450)throw Error("Enter a reason between 3 and 450 characters.");
   return rpc("hoop_dm_report",{p_conversation_id:needId(thread),p_reason:value},signal);
  },
 };
}

import type {SupabaseClient} from "@supabase/supabase-js";
import {sameAuthSessionToken} from "../auth/mfa-core";
import {dmArchiveMessage,dmArchiveThread,dmEntry,dmId,dmIsSelf,dmMessage,dmMessageBody,dmPeer,dmPeerState,dmPrivacy,dmRequest,dmRequestEntry,dmRequestRow,dmRows,dmThread,type DirectCursor,type DirectDmRequest,type DmInboxCursor,type DmPeerState,type DmPrivacy} from "./dm1-contract";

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
    if(result.error){const serverMessage=typeof result.error.message==="string"?result.error.message:"";
    if(result.error.code==="42501"&&serverMessage.includes("Verification required before first contact"))throw Object.assign(Error("Verification required before first contact. Verify your account before messaging this member."),{code:"DM_VERIFICATION_REQUIRED"});
    if(result.error.code==="42501")throw new DirectMessageAccessUnavailable();if(result.error.code==="54000")throw Object.assign(Error("Too many requests. Try again later."),{code:"DM_RATE_LIMIT"});if(result.error.code==="P0001")throw Error("Couldn’t complete that action. Try again shortly.");throw Error("Direct messages could not be reached. Try again.");}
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
  async send(thread:string,id:string,body:string,replyToIdOrSignal?:string|AbortSignal|null,signal?:AbortSignal){
   const replyToId=typeof replyToIdOrSignal==="string"?replyToIdOrSignal:null;
   const outerSignal=replyToIdOrSignal instanceof AbortSignal?replyToIdOrSignal:signal;
   const args:Record<string,unknown>={p_conversation_id:needId(thread),p_message_id:needId(id),p_body:dmMessageBody(body)};
   if(replyToId)args.p_reply_to_id=needId(replyToId);
   const result=dmMessage(await rpc("hoop_dm_send",args,outerSignal));
   if(result.conversation_id!==thread||result.id!==id||result.sender_id!==owner)throw Error("Delivery could not be verified.");
   return result;
  },
  // WS9 media transport (WS9-A): the caller uploads staged files to the
  // private hoop-dm-media bucket first; this RPC creates the message row.
  async sendMedia(thread:string,id:string,body:string,attachments:readonly Record<string,unknown>[],signal?:AbortSignal){
   const trimmed=body.trim();
   if(Array.from(trimmed).length>2000)throw Error("Enter up to 2,000 characters.");
   if(!attachments.length)throw Error("Add a photo, video or voice message first.");
   const result=dmMessage(await rpc("hoop_dm_send_media",{p_conversation_id:needId(thread),p_client_message_id:needId(id),p_body:trimmed,p_attachments:attachments},signal));
   if(result.conversation_id!==thread||result.id!==id||result.sender_id!==owner)throw Error("Delivery could not be verified.");
   return result;
  },
  // The only media read path: the access RPC authorizes this account and
  // returns the attachment's private storage path. Callers mint a signed URL.
  async mediaAccessPath(attachment:string,signal?:AbortSignal){
   const value=await rpc("hoop_dm_media_access",{p_attachment_id:needId(attachment)},signal);
   const path=typeof value==="string"?value:(()=>{if(value&&typeof value==="object"&&!Array.isArray(value)){const row=value as Record<string,unknown>;return typeof row.storage_path==="string"?row.storage_path:typeof row.path==="string"?row.path:null;}return null;})();
   if(!path||path.includes("..")||path.length>600)throw Error("Media is unavailable.");
   return path;
  },
  // Presence heartbeat (WS9-A throttles server-side at 30s; the hook that
  // calls this throttles to at most once per 60s and never polls in background).
  async touchPresence(signal?:AbortSignal){await rpc("hoop_dm_touch_presence",{},signal);},
  async inboxV2(cursor?:DmInboxCursor|null,signal?:AbortSignal){
   return dmRows(await rpc("hoop_dm_inbox_v2",{p_limit:30,p_before_section:cursor?.section??null,p_before_pin_rank:cursor?.pin_rank??null,p_before_at:cursor?.last_message_at??null,p_before_id:cursor?needId(cursor.id):null},signal),dmThread,30);
  },
  async requestsV2(cursor?:{last_message_at:string;id:string}|null,signal?:AbortSignal){
   return dmRows(await rpc("hoop_dm_pending_conversations",{p_limit:30,p_before_at:cursor?.last_message_at??null,p_before_id:cursor?needId(cursor.id):null},signal),dmRequest,30) as DirectDmRequest[];
  },
  async requestCount(signal?:AbortSignal){
   const value=await rpc("hoop_dm_request_count",{},signal);
   if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw Error("Request count unavailable.");
   return value;
  },
  async accept(conversation:string,signal?:AbortSignal){
   const value=await rpc("hoop_dm_accept",{p_conversation_id:needId(conversation)},signal);
   if(value!==true)throw Error("Request could not be accepted.");
   return true;
  },
  async decline(conversation:string,signal?:AbortSignal){
   const value=await rpc("hoop_dm_decline",{p_conversation_id:needId(conversation)},signal);
   if(value!==true)throw Error("Request could not be declined.");
   return true;
  },
  async conversationState(conversation:string,patch:{pinned?:boolean;muted?:boolean;archived?:boolean;hidden?:boolean},signal?:AbortSignal){
   const args:Record<string,unknown>={p_conversation_id:needId(conversation)};
   if(patch.pinned!==undefined)args.p_pinned=patch.pinned;
   if(patch.muted!==undefined)args.p_muted=patch.muted;
   if(patch.archived!==undefined)args.p_archived=patch.archived;
   if(patch.hidden!==undefined)args.p_hidden=patch.hidden;
   const value=await rpc("hoop_dm_conversation_state",args,signal);
   if(value!==true)throw Error("Conversation could not be updated.");
   return true;
  },
  async privacyGet(signal?:AbortSignal){return dmPrivacy(await rpc("hoop_dm_privacy_get",{},signal));},
  async privacySet(patch:Partial<DmPrivacy>,signal?:AbortSignal){
   const args:Record<string,unknown>={};
   if(patch.who_can_message!==undefined)args.p_who_can_message=patch.who_can_message;
   if(patch.presence_visible!==undefined)args.p_presence_visible=patch.presence_visible;
   if(patch.typing_visible!==undefined)args.p_typing_visible=patch.typing_visible;
   if(patch.read_receipts!==undefined)args.p_read_receipts=patch.read_receipts;
   return dmPrivacy(await rpc("hoop_dm_privacy_set",args,signal));
  },
  async peerState(conversation:string,signal?:AbortSignal):Promise<DmPeerState>{return dmPeerState(await rpc("hoop_dm_peer_state",{p_conversation_id:needId(conversation)},signal));},
  async check(message:string,on:boolean,signal?:AbortSignal){
   const value=await rpc("hoop_dm_check",{p_message_id:needId(message),p_on:on},signal);
   if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw Error("Check could not be confirmed.");
   return value;
  },
  async hideMessage(message:string,signal?:AbortSignal){
   const value=await rpc("hoop_dm_hide_message",{p_message_id:needId(message)},signal);
   if(value!==true)throw Error("Message could not be removed.");
   return true;
  },
  async reportMessage(message:string,reason:string,signal?:AbortSignal){
   const value=reason.trim();if(value.length<3||value.length>450)throw Error("Enter a reason between 3 and 450 characters.");
   const id=await rpc("hoop_dm_report_message",{p_message_id:needId(message),p_reason:value},signal);
   if(!dmId(id))throw Error("Report could not be confirmed.");
   return id;
  },
  async block(thread:string,signal?:AbortSignal){return rpc("hoop_dm_block",{p_conversation_id:needId(thread)},signal);},
  async report(thread:string,reason:string,signal?:AbortSignal){
   const value=reason.trim();if(value.length<3||value.length>450)throw Error("Enter a reason between 3 and 450 characters.");
   return rpc("hoop_dm_report",{p_conversation_id:needId(thread),p_reason:value},signal);
  },
 };
}

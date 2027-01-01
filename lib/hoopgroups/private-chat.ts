import type { SupabaseClient } from "@supabase/supabase-js";
import { sessionIdOf } from "../auth/mfa-core.ts";
export type GroupRole = "owner" | "admin" | "member";
export type PrivateGroup = { id: string; name: string; role: GroupRole; unread_count: number; last_message_at: string | null };
export type GroupInvite = { group_id: string; name: string; created_at: string };
export const privateGroupReactionKeys = ["👍","❤️","🔥","🏀","👏"] as const;
export type GroupReactionKey = (typeof privateGroupReactionKeys)[number];
export type GroupReaction = {emoji:GroupReactionKey;count:number;reacted:boolean};
export type GroupReplyPreview = {id:string;sender_id:string;body:string};
export type GroupMessage = { id: string; sender_id: string; body: string; created_at: string; reply_to_id?:string|null;reply_preview?:GroupReplyPreview|null;reactions?:GroupReaction[] };
export type GroupTyping = {user_id:string;display_name:string|null};
const reactionKey=(value:unknown):value is GroupReactionKey=>typeof value==="string"&&privateGroupReactionKeys.some(key=>key===value);
export type GroupMember = { user_id: string; role: GroupRole; display_name: string | null };
const roles = new Set(["owner","admin","member"]);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const id = (value:unknown): value is string => typeof value==="string" && uuid.test(value);
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const short=(value:unknown,max:number):value is string=>typeof value==="string"&&value.trim().length>0&&Array.from(value).length<=max;
const date=(value:unknown):value is string=>typeof value==="string"&&Number.isFinite(Date.parse(value));
const groupRole=(value:unknown):value is GroupRole=>typeof value==="string"&&roles.has(value);
const list = <T,>(input: unknown, max: number, validate: (item: unknown) => item is T): T[] => {
  if(!Array.isArray(input)||input.length>max||!input.every(validate))throw Error("Unexpected private group response.");
  return input;
};
function bounded<T>(job:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
  return new Promise((resolve,reject)=>{
    const cancel=()=>reject(Error("Private group request could not be confirmed."));
    if(signal.aborted){cancel();return;}
    signal.addEventListener("abort",cancel,{once:true});
    Promise.resolve().then(()=>{if(signal.aborted)throw Error("Private group request canceled.");return job();})
      .then(value=>{if(signal.aborted)cancel();else resolve(value);},reject)
      .finally(()=>signal.removeEventListener("abort",cancel));
  });
}
async function rpc(client:SupabaseClient, uid:string, name:string, args:Record<string,unknown>, signal:AbortSignal):Promise<unknown>{
  if(!id(uid)||signal.aborted)throw Error("Verify your account again.");
  const session=await bounded(()=>client.auth.getSession(),signal);
  const token=session.data.session?.access_token;
  if(session.error||session.data.session?.user.id!==uid||!token)throw Error("Verify your account again.");
  const reply=await bounded(()=>client.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal),signal);
  if(reply.error)throw Error("Private group access or action could not be confirmed.");
  const latest=await bounded(()=>client.auth.getSession(),signal);
  if(latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==token)throw Error("Account changed.");
  return reply.data;
}
export async function readPrivateGroups(client:SupabaseClient,uid:string,signal:AbortSignal){
  const raw=await rpc(client,uid,"hoopchat_private_groups",{},signal);
  if(!record(raw))throw Error("Unexpected private groups response.");
  const groups=list(raw.groups,50,(r):r is PrivateGroup=>record(r)&&id(r.id)&&short(r.name,80)&&groupRole(r.role)&&typeof r.unread_count==="number"&&Number.isSafeInteger(r.unread_count)&&r.unread_count>=0&&(r.last_message_at===null||date(r.last_message_at)));
  const invitations=list(raw.invitations,100,(r):r is GroupInvite=>record(r)&&id(r.group_id)&&short(r.name,80)&&date(r.created_at));
  if(new Set(groups.map(row=>row.id)).size!==groups.length||new Set(invitations.map(row=>row.group_id)).size!==invitations.length)throw Error("Unexpected duplicate group.");
  return {groups,invitations};
}
export async function readPrivateGroupMessages(client:SupabaseClient,uid:string,groupId:string,before:string|null,signal:AbortSignal,enhanced=false){
  if(!id(groupId)||before!==null&&!id(before))throw Error("Invalid private group.");
  const raw=await rpc(client,uid,"hoopchat_private_group_messages",{p_group_id:groupId,p_before_id:before},signal);
  if(!record(raw)||typeof raw.has_more!=="boolean")throw Error("Unexpected private group transcript.");
  const messages=list(raw.messages,100,(r):r is GroupMessage=>record(r)&&id(r.id)&&id(r.sender_id)&&short(r.body,1200)&&date(r.created_at));
  if(new Set(messages.map(row=>row.id)).size!==messages.length||messages.some(row=>row.id===before)||raw.has_more&&!messages.length)throw Error("Unexpected private group page.");
  const rows=messages.map(r=>{
    const base={id:r.id,sender_id:r.sender_id,body:r.body,created_at:r.created_at};
    if(!enhanced)return base;
    if(r.reply_to_id!==undefined&&r.reply_to_id!==null&&!id(r.reply_to_id))throw Error("Unexpected group reply ID.");
    const preview=r.reply_preview;
    if(preview!==undefined&&preview!==null&&(!record(preview)||!id(preview.id)||preview.id!==r.reply_to_id||!id(preview.sender_id)||!short(preview.body,160)))throw Error("Unexpected group reply preview.");
    const reactions=list(r.reactions??[],5,(item):item is GroupReaction=>record(item)&&reactionKey(item.emoji)&&typeof item.count==="number"&&Number.isSafeInteger(item.count)&&item.count>0&&item.count<=30&&typeof item.reacted==="boolean");
    if(new Set(reactions.map(item=>item.emoji)).size!==reactions.length)throw Error("Unexpected duplicate group reaction.");
    return {...base,reply_to_id:r.reply_to_id??null,reply_preview:preview?{id:preview.id,sender_id:preview.sender_id,body:preview.body}:null,reactions:reactions.map(({emoji,count,reacted})=>({emoji,count,reacted}))};
  });
  return {messages:rows as GroupMessage[],hasMore:raw.has_more};
}
export async function readPrivateGroupMembers(client:SupabaseClient,uid:string,groupId:string,signal:AbortSignal){
  if(!id(groupId))throw Error("Invalid private group.");
  const raw=await rpc(client,uid,"hoopchat_private_group_members",{p_group_id:groupId},signal);
  const members=list(raw,30,(r):r is GroupMember=>record(r)&&id(r.user_id)&&groupRole(r.role)&&(r.display_name===null||typeof r.display_name==="string"&&r.display_name.length<=200));
  if(new Set(members.map(row=>row.user_id)).size!==members.length||!members.some(row=>row.user_id===uid))throw Error("Group membership could not be verified.");
  return members;
}
export type GroupMutation =
  | { kind:"create"; name:string; groupId:string }
  | { kind:"invite"; groupId:string; target:string }
  | { kind:"respond"; groupId:string; accept:boolean }
  | { kind:"send"; groupId:string; messageId:string; body:string; replyToId?:string }
  | {kind:"react";groupId:string; messageId:string;emoji:GroupReactionKey;reacted:boolean}
  | { kind:"read"; groupId:string; messageId:string }
  | { kind:"manage"; groupId:string; target:string; action:"remove"|"admin"|"member"|"leave" };
export async function mutatePrivateGroup(client:SupabaseClient,uid:string,change:GroupMutation,signal:AbortSignal):Promise<boolean|string>{
  if(change.kind==="create"){
    if(!id(change.groupId)||!short(change.name,80)||change.name.trim().length<3)throw Error("Use a group name with 3–80 characters.");
    const result=await rpc(client,uid,"hoopchat_private_group_create",{p_name:change.name.trim(),p_group_id:change.groupId},signal);
    if(result!==change.groupId)throw Error("Group creation was not confirmed. Refresh before retrying.");
    return result;
  }
  if(!id(change.groupId))throw Error("Invalid private group.");
  const scope={p_group_id:change.groupId};
  let args:Record<string,unknown>;
  switch(change.kind){
    case "invite":
    case "manage":
      if(!id(change.target))throw Error("Invalid participant.");
      args=change.kind==="invite"?{...scope,p_user_id:change.target}:{...scope,p_user_id:change.target,p_action:change.action};break;
    case "respond": args={...scope,p_accept:change.accept};break;
    case "react":
      if(!id(change.messageId)||!reactionKey(change.emoji)||typeof change.reacted!=="boolean")throw Error("Invalid group reaction.");
      args={...scope,p_message_id:change.messageId,p_emoji:change.emoji,p_reacted:change.reacted};break;
    case "send":
    case "read":
      if(!id(change.messageId))throw Error("Invalid message.");
      if(change.kind==="send"&&!short(change.body,1200))throw Error("Enter a message with up to 1,200 characters.");
      if(change.kind==="send"&&change.replyToId!==undefined&&!id(change.replyToId))throw Error("Invalid group reply.");
      args=change.kind==="send"?{...scope,p_message_id:change.messageId,p_body:change.body.trim(),...(change.replyToId?{p_reply_to_id:change.replyToId}:{})}:{...scope,p_message_id:change.messageId};break;
  }
  if(await rpc(client,uid,`hoopchat_private_group_${change.kind}`,args,signal)!==true)throw Error("Private group action was not confirmed.");
  return true;
}
export function isAcceptedGroupContact(uid:string,peer:string,request:{requester_id:string;player_id:string;status:string}) {
  return uid!==peer&&id(uid)&&id(peer)&&request.status==="accepted"&&
    (request.requester_id===uid&&request.player_id===peer||request.player_id===uid&&request.requester_id===peer);
}

export async function readPrivateGroupTyping(client:SupabaseClient,uid:string,groupId:string,signal:AbortSignal){
  if(!id(groupId))throw Error("Invalid private group.");
  const raw=await rpc(client,uid,"hoopchat_private_group_typing",{p_group_id:groupId},signal);
  const rows=list(raw,29,(item):item is GroupTyping=>record(item)&&id(item.user_id)&&item.user_id!==uid&&(item.display_name===null||short(item.display_name,200)));
  if(new Set(rows.map(item=>item.user_id)).size!==rows.length)throw Error("Unexpected group typing response.");
  return rows.map(({user_id,display_name})=>({user_id,display_name}));
}
export async function setPrivateGroupTyping(client:SupabaseClient,uid:string,groupId:string,typing:boolean,signal:AbortSignal){
  if(!id(groupId)||typeof typing!=="boolean")throw Error("Invalid private group typing update.");
  if(await rpc(client,uid,"hoopchat_private_group_typing_set",{p_group_id:groupId,p_typing:typing},signal)!==true)throw Error("Group typing state not confirmed.");
}

export async function verifiedPrivateGroupRefreshTopic(client:SupabaseClient,uid:string,signal:AbortSignal){
  if(!id(uid))return null;
  const started=await bounded(()=>client.auth.getSession(),signal);
  const token=started.data.session?.access_token;
  if(started.error||!token||started.data.session?.user.id!==uid)return null;
  const verified=await bounded(()=>client.auth.getUser(token),signal);
  if(verified.error||verified.data.user?.id!==uid)return null;
  const latest=await bounded(()=>client.auth.getSession(),signal);
  const exact=sessionIdOf(token);
  if(latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==token||!exact)return null;
  return "hoopchat-pg-session:"+exact;
}

export type PrivateGroupMediaMime="image/jpeg"|"audio/mp4"|"application/pdf";
export type PrivateGroupMedia={message_id:string;id:string;bytes:number;mime:PrivateGroupMediaMime};
export const privateGroupMediaLimit=3*1024*1024;
const mediaMime=(value:unknown):value is PrivateGroupMediaMime=>value==="image/jpeg"||value==="audio/mp4"||value==="application/pdf";
export async function listPrivateGroupMedia(client:SupabaseClient,owner:string,group:string,message:string,signal:AbortSignal){
 if(!id(group)||!id(message))throw Error("Invalid attachment request.");
 const raw=await rpc(client,owner,"hoopchat_private_group_media_index",{p_group:group,p_messages:[message]},signal);
 const items=list(raw,1,(x):x is PrivateGroupMedia=>record(x)&&x.message_id===message&&id(x.id)&&mediaMime(x.mime)&&
   typeof x.bytes==="number"&&Number.isSafeInteger(x.bytes)&&x.bytes>0&&x.bytes<=privateGroupMediaLimit);
 return items[0]??null;
}
type MediaFetch=(url:string,init:RequestInit)=>Promise<Response>;
async function mediaRequest(client:SupabaseClient,owner:string,group:string,mediaId:string,origin:string,signal:AbortSignal,
 send:MediaFetch,draft?:{message:string;bytes:ArrayBuffer;mime:PrivateGroupMediaMime}){
 if(!id(owner)||!id(group)||!id(mediaId)||signal.aborted)throw Error("Attachment unavailable.");
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error("Attachment unavailable.");
 url.pathname="/api/hoopchat/private-group-media";
 url.searchParams.set("group",group);url.searchParams.set("id",mediaId);
 if(draft&&(!id(draft.message)||!mediaMime(draft.mime)||draft.bytes.byteLength<1||draft.bytes.byteLength>privateGroupMediaLimit))throw Error("Attachment unavailable.");
 if(draft)url.searchParams.set("message",draft.message);
 const session=await bounded(()=>client.auth.getSession(),signal);
 const token=session.data.session?.access_token;
 if(session.error||session.data.session?.user.id!==owner||!token||signal.aborted)throw Error("Account changed.");
 const response=await send(url.toString(),{method:draft?"POST":"GET",headers:{Authorization:"Bearer "+token,
  ...(draft?{"Content-Type":draft.mime,"X-HoopCheck-Media-Bytes":String(draft.bytes.byteLength),"X-HoopCheck-Media-Receipt":"available-v1"}:{})},
  body:draft?.bytes,signal,cache:"no-store",redirect:"error",credentials:"omit"});
 if(response.redirected||response.url!==url.toString()||signal.aborted||response.status!==(draft?201:200))throw Error("Attachment unavailable.");
 return {response,current:async()=>{
  const latest=await bounded(()=>client.auth.getSession(),signal);
  return !signal.aborted&&!latest.error&&latest.data.session?.user.id===owner&&latest.data.session.access_token===token;
 }};
}
export async function uploadPrivateGroupMedia(client:SupabaseClient,owner:string,group:string,message:string,mediaId:string,origin:string,bytes:ArrayBuffer,mime:PrivateGroupMediaMime,signal:AbortSignal,send:MediaFetch){
 const {response,current}=await mediaRequest(client,owner,group,mediaId,origin,signal,send,{message,bytes,mime});
 const reply:unknown=await response.json();
 if(!record(reply)||reply.id!==mediaId||reply.message!==message||reply.group!==group||(reply.state!=="available"&&reply.state!=="pending_review")||!await current())throw Error("Attachment was not confirmed.");
}
export async function downloadPrivateGroupMedia(client:SupabaseClient,owner:string,group:string,media:PrivateGroupMedia,origin:string,signal:AbortSignal,send:MediaFetch){
 const {response,current}=await mediaRequest(client,owner,group,media.id,origin,signal,send);
 const mime=response.headers.get("content-type")?.split(";")[0];
 if(mime!==media.mime||!mediaMime(mime)||response.headers.get("content-length")!==String(media.bytes)||media.bytes>privateGroupMediaLimit)throw Error("Attachment unavailable.");
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength!==media.bytes||!await current())throw Error("Attachment unavailable.");
 return bytes;
}

export async function reportPrivateGroupMessage(client:SupabaseClient,owner:string,group:string,message:string,reportId:string,reason:string,signal:AbortSignal){
 const clean=reason.trim().replace(/\s+/gu," ");
 if(!id(group)||!id(message)||!id(reportId)||clean.length<10||clean.length>500)throw Error("Invalid confidential report.");
 const receipt=await rpc(client,owner,"hoopchat_report_private_group_message",
   {p_group:group,p_message:message,p_report:reportId,p_reason:clean},signal);
 if(receipt!==reportId)throw Error("Confidential report could not be confirmed.");
}

export async function readPrivateGroupNotificationPreferences(client:SupabaseClient,uid:string,groupId:string,signal:AbortSignal){
 if(!id(groupId))throw Error("Invalid private group.");
 const result=await rpc(client,uid,"hoopchat_private_group_notification_preferences",{p_group_id:groupId},signal);
 if(!record(result)||typeof result.muted!=="boolean")throw Error("Group notification preference could not be verified.");
 return {muted:result.muted};
}
export async function setPrivateGroupNotificationPreferences(client:SupabaseClient,uid:string,groupId:string,muted:boolean,signal:AbortSignal){
 if(!id(groupId)||typeof muted!=="boolean")throw Error("Invalid private group preference.");
 if(await rpc(client,uid,"hoopchat_private_group_notification_set",{p_group_id:groupId,p_muted:muted},signal)!==true)throw Error("Group notification preference was not confirmed.");
 // Read it back rather than treating an acknowledgement as persisted state.
 const response=await readPrivateGroupNotificationPreferences(client,uid,groupId,signal);
 if(response.muted!==muted)throw Error("Group notification preference changed. Try again.");
 return response;
}
export async function resolvePrivateGroupNotification(client:SupabaseClient,uid:string,eventId:string,signal:AbortSignal){
 if(!id(eventId))throw Error("Invalid private group notification.");
 const result=await rpc(client,uid,"hoopchat_private_group_notification_target",{p_event_id:eventId},signal);
 if(result===null)return null;
 if(!record(result)||!id(result.group_id))throw Error("Private group notification could not be verified.");
 return result.group_id;
}

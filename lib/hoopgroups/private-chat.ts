import type { SupabaseClient } from "@supabase/supabase-js";
export type GroupRole = "owner" | "admin" | "member";
export type PrivateGroup = { id: string; name: string; role: GroupRole; unread_count: number; last_message_at: string | null };
export type GroupInvite = { group_id: string; name: string; created_at: string };
export type GroupMessage = { id: string; sender_id: string; body: string; created_at: string };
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
export async function readPrivateGroupMessages(client:SupabaseClient,uid:string,groupId:string,before:string|null,signal:AbortSignal){
  if(!id(groupId)||before!==null&&!id(before))throw Error("Invalid private group.");
  const raw=await rpc(client,uid,"hoopchat_private_group_messages",{p_group_id:groupId,p_before_id:before},signal);
  if(!record(raw)||typeof raw.has_more!=="boolean")throw Error("Unexpected private group transcript.");
  const messages=list(raw.messages,100,(r):r is GroupMessage=>record(r)&&id(r.id)&&id(r.sender_id)&&short(r.body,1200)&&date(r.created_at));
  if(new Set(messages.map(row=>row.id)).size!==messages.length||messages.some(row=>row.id===before)||raw.has_more&&!messages.length)throw Error("Unexpected private group page.");
  return {messages,hasMore:raw.has_more};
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
  | { kind:"send"; groupId:string; messageId:string; body:string }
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
    case "send":
    case "read":
      if(!id(change.messageId))throw Error("Invalid message.");
      if(change.kind==="send"&&!short(change.body,1200))throw Error("Enter a message with up to 1,200 characters.");
      args=change.kind==="send"?{...scope,p_message_id:change.messageId,p_body:change.body.trim()}:{...scope,p_message_id:change.messageId};break;
  }
  if(await rpc(client,uid,`hoopchat_private_group_${change.kind}`,args,signal)!==true)throw Error("Private group action was not confirmed.");
  return true;
}
export function isAcceptedGroupContact(uid:string,peer:string,request:{requester_id:string;player_id:string;status:string}) {
  return uid!==peer&&id(uid)&&id(peer)&&request.status==="accepted"&&
    (request.requester_id===uid&&request.player_id===peer||request.player_id===uid&&request.requester_id===peer);
}

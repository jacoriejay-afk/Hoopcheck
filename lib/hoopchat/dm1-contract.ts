export const DIRECT_MESSAGE_MAX=2000;
export const DIRECT_MESSAGE_PAGE=40;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const dmId=(v:unknown):v is string=>typeof v==="string"&&uuid.test(v);
/** Defensive peer identity boundary, independent of the feature switches. */
export function dmIsSelf(owner:string,peer:unknown):boolean {
 return dmId(owner)&&dmId(peer)&&owner.toLowerCase()===peer.toLowerCase();
}
export function dmConversationStatus({self,online,offline,readOnly,error,notice,requestNotice}:{
 self:boolean;online:boolean;offline:boolean;readOnly:boolean;error:string;notice:string;requestNotice:string;
}):string{
 if(self)return "You can’t message yourself.";
 if(!online)return offline?"You’re offline. Reconnect to use messages.":"Checking your account…";
 return error||notice||requestNotice||(readOnly?"You can no longer send messages in this conversation.":"");
}
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const date=(v:unknown):v is string=>typeof v==="string"&&v.length<80&&Number.isFinite(Date.parse(v));
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length<=max;
export type DirectPeer={id:string;display_name:string;avatar_url:string|null};
export type DirectThread={id:string;peer:DirectPeer;last_message_preview:string|null;last_message_at:string|null;unread_count:number;can_send:boolean};
export type DirectMessage={id:string;conversation_id:string;sender_id:string;body:string;created_at:string};
export type DirectCursor=Pick<DirectMessage,"id"|"created_at">;
export type DirectEntry={kind:"direct"|"legacy";id:string;member:string};
export function dmEntry(value:unknown):DirectEntry{
 if(!record(value)||(value.kind!=="direct"&&value.kind!=="legacy")||!dmId(value.conversation_id)||!dmId(value.member_id))throw Error("Conversation could not be opened.");
 return {kind:value.kind,id:value.conversation_id,member:value.member_id};
}
export function dmPeer(row:unknown):DirectPeer{
 if(!record(row)||!dmId(row.member_id)||!text(row.display_name,160)||(!text(row.avatar_url,2000)&&row.avatar_url!==null))throw Error("Member could not be verified.");
 return {id:row.member_id,display_name:row.display_name,avatar_url:row.avatar_url};
}
export function dmThread(row:unknown):DirectThread{
 if(!record(row)||!dmId(row.conversation_id)||!(row.last_message_at===null||date(row.last_message_at))||!(row.last_message_preview===null||text(row.last_message_preview,300))||typeof row.unread_count!=="number"||!Number.isSafeInteger(row.unread_count)||row.unread_count<0||typeof row.can_send!=="boolean")throw Error("Conversation could not be verified.");
 return {id:row.conversation_id,peer:dmPeer(row),last_message_preview:row.last_message_preview,last_message_at:row.last_message_at,unread_count:row.unread_count,can_send:row.can_send};
}
export function dmMessage(row:unknown):DirectMessage{
 if(!record(row)||!dmId(row.id)||!dmId(row.conversation_id)||!dmId(row.sender_id)||!text(row.body,DIRECT_MESSAGE_MAX*2)||Array.from(row.body).length>DIRECT_MESSAGE_MAX||!row.body.trim()||!date(row.created_at))throw Error("Message could not be verified.");
 return {id:row.id,conversation_id:row.conversation_id,sender_id:row.sender_id,body:row.body,created_at:row.created_at};
}
export function dmRows<T>(value:unknown,parse:(row:unknown)=>T,max:number){
 if(!Array.isArray(value)||value.length>max)throw Error("Direct messages could not be verified.");
 return value.map(parse);
}
export function dmMessageBody(raw:string){
 const body=raw.trim();
 if(!body||Array.from(body).length>DIRECT_MESSAGE_MAX)throw Error("Enter up to 2,000 characters.");
 return body;
}
function subMillisecond(value:string){
 const fraction=/T\d{2}:\d{2}:\d{2}\.(\d+)/.exec(value)?.[1]??"";
 return fraction.padEnd(6,"0").slice(3,6);
}
export function mergeDirectMessages(existing:DirectMessage[],next:DirectMessage[]){
 return [...new Map([...existing,...next].map(row=>[row.id,row])).values()].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||subMillisecond(a.created_at).localeCompare(subMillisecond(b.created_at))||(a.id<b.id?-1:a.id>b.id?1:0));
}
export function dmLinkParts(text:string){
 const parts=text.split(/(https?:\/\/[^\s<>"']+)/gi);
 return parts.map(part=>{
  try{
   const url=new URL(part);
   if((url.protocol==="http:"||url.protocol==="https:")&&!url.username&&!url.password)return {text:part,url:url.toString()};
  }catch{/* Plain text stays plain. */}
  return {text:part,url:null};
 });
}

export type DirectArchiveThread={id:string;last_message_at:string;message_count:number};
export function dmArchiveThread(row:unknown):DirectArchiveThread{
 if(!record(row)||Object.keys(row).some(key=>!["conversation_id","last_message_at","message_count"].includes(key))||!dmId(row.conversation_id)||!date(row.last_message_at)||typeof row.message_count!=="number"||!Number.isSafeInteger(row.message_count)||row.message_count<1)throw Error("Message archive could not be verified.");
 return {id:row.conversation_id,last_message_at:row.last_message_at,message_count:row.message_count};
}
export function dmArchiveMessage(row:unknown,owner:string,thread:string):DirectMessage{
 const message=dmMessage(row);
 if(!record(row)||Object.keys(row).some(key=>!["id","conversation_id","sender_id","body","created_at"].includes(key))||message.sender_id!==owner||message.conversation_id!==thread)throw Error("Message archive could not be verified.");
 return message;
}

export type DirectRequest={id:string;member:string;displayName:string;direction:"incoming"|"sent";createdAt:string};
export type DirectRequestEntry=DirectEntry|{kind:"available"|"incoming"|"sent"|"unavailable"|"declined"|"blocked";member:string};
export function dmRequestRow(row:unknown):DirectRequest{
 if(!record(row)||!dmId(row.request_id)||!dmId(row.member_id)||!text(row.display_name,160)||!date(row.created_at)||
  (row.direction!=="incoming"&&row.direction!=="sent"))throw Error("Message request could not be verified.");
 return {id:row.request_id,member:row.member_id,displayName:row.display_name,direction:row.direction,createdAt:row.created_at};
}
export function dmRequestEntry(value:unknown):DirectRequestEntry{
 if(!record(value)||!dmId(value.member_id))throw Error("Message request could not be verified.");
 if(value.kind==="direct"||value.kind==="legacy")return dmEntry(value);
 switch(value.kind){
 case "available":case "incoming":case "sent":case "unavailable":case "declined":case "blocked":
  if("conversation_id" in value)break;
  return {kind:value.kind,member:value.member_id};
 }
 throw Error("Message request could not be verified.");
}

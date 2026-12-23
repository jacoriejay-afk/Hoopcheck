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
export type DmRoleClass="player"|"fan"|"club"|"agent_scout"|"other";
const roleClasses:readonly string[]=["player","fan","club","agent_scout","other"];
export const dmRoleClass=(v:unknown):DmRoleClass=>typeof v==="string"&&roleClasses.includes(v)?v as DmRoleClass:"other";
const optText=(v:unknown,max:number):string|null=>typeof v==="string"&&v.length<=max?v:null;
const optBool=(v:unknown):boolean=>v===true;
const optCount=(v:unknown):number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?v:0;
export type DirectPeer={id:string;display_name:string;avatar_url:string|null;account_type:string|null;role_class:DmRoleClass;verified:boolean;team_label:string|null;is_club:boolean};
export function dmPeerFields(row:Record<string,unknown>):Pick<DirectPeer,"account_type"|"role_class"|"verified"|"team_label"|"is_club">{
 return {account_type:optText(row.account_type,80),role_class:dmRoleClass(row.role_class),verified:optBool(row.verified),team_label:optText(row.team_label,160),is_club:optBool(row.is_club)};
}
export type DirectThreadStatus="accepted"|"pending";
export type DirectThread={id:string;peer:DirectPeer;last_message_preview:string|null;last_message_at:string|null;last_message_sender_id:string|null;unread_count:number;can_send:boolean;status:DirectThreadStatus;pinned:boolean;pin_rank:number|null;muted:boolean;archived:boolean;last_message_kind?:DmMediaKind|null;last_message_duration_seconds?:number|null};
export type DirectMessage={id:string;conversation_id:string;sender_id:string;body:string;created_at:string;reply_to_id:string|null;check_count:number;checked_by_me:boolean;attachments?:DmMediaAttachment[]};
export type DmMediaKind="photo"|"video"|"voice";
export type DmMediaAttachment={id:string;kind:DmMediaKind;storage_path:string;rendition_path:string|null;duration_seconds:number|null;width:number|null;height:number|null;size_bytes:number};
const optPositive=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)&&v>0?v:null;
const optDuration=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v:null;
export function dmMediaAttachment(row:unknown):DmMediaAttachment{
 if(!record(row)||!dmId(row.id)||(row.kind!=="photo"&&row.kind!=="video"&&row.kind!=="voice")||!text(row.storage_path,600)||/^https?:\/\//i.test(row.storage_path)||typeof row.size_bytes!=="number"||!Number.isSafeInteger(row.size_bytes)||row.size_bytes<0)throw Error("Media attachment could not be verified.");
 return {id:row.id,kind:row.kind,storage_path:row.storage_path,rendition_path:text(row.rendition_path,600)&&!/^https?:\/\//i.test(row.rendition_path as string)?row.rendition_path as string:null,duration_seconds:optDuration(row.duration_seconds),width:optPositive(row.width),height:optPositive(row.height),size_bytes:row.size_bytes};
}
export type DmAttachment={id:string|null;kind:DmMediaKind;storage_path:string;rendition_path:string|null;duration_seconds:number|null;width:number|null;height:number|null;size_bytes:number|null;waveform:number[]|null};
const mediaKinds:readonly string[]=["photo","video","voice"];
const optMediaPath=(v:unknown):string|null=>typeof v==="string"&&v.length>0&&v.length<=600&&!v.includes("..")?v:null;
const optMediaNumber=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)&&v>0?v:null;
export function dmAttachment(value:unknown):DmAttachment|null{
 if(!record(value)||typeof value.kind!=="string"||!mediaKinds.includes(value.kind))return null;
 const storagePath=optMediaPath(value.storage_path);if(!storagePath)return null;
 const waveform=Array.isArray(value.waveform)?value.waveform.filter((n):n is number=>typeof n==="number"&&Number.isFinite(n)).slice(0,128):null;
 return {id:dmId(value.id)?value.id:dmId(value.attachment_id)?value.attachment_id:null,kind:value.kind as DmMediaKind,storage_path:storagePath,rendition_path:optMediaPath(value.rendition_path),duration_seconds:optDuration(value.duration_seconds),width:optMediaNumber(value.width),height:optMediaNumber(value.height),size_bytes:optMediaNumber(value.size_bytes),waveform:waveform&&waveform.length?waveform:null};
}
export function dmAttachments(value:unknown):DmAttachment[]{
 if(!Array.isArray(value))return [];
 return value.map(dmAttachment).filter((a):a is DmAttachment=>a!==null).slice(0,10);
}
/** Typed one-line label for a media last message (inbox previews). */
export function dmMediaPreviewLabel(kind:DmMediaKind,durationSeconds?:number|null):string{
 if(kind==="photo")return "Photo";
 if(kind==="video")return "Video";
 const total=typeof durationSeconds==="number"&&Number.isFinite(durationSeconds)?Math.max(0,Math.round(durationSeconds)):0;
 return "Voice message \u00b7 "+Math.floor(total/60)+":"+String(total%60).padStart(2,"0");
}
export type DirectCursor=Pick<DirectMessage,"id"|"created_at">;
export type DirectEntry={kind:"direct"|"legacy";id:string;member:string;status?:DirectThreadStatus;route?:"direct"|"request"};
export function dmEntry(value:unknown):DirectEntry{
 if(!record(value)||(value.kind!=="direct"&&value.kind!=="legacy")||!dmId(value.conversation_id)||!dmId(value.member_id))throw Error("Conversation could not be opened.");
 const entry:DirectEntry={kind:value.kind,id:value.conversation_id,member:value.member_id};
 if(value.status==="accepted"||value.status==="pending")entry.status=value.status;
 if(value.route==="direct"||value.route==="request")entry.route=value.route;
 return entry;
}
export function dmPeer(row:unknown):DirectPeer{
 if(!record(row)||!dmId(row.member_id)||!text(row.display_name,160)||(!text(row.avatar_url,2000)&&row.avatar_url!==null))throw Error("Member could not be verified.");
 return {id:row.member_id,display_name:row.display_name,avatar_url:row.avatar_url,...dmPeerFields(row)};
}
export function dmThread(row:unknown):DirectThread{
 if(!record(row)||!dmId(row.conversation_id)||!(row.last_message_at===null||date(row.last_message_at))||!(row.last_message_preview===null||text(row.last_message_preview,300))||typeof row.unread_count!=="number"||!Number.isSafeInteger(row.unread_count)||row.unread_count<0||typeof row.can_send!=="boolean")throw Error("Conversation could not be verified.");
 const thread:DirectThread={id:row.conversation_id,peer:dmPeer(row),last_message_preview:row.last_message_preview,last_message_at:row.last_message_at,last_message_sender_id:dmId(row.last_message_sender_id)?row.last_message_sender_id:null,unread_count:row.unread_count,can_send:row.can_send,status:row.status==="pending"?"pending":"accepted",pinned:optBool(row.pinned),pin_rank:typeof row.pin_rank==="number"&&Number.isSafeInteger(row.pin_rank)?row.pin_rank:null,muted:optBool(row.muted),archived:optBool(row.archived)};
 // Media preview fields are surfaced only when the inbox RPC sent them, so v1 payloads keep their exact shape.
 if("last_message_kind" in row||"last_message_duration_seconds" in row){thread.last_message_kind=typeof row.last_message_kind==="string"&&mediaKinds.includes(row.last_message_kind)?row.last_message_kind as DmMediaKind:null;thread.last_message_duration_seconds=optMediaNumber(row.last_message_duration_seconds);}
 return thread;
}
export function dmMessage(row:unknown):DirectMessage{
 if(!record(row)||!dmId(row.id)||!dmId(row.conversation_id)||!dmId(row.sender_id)||!text(row.body,DIRECT_MESSAGE_MAX*2)||Array.from(row.body).length>DIRECT_MESSAGE_MAX||(!row.body.trim()&&!(Array.isArray(row.attachments)&&row.attachments.length>0))||!date(row.created_at))throw Error("Message could not be verified.");
 const message:DirectMessage={id:row.id,conversation_id:row.conversation_id,sender_id:row.sender_id,body:row.body,created_at:row.created_at,reply_to_id:null,check_count:0,checked_by_me:false};
 // v1 server rows omit the perfection fields entirely; only surface them when the server sent them so v1 payloads keep their exact shape.
 if("reply_to_id" in row||"check_count" in row||"checked_by_me" in row){message.reply_to_id=dmId(row.reply_to_id)?row.reply_to_id:null;message.check_count=optCount(row.check_count);message.checked_by_me=optBool(row.checked_by_me);}
 else{delete (message as Partial<DirectMessage>).reply_to_id;delete (message as Partial<DirectMessage>).check_count;delete (message as Partial<DirectMessage>).checked_by_me;}
 // Media rows (WS9-A) carry attachments; v1 rows omit the field and keep their exact shape.
 if("attachments" in row){
  if(!Array.isArray(row.attachments)||row.attachments.length>10)throw Error("Message could not be verified.");
  if(row.attachments.length)message.attachments=row.attachments.map(dmMediaAttachment);
 }
 return message;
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

export type DirectDmRequest={id:string;peer:DirectPeer;first_message_at:string;last_message_at:string;message_count:number;preview:string|null};
export function dmRequest(row:unknown):DirectDmRequest{
 if(!record(row)||!dmId(row.conversation_id)||!(date(row.first_message_at))||!(date(row.last_message_at))||typeof row.message_count!=="number"||!Number.isSafeInteger(row.message_count)||row.message_count<0||!(row.preview===null||row.preview===undefined||text(row.preview,300)))throw Error("Message request could not be verified.");
 return {id:row.conversation_id,peer:dmPeer(row),first_message_at:row.first_message_at,last_message_at:row.last_message_at,message_count:row.message_count,preview:typeof row.preview==="string"?row.preview:null};
}
export type DmWhoCanMessage="everyone"|"following"|"verified"|"no_one";
export type DmPrivacy={who_can_message:DmWhoCanMessage;presence_visible:boolean;typing_visible:boolean;read_receipts:boolean};
export function dmPrivacy(value:unknown):DmPrivacy{
 if(!record(value))throw Error("Message settings could not be verified.");
 const who=value.who_can_message;
 if((who!=="everyone"&&who!=="following"&&who!=="verified"&&who!=="no_one")||typeof value.presence_visible!=="boolean"||typeof value.typing_visible!=="boolean"||typeof value.read_receipts!=="boolean")throw Error("Message settings could not be verified.");
 return {who_can_message:who,presence_visible:value.presence_visible,typing_visible:value.typing_visible,read_receipts:value.read_receipts};
}
export type DmPeerState={status:DirectThreadStatus;receipts_allowed:boolean;peer_read_through_at:string|null;peer_read_through_id:string|null;presence_allowed:boolean;peer_last_seen_at:string|null;typing_allowed:boolean;peer_role_class:DmRoleClass;peer_is_club:boolean};
export function dmPeerState(value:unknown):DmPeerState{
 if(!record(value)||(value.status!=="pending"&&value.status!=="accepted"))throw Error("Conversation state could not be verified.");
 return {status:value.status==="pending"?"pending":"accepted",receipts_allowed:optBool(value.receipts_allowed),peer_read_through_at:date(value.peer_read_through_at)?value.peer_read_through_at:null,peer_read_through_id:dmId(value.peer_read_through_id)?value.peer_read_through_id:null,presence_allowed:optBool(value.presence_allowed),peer_last_seen_at:date(value.peer_last_seen_at)?value.peer_last_seen_at:null,typing_allowed:optBool(value.typing_allowed),peer_role_class:dmRoleClass(value.peer_role_class),peer_is_club:optBool(value.peer_is_club)};
}
export type DmInboxCursor={section:number;pin_rank:number|null;last_message_at:string|null;id:string};
export function dmInboxCursorOf(thread:DirectThread):DmInboxCursor{
 return {section:thread.pinned?0:1,pin_rank:thread.pin_rank,last_message_at:thread.last_message_at,id:thread.id};
}

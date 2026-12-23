// Pure presentation logic for the DM-1 perfection surfaces (inbox + conversation).
import {dmMediaPreviewLabel,type DirectMessage,type DirectThread} from "./dm1-contract.ts";

export type DmBlock=
 |{type:"day";label:string;dayKey:string}
 |{type:"group";senderId:string;messages:DirectMessage[];lastId:string};

const FIVE_MINUTES=5*60*1000;
export function dmDayKey(value:string):string{
 const d=new Date(value);
 return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
export function dmDayLabel(value:string,now:Date=new Date()):string{
 const key=dmDayKey(value),today=dmDayKey(now.toISOString());
 const yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);
 if(key===today)return "Today";
 if(key===dmDayKey(yesterday.toISOString()))return "Yesterday";
 return new Date(value).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
}
/** Groups consecutive same-sender messages <5 minutes apart on the same day; day dividers split groups. */
export function groupMessages(messages:DirectMessage[],ownerId:string,now:Date=new Date()):DmBlock[]{
 void ownerId; // Grouping is sender-based; ownership only matters to the renderer.
 const blocks:DmBlock[]=[];
 let current:{type:"group";senderId:string;messages:DirectMessage[];lastId:string}|null=null;
 let lastDay="";
 for(const message of messages){
  const day=dmDayKey(message.created_at);
  if(day!==lastDay){blocks.push({type:"day",label:dmDayLabel(message.created_at,now),dayKey:day});current=null;lastDay=day;}
  const previous=current?.messages.at(-1);
  if(current&&previous&&current.senderId===message.sender_id&&Date.parse(message.created_at)-Date.parse(previous.created_at)<FIVE_MINUTES){
   current.messages.push(message);current.lastId=message.id;
  }else{
   current={type:"group",senderId:message.sender_id,messages:[message],lastId:message.id};
   blocks.push(current);
  }
 }
 return blocks;
}
function tuple(message:Pick<DirectMessage,"created_at"|"id">){return message.created_at+"\u0000"+message.id;}
/** Index of the first unread peer message at/after the leave-off cursor, or -1. */
export function unreadDividerIndex(messages:DirectMessage[],lastReadThrough:{created_at:string;id:string}|null,ownerId?:string):number{
 if(!lastReadThrough)return messages.findIndex(message=>!ownerId||message.sender_id!==ownerId);
 const cursor=lastReadThrough.created_at+"\u0000"+lastReadThrough.id;
 for(let i=0;i<messages.length;i++){
  const message=messages[i];
  if(ownerId&&message.sender_id===ownerId)continue;
  if(tuple(message)>cursor)return i;
 }
 return -1;
}
export type DmDelivery="sent"|"delivered"|"read";
/**
 * 'sent' = not yet confirmed by the server (pending/outbox).
 * 'delivered' = server-confirmed baseline (conversation accepted / peer activity exists).
 * 'read' = peer read-through covers the message AND receipts are allowed.
 * Callers pass peerReadThrough=null when receipts are off, so 'read' can never leak.
 */
export function deliveryState(myLastMessage:DirectMessage|null,peerReadThrough:{created_at:string;id:string}|null,opts?:{confirmed?:boolean;receiptsAllowed?:boolean}):DmDelivery|null{
 if(!myLastMessage)return null;
 if(!opts?.confirmed)return "sent";
 if(opts?.receiptsAllowed!==false&&peerReadThrough&&tuple(peerReadThrough)>=tuple(myLastMessage))return "read";
 return "delivered";
}
/** One-line typed preview; own last message gets the "You:" prefix and, when known, the delivery word. */
export function previewLabel(thread:DirectThread,ownerId?:string,delivery?:DmDelivery|null):string{
 // Typed media labels win over any raw preview text when the inbox RPC exposed the kind.
 const media=thread.last_message_kind?dmMediaPreviewLabel(thread.last_message_kind,thread.last_message_duration_seconds):null;
 const base=(media??(thread.last_message_preview??"").replace(/\s+/g," ").trim())||"No messages yet";
 if(ownerId&&thread.last_message_sender_id===ownerId){
  const word=delivery==="read"?"Read":delivery==="delivered"?"Delivered":delivery==="sent"?"Sent":null;
  return "You: "+base+(word?" · "+word:"");
 }
 return base;
}
/**
 * No-reshuffle rule: existing rows keep their positions and update fields in
 * place; brand-new rows are appended in server order at their section
 * boundary (pinned section end for pinned rows, list end otherwise).
 */
export function mergeInboxStable(previous:DirectThread[],next:DirectThread[]):DirectThread[]{
 const nextById=new Map(next.map(row=>[row.id,row]));
 const previousIds=new Set(previous.map(row=>row.id));
 const merged=previous.map(row=>nextById.get(row.id)??row);
 const fresh=next.filter(row=>!previousIds.has(row.id));
 const freshPinned=fresh.filter(row=>row.pinned),freshRest=fresh.filter(row=>!row.pinned);
 if(!freshPinned.length)return [...merged,...freshRest];
 const lastPinnedIndex=merged.reduce((acc,row,index)=>row.pinned?index:acc,-1);
 const at=lastPinnedIndex+1;
 return [...merged.slice(0,at),...freshPinned,...merged.slice(at),...freshRest];
}
/** Mount/remount shows plain server order. */
export function applyOnNextVisit(rows:DirectThread[]):DirectThread[]{return [...rows];}

/** FlashList v2 renders chronologically, starting at the bottom. Positive distance = earlier history. */
export function readingEarlierMessages(contentHeight:number,viewportHeight:number,offsetY:number):boolean{
 return Math.max(0,contentHeight-viewportHeight-offsetY)>240;
}

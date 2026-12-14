import type { ContactMessage } from "./hoopChatHistory.ts";
export type InboxFilter="all"|"unread"|"requests"|"groups";
export function inboxView(status:string, filter:InboxFilter, count?:number){
  if(filter==="groups")return false;
  if(filter==="requests")return status==="pending";
  if(filter==="unread")return status==="accepted"&&typeof count==="number"&&count>0;
  return status==="accepted"||status==="pending";
}
export function transcriptLayout(history:readonly ContactMessage[],viewer:string,count:number|undefined,language:string){
  const keyFormat=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit"});
  const labelFormat=new Intl.DateTimeFormat(language,{year:"numeric",month:"long",day:"numeric"});
  const dates=history.map(item=>{
    const at=Date.parse(item.created_at);
    return {at,key:Number.isFinite(at)?keyFormat.format(at):""};
  });
  let left=typeof count==="number"&&Number.isInteger(count)&&count>0&&count<100?count:0; // Server badges can saturate at 100; do not invent a read cursor.
  let boundary=-1;
  for(let i=history.length-1;i>=0&&left>0;i--){
    if(history[i].sender_id!==viewer&&--left===0)boundary=i;
  }
  const adjacent=(from:number,to:number)=>Boolean(dates[from]?.key&&dates[from]?.key===dates[to]?.key
    &&history[from]?.sender_id===history[to]?.sender_id&&Math.abs(dates[to].at-dates[from].at)<=5*60_000);
  return history.map((item,index)=>({
    item,
    dayLabel:dates[index].key&&dates[index].key!==dates[index-1]?.key?labelFormat.format(dates[index].at):null,
    unreadStart:index===boundary,
    groupStart:index===boundary||!adjacent(index-1,index),
    groupEnd:index+1===boundary||!adjacent(index,index+1),
  }));
}

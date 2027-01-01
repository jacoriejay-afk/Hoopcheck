import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
// Shared durable-export API contract for native Privacy Center.
// The server authenticates the owner and never accepts an owner UUID.
export const durableExportEnabled=process.env.EXPO_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED==="true";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states=["queued","ready","failed","cancelled","expired"] as const;
type State=typeof states[number];
const basicDmScope="owned-records-v7-basic-dm" as const;
const scopes=["owned-records-v1","owned-records-v2-attendance","owned-records-v3-group-chat","owned-records-v4-chat-attachments","owned-records-v5-comment-checks","owned-records-v6-premium-badges",basicDmScope] as const;
export const COMMENT_MEDIA_EXPORT_SCOPE="owned-records-v9-comment-media" as const;
export const PRIVATE_CHAT_EXPORT_SCOPE="owned-records-v10-private-chat" as const;
export const ACCOUNT_EXPORT_SCOPE_HEADER="x-hoopcheck-export-scope";
export type ExportScope=typeof scopes[number]|typeof COMMENT_MEDIA_EXPORT_SCOPE|typeof PRIVATE_CHAT_EXPORT_SCOPE;
export type ExportAction="request"|"status"|"cancel"|"download";
export type ExportJob={id:string;scope:ExportScope;complete:false;state:State;row_count:number;expires_at:string|null};
type Page={id:string;scope:ExportScope;complete:false;row_count:number;expires_at:string;rows:{ordinal:number;section:string;data:Record<string,unknown>}[];next_after:number|null};
export type ExportResult={kind:"job";value:ExportJob}|{kind:"page";value:Page};
function object(x:unknown):x is Record<string,unknown>{return !!x&&typeof x==="object"&&!Array.isArray(x);}
function knownScope(value:unknown,commentMediaV9:boolean,privateChatV10:boolean):value is ExportScope {
 return scopes.some(scope=>scope===value)||(commentMediaV9&&value===COMMENT_MEDIA_EXPORT_SCOPE)||(privateChatV10&&value===PRIVATE_CHAT_EXPORT_SCOPE);
}
function validCommentMediaRecord(value: Record<string,unknown>){
 return Object.keys(value).length===4&&typeof value.post_id==="string"&&uuid.test(value.post_id)&&
  typeof value.comment_id==="string"&&uuid.test(value.comment_id)&&typeof value.attachment_id==="string"&&uuid.test(value.attachment_id)&&
  ["image/jpeg","image/png","image/gif"].some(type=>value.media_type===type);
}
export function validateExportResponse(value:unknown,action:ExportAction,job:string,after:number,now=Date.now(),commentMediaV9=false,privateChatV10=false):ExportResult{
 if(!["request","status","cancel","download"].includes(action)||!uuid.test(job)||!Number.isSafeInteger(after)||after<0||(action!=="download"&&after!==0)||!Number.isFinite(now))throw Error("Invalid export response context.");
 if(!object(value)||typeof value.id!=="string"||!uuid.test(value.id)||(action!=="request"&&value.id!==job)||!knownScope(value.scope,commentMediaV9,privateChatV10)||value.complete!==false||typeof value.row_count!=="number"||!Number.isSafeInteger(value.row_count)||value.row_count<0||value.row_count>1000000)throw Error("Export response unavailable.");
 if((commentMediaV9&&privateChatV10)||(privateChatV10&&value.scope!==PRIVATE_CHAT_EXPORT_SCOPE&&value.scope!=="owned-records-v5-comment-checks"))throw Error("Export response unavailable.");
 const common={id:value.id,scope:value.scope,complete:false as const,row_count:value.row_count};
 if(action!=="download"){
  if(typeof value.state!=="string"||!states.includes(value.state as State)||!(value.expires_at===null||typeof value.expires_at==="string"&&Number.isFinite(Date.parse(value.expires_at))))throw Error("Export response unavailable.");
  return {kind:"job",value:{...common,state:value.state as State,expires_at:value.expires_at}};
 }
 if(typeof value.expires_at!=="string"||!Number.isFinite(Date.parse(value.expires_at))||Date.parse(value.expires_at)<=now||after>value.row_count||!Array.isArray(value.rows)||value.rows.length!==Math.min(50,value.row_count-after))throw Error("Export page unavailable.");
 const rows=value.rows.map((row,i)=>{
  if(!object(row)||row.ordinal!==after+i+1||typeof row.section!=="string"||!object(row.data))throw Error("Export page unavailable.");
  const v10NamedSection=row.section==="account_scope_v10_receipt"||row.section==="volume01_rewards";
  if(v10NamedSection?common.scope!==PRIVATE_CHAT_EXPORT_SCOPE:!/^[a-z_]{1,64}$/.test(row.section))throw Error("Export page unavailable.");
  if(row.section==="own_comment_attachments"&&
   (common.scope!==COMMENT_MEDIA_EXPORT_SCOPE||!validCommentMediaRecord(row.data)))throw Error("Export page unavailable.");
  if(row.section.startsWith("basic_dm_")){
   const data=row.data;
   if(common.scope!==basicDmScope&&common.scope!==PRIVATE_CHAT_EXPORT_SCOPE)throw Error("Export page unavailable.");
   if(row.section==="basic_dm_attachment_metadata"&&common.scope===PRIVATE_CHAT_EXPORT_SCOPE){
    const dimensions=Object.hasOwn(data,"width")&&Object.hasOwn(data,"height");
    const dimension=(n:unknown)=>n===null||(typeof n==="number"&&Number.isSafeInteger(n)&&n>0&&n<=2147483647);
    if(Object.keys(data).length!==(dimensions?7:5)||(dimensions&&(!dimension(data.width)||!dimension(data.height)))||typeof data.message_id!=="string"||!uuid.test(data.message_id)||
     !["photo","video","voice"].includes(String(data.kind))||typeof data.bytes!=="number"||!Number.isSafeInteger(data.bytes)||data.bytes<1||data.bytes>104857600||
     !(data.duration_seconds===null||typeof data.duration_seconds==="number"&&Number.isFinite(data.duration_seconds)&&data.duration_seconds>=0)||
     typeof data.created_at!=="string"||!Number.isFinite(Date.parse(data.created_at)))throw Error("Export page unavailable.");
    return {ordinal:after+i+1,section:row.section,data};
   }
   if(row.section!=="basic_dm_sent_messages"||Object.keys(data).length!==3
    ||!Object.hasOwn(data,"id")||!Object.hasOwn(data,"body")||!Object.hasOwn(data,"created_at")
    ||typeof data.id!=="string"||!uuid.test(data.id)
    ||typeof data.body!=="string"||(common.scope===basicDmScope&&!data.body.trim())||data.body.length>4000||[...data.body].length>2000
    ||typeof data.created_at!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(data.created_at)
    ||!Number.isFinite(Date.parse(data.created_at)))throw Error("Export page unavailable.");
   return {ordinal:after+i+1,section:row.section,data:{id:data.id,body:data.body,created_at:data.created_at}};
  }
  return {ordinal:after+i+1,section:row.section,data:row.data};
 });
 const next=after+rows.length<value.row_count?after+rows.length:null;
 if(value.next_after!==next)throw Error("Export page unavailable.");
 return {kind:"page",value:{...common,expires_at:value.expires_at,rows,next_after:next}};
}
export async function requestDurableExport(origin:string,token:string,action:ExportAction,job:string,after:number,signal:AbortSignal,request:NativeJsonFetch=fetch,commentMediaV9=false,privateChatV10=false):Promise<ExportResult>{
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||!/^\S{1,16384}$/.test(token)||!["request","status","cancel","download"].includes(action)||!uuid.test(job)||!Number.isSafeInteger(after)||after<0||(action!=="download"&&after!==0)||signal.aborted)throw Error("Invalid export request.");
 if(commentMediaV9&&privateChatV10)throw Error("Invalid export scope.");
 url.pathname="/api/account/export-job";
 const response=await request(url.toString(),{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,...(privateChatV10?{[ACCOUNT_EXPORT_SCOPE_HEADER]:PRIVATE_CHAT_EXPORT_SCOPE}:commentMediaV9?{[ACCOUNT_EXPORT_SCOPE_HEADER]:COMMENT_MEDIA_EXPORT_SCOPE}:{})},body:JSON.stringify({action,job,after}),redirect:"error",cache:"no-store",signal});
 if(signal.aborted||!response.ok||response.redirected||(response.url&&response.url!==url.toString()))throw Error("Export unavailable.");
 const value:unknown=await response.json();
 if(signal.aborted)throw Error("Export unavailable.");
 return validateExportResponse(value,action,job,after,Date.now(),commentMediaV9,privateChatV10);
}

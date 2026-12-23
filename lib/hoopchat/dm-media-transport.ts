// Shared exact media send contract. No provider operations; a thrown PUT is uncertain, never replayed.
export const DM_MEDIA_MAX_BYTES=104857600;
export const DM_MEDIA_MIME:Readonly<Record<string,readonly string[]>>={
 photo:["image/jpeg","image/png","image/webp"],
 video:["video/mp4","video/webm","video/quicktime"],
 voice:["audio/mpeg","audio/mp4","audio/aac","audio/ogg","audio/webm"],
};
const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function checkedDmBytes(size:unknown,expected:unknown,kind:string,mime:string):number{
 if(typeof size!=="number"||!Number.isSafeInteger(size)||size<1||size>DM_MEDIA_MAX_BYTES||size!==expected||!DM_MEDIA_MIME[kind]?.includes(mime))throw Error("Media changed or exceeds the supported 100 MB limit.");
 return size;
}
function privatePath(value:unknown):string{
 if(typeof value!=="string"||value.length>600||!value||value.includes("..")||!/^([0-9a-f-]{36}\/){3}[a-z0-9_.-]+$/i.test(value)||!value.split("/").slice(0,3).every(part=>id.test(part)))throw Error("Media is unavailable.");
 return value;
}
export function dmMediaGrant(value:unknown):{storage_path:string;rendition_path:string|null}{
 if(!Array.isArray(value)||value.length!==1||!value[0]||typeof value[0]!=="object"||Array.isArray(value[0]))throw Error("Media is unavailable.");
 const row=value[0] as Record<string,unknown>,storage_path=privatePath(row.storage_path);
 const rendition_path=row.rendition_path===null?null:privatePath(row.rendition_path);
 if(rendition_path!==null&&(rendition_path===storage_path||rendition_path.split("/").slice(0,3).join("/")!==storage_path.split("/").slice(0,3).join("/")))throw Error("Media is unavailable.");
 return {storage_path,rendition_path};
}
export function dmMediaSendArguments(thread:string,owner:string,message:string,body:string,attachments:readonly Record<string,unknown>[],reply:string|null=null){
 if(!id.test(thread)||!id.test(owner)||!id.test(message)||reply!==null&&!id.test(reply)||Array.from(body.trim()).length>2000||attachments.length<1||attachments.length>10)throw Error("Invalid media message.");
 const ids=new Set<string>();
 for(const a of attachments){
  if(typeof a.id!=="string"||!id.test(a.id)||ids.has(a.id)||typeof a.kind!=="string"||!DM_MEDIA_MIME[a.kind]||typeof a.size_bytes!=="number"||!Number.isSafeInteger(a.size_bytes)||a.size_bytes<1||a.size_bytes>DM_MEDIA_MAX_BYTES)throw Error("Invalid attachment.");
  if(a.duration_seconds!==null&&(typeof a.duration_seconds!=="number"||!Number.isFinite(a.duration_seconds)||a.duration_seconds<0||a.kind==="voice"&&a.duration_seconds>300))throw Error("Invalid media duration.");
  for(const dimension of [a.width,a.height])if(dimension!==null&&(typeof dimension!=="number"||!Number.isSafeInteger(dimension)||dimension<1))throw Error("Invalid media dimensions.");
  if(a.kind==="photo"&&a.rendition_path!==null&&(typeof a.width!=="number"||typeof a.height!=="number"||Math.max(a.width,a.height)>2048))throw Error("Invalid photo rendition.");
  ids.add(a.id);
  const scope=thread+"/"+owner+"/"+a.id+"/",path=privatePath(a.storage_path),rendition=a.rendition_path===null?null:privatePath(a.rendition_path);
  if(!path.startsWith(scope)||rendition!==null&&(!rendition.startsWith(scope)||rendition===path))throw Error("Invalid attachment.");
 }
 return {p_conversation_id:thread,p_message_id:message,p_body:body.trim(),p_reply_to_id:reply,p_attachments:attachments};
}
export class DmMediaUploadUnconfirmed extends Error {
 constructor(){super("Media upload could not be confirmed. Do not upload this draft again.");this.name="DmMediaUploadUnconfirmed";}
}
// In-memory one-operation receipts: exact accepted objects are not uploaded again.
// Unknown PUT response cannot be inferred from Storage conflict; it stays held.
export function createDmUploadLedger(){
 const state=new Map<string,"attempted"|"confirmed">();
 return {
   async upload(path:string,send:()=>Promise<void>){
    if(state.get(path)==="confirmed")return;
    if(state.has(path))throw new DmMediaUploadUnconfirmed();
    state.set(path,"attempted");
    try{await send();}catch{throw new DmMediaUploadUnconfirmed();}
    state.set(path,"confirmed");
   },
   uncertain(){return [...state.values()].includes("attempted");},
 };
}

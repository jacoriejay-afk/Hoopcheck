import {attachmentStoragePath,validateAttachment,type AttachmentDescriptor} from "../apps/mobile/src/native/hoopChatAttachments.ts";
import type {ContactMessage} from "../apps/mobile/src/native/hoopChatHistory.ts";

export type ChatWebMedia = AttachmentDescriptor & {path:string};
export function approvedChatWebMedia(thread:string,row:ContactMessage):ChatWebMedia|null{
  if(row.request_id!==thread||row.moderation_status!=="approved")return null;
  try{
    const details=validateAttachment({mime:row.attachment_mime,sizeBytes:row.attachment_size_bytes,durationMs:row.attachment_duration_ms});
    const path=attachmentStoragePath(thread,row.id,details.mime);
    return row.attachment_kind===details.kind&&row.attachment_path===path?{...details,path}:null;
  }catch{return null;}
}

export async function downloadChatWebMedia(settings:{
  origin:string;publicKey:string;token:string;media:ChatWebMedia;signal:AbortSignal;
  fetcher?:typeof fetch;
}){
  const origin=new URL(settings.origin);
  const {signal,media,token}=settings;
  // Accept only the configured HTTPS Supabase origin and an object key produced by the
  // scoped message descriptor. Never put an access token in an attachment URL.
  if(origin.protocol!=="https:"||origin.username||origin.password||signal.aborted||
      !/^[-\w]{36}\/[-\w]{36}\.(jpe?g|png|webp|pdf|m4a|aac|mp3)$/i.test(media.path)||
      !token||/\s/.test(token)||!Number.isSafeInteger(media.sizeBytes)||media.sizeBytes<1||
      media.sizeBytes>26_214_400)throw Error("Attachment unavailable.");
  const response=await (settings.fetcher??fetch)(new URL("/storage/v1/object/hoopchat-attachments/"+media.path,origin),{
    method:"GET",headers:{apikey:settings.publicKey,Authorization:"Bearer "+token},
    credentials:"omit",redirect:"error",cache:"no-store",signal,
  });
  if(!response.ok||signal.aborted||
    response.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase()!==media.mime||
    !response.body)throw Error("Attachment unavailable.");
  const reader=response.body.getReader();
  const bytes=new Uint8Array(media.sizeBytes);
  let offset=0,completed=false;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(signal.aborted)throw Error("Attachment unavailable.");
      if(done)break;
      if(value.length>bytes.length-offset)throw Error("Attachment metadata did not match.");
      bytes.set(value,offset);offset+=value.length;
    }
    if(offset!==bytes.length)throw Error("Attachment metadata did not match.");
    completed=true;
    return new Blob([bytes],{type:media.mime});
  }finally{
    if(!completed)await reader.cancel().catch(()=>undefined);
    reader.releaseLock();
  }
}

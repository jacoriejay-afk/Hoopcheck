"use client";
import {useEffect,useRef,useState} from "react";
import {supabase,supabaseUrl,supabaseKey} from "../lib/supabase";
import {prepareAttachmentMessage,sendWebAttachmentMessage,validateAttachment,type OutgoingAttachmentMessage} from "../apps/mobile/src/native/hoopChatAttachments";
import {withHoopChatDeadline} from "../apps/mobile/src/native/hoopChatLoad";

type Draft={file:File;row:OutgoingAttachmentMessage};
export function HoopChatWebUpload({owner,thread,peer,disabled,onSent}:{owner:string;thread:string;peer:string;disabled:boolean;onSent:()=>void}){
 const [draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const request=useRef<AbortController|null>(null),revision=useRef(0);
 useEffect(()=>{
  function clear(){revision.current++;request.current?.abort();request.current=null;}
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||session?.user.id!==owner){clear();setDraft(null);setBusy(false);setMessage("");}
  });
  return ()=>{subscription.unsubscribe();clear();};
 },[owner,thread,peer]);
 if(process.env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED!=="true"||process.env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_WEB_UPLOAD_ENABLED!=="true")return null;
 function choose(file:File|undefined){
  if(request.current||disabled||draft||!file)return;
  setMessage("");
  try{
   const descriptor=validateAttachment({mime:file.type,sizeBytes:file.size});
   if(descriptor.kind!=="image"&&descriptor.kind!=="file")throw Error("Choose a photo or PDF.");
   const row=prepareAttachmentMessage({requestId:thread,senderId:owner,descriptor,createId:()=>crypto.randomUUID()});
   setDraft({file,row});
  }catch{setMessage("Choose a JPG, PNG, WebP or PDF up to 25 MB.");}
 }
 async function send(){
  if(!draft||request.current||disabled)return;
  const selected=draft,controller=new AbortController(),rev=++revision.current;
  request.current=controller;setBusy(true);setMessage("");
  try{
   await withHoopChatDeadline(async signal=>{
    const session=await supabase.auth.getSession(),token=session.data.session?.access_token;
    const active=()=>!signal.aborted&&revision.current===rev;
    if(!active()||session.error||!token||session.data.session?.user.id!==owner)throw Error("Session changed.");
    const {data:{user},error}=await supabase.auth.getUser(token);
    const latest=await supabase.auth.getSession();
    if(!active()||error||user?.id!==owner||latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token)throw Error("Session changed.");
    const header="Bearer "+token;
    const blocked=await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",owner).eq("blocked_id",peer).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
    if(!active()||blocked.error||blocked.data)throw Error("Conversation unavailable.");
    const origin=new URL(supabaseUrl);
    if(origin.protocol!=="https:"||origin.username||origin.password)throw Error("Attachment unavailable.");
    await sendWebAttachmentMessage(supabase,selected.row,{upload:async(path,mime)=>{
     if(!active()||path!==selected.row.attachment_path||mime!==selected.file.type.toLowerCase())throw Error("Attachment unavailable.");
     const response=await fetch(new URL("/storage/v1/object/hoopchat-attachments/"+path,origin),{
      method:"POST",headers:{apikey:supabaseKey,Authorization:header,"Content-Type":mime,"x-upsert":"false"},
      body:selected.file,credentials:"omit",redirect:"error",cache:"no-store",signal,
     });
     if(!response.ok||!active())throw Error("Attachment unavailable.");
    }},signal,header);
   },45000,controller);
   if(revision.current!==rev)return;
   setDraft(null);setMessage("Attachment submitted for moderation.");onSent();
  }catch{if(revision.current===rev)setMessage("Attachment delivery could not be confirmed. Retry the same attachment.");}
  finally{if(request.current===controller)request.current=null;if(revision.current===rev)setBusy(false);}
 }
 return <div className="hc-courtside-attachment">
  {!draft?<label>Attach photo or PDF <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={disabled||busy} onChange={event=>{choose(event.target.files?.[0]);event.target.value="";}}/></label>:<>
   <p>{draft.row.attachment_kind==="image"?"Photo selected":"PDF selected"} · {Math.ceil(draft.file.size/1024)} KB</p>
   <button type="button" disabled={disabled||busy} onClick={()=>void send()}>{busy?"Submitting…":"Submit attachment for review"}</button>
   <button type="button" disabled={busy} onClick={()=>{setDraft(null);setMessage("");}}>Discard selection</button>
  </>}
  {message?<p role="status">{message}</p>:null}
 </div>;
}

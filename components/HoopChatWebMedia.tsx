"use client";
import {useEffect,useRef,useState} from "react";
import {supabase,supabaseKey,supabaseUrl} from "../lib/supabase";
import {approvedChatWebMedia,downloadChatWebMedia,type ChatWebMedia} from "../lib/hoopchat-web-media";
import {attachmentLabel} from "../apps/mobile/src/native/hoopChatAttachments";
import type {ContactMessage} from "../apps/mobile/src/native/hoopChatHistory";
import {withHoopChatDeadline} from "../apps/mobile/src/native/hoopChatLoad";

export function HoopChatWebMedia({thread,row,userId}:{thread:string;row:ContactMessage;userId:string}){
  const descriptor=approvedChatWebMedia(thread,row);
  if(descriptor)return <ApprovedMedia key={userId+":"+descriptor.path+":"+descriptor.mime+":"+descriptor.sizeBytes} descriptor={descriptor} userId={userId}/>;
  const label=attachmentLabel(row,userId);
  return label?<p>{label}</p>:null;
}

function ApprovedMedia({descriptor,userId}:{descriptor:ChatWebMedia;userId:string}){
  const [view,setView]=useState<{state:"idle"|"loading"|"error"}|{state:"ready";url:string}>({state:"idle"});
  const request=useRef<AbortController|null>(null);
  const ownedUrl=useRef<string|null>(null);
  const lock=useRef(0);
  const label=descriptor.kind==="image"?"Photo attachment":descriptor.kind==="voice"?"Voice message":"PDF attachment";
  useEffect(()=>{
    function clear(){
      lock.current++;
      request.current?.abort();
      request.current=null;
      if(ownedUrl.current){URL.revokeObjectURL(ownedUrl.current);ownedUrl.current=null;}
    }
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||session?.user.id!==userId){clear();setView({state:"idle"});}
    });
    return ()=>{subscription.unsubscribe();clear();};
  },[userId]);
  async function load(){
    if(request.current)return;
    const controller=new AbortController();
    request.current=controller;
    const revision=++lock.current;
    setView({state:"loading"});
    try{
      const blob=await withHoopChatDeadline(async signal=>{
        const first=await supabase.auth.getSession();
        const token=first.data.session?.access_token;
        if(signal.aborted||first.error||first.data.session?.user.id!==userId||!token)throw Error("Attachment unavailable.");
        const verified=await supabase.auth.getUser(token);
        const current=await supabase.auth.getSession();
        if(signal.aborted||verified.error||verified.data.user?.id!==userId||current.error||current.data.session?.user.id!==userId||current.data.session.access_token!==token)throw Error("Attachment unavailable.");
        const result=await downloadChatWebMedia({origin:supabaseUrl,publicKey:supabaseKey,token,media:descriptor,signal});
        const after=await supabase.auth.getSession();
        if(signal.aborted||after.error||after.data.session?.user.id!==userId||after.data.session.access_token!==token)throw Error("Attachment unavailable.");
        return result;
      },12000,controller);
      if(revision!==lock.current)return;
      ownedUrl.current=URL.createObjectURL(blob);
      setView({state:"ready",url:ownedUrl.current});
    }catch{
      if(revision===lock.current)setView({state:"error"});
    }finally{
      if(request.current===controller)request.current=null;
    }
  }
  return <div className="hc-courtside-attachment">
    {view.state==="ready"?(
      descriptor.kind==="image"?
        // eslint-disable-next-line @next/next/no-img-element -- private, local object URL must never be sent to a public optimizer
        <img src={view.url} alt={label}/>:
      descriptor.kind==="voice"?
        // A private voice message has no generated transcript.
        <audio controls preload="none" src={view.url} aria-label={label}/>:
        <a download="HoopChat-attachment.pdf" href={view.url}>Save PDF</a>
    ):<>
      <button type="button" disabled={view.state==="loading"} onClick={()=>void load()}>
        {view.state==="loading"?"Loading attachment…":view.state==="error"?"Retry attachment":"View "+label.toLowerCase()}
      </button>
      {view.state==="error"?<p role="status">Attachment could not be opened.</p>:null}
    </>}
  </div>;
}

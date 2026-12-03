"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { safeVerificationAttachment } from "../lib/native2/reviewer-attachment";

export default function VerificationVideoReview({requestId}:{requestId:string}) {
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const active=useRef(false),mounted=useRef(false),controller=useRef<AbortController|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();};},[]);
 async function download(){
  if(active.current||!mounted.current)return;
  active.current=true;setBusy(true);setMessage("");
  const abort=new AbortController();controller.current=abort;
  const timeout=setTimeout(()=>abort.abort(),15000);
  try {
   const initial=await supabase.auth.getSession();
   const session=initial.data.session;
   if(initial.error||!session?.access_token||abort.signal.aborted)throw Error("Session unavailable");
   const result=await fetch("/api/native2/verification-video-review",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({requestId}),cache:"no-store",redirect:"error",signal:abort.signal});
   if(!result.ok||abort.signal.aborted)throw Error("Evidence unavailable");
   const attachment=safeVerificationAttachment(await result.json(),process.env.NEXT_PUBLIC_SUPABASE_URL||"");
   if(!attachment)throw Error("Invalid private attachment");
   const after=await supabase.auth.getSession();
   if(after.error||after.data.session?.user.id!==session.user.id||after.data.session?.access_token!==session.access_token||abort.signal.aborted||!mounted.current)throw Error("Session changed");
   const link=document.createElement("a");
   link.href=attachment.url;link.download=attachment.name;link.rel="noopener noreferrer";link.referrerPolicy="no-referrer";
   document.body.appendChild(link);try{link.click();}finally{link.remove();}
   setMessage("Private video download requested. Treat the file as untrusted evidence.");
  }catch{if(mounted.current)setMessage("Video evidence is unavailable or your access changed.");}
  finally{clearTimeout(timeout);controller.current=null;active.current=false;if(mounted.current)setBusy(false);}
 }
 return <span><button type="button" className="btn" disabled={busy} onClick={()=>void download()}>{busy?"Checking access…":"Download private verification video"}</button>{message&&<span role="status"> {message}</span>}</span>;
}

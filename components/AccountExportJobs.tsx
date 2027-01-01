"use client";
import { useEffect,useRef,useState } from "react";
import { supabase } from "../lib/supabase";
import {loadExportMedia,downloadExportMediaToSink,type ExportMediaManifest,type ExportMediaItem} from "../apps/mobile/src/native/accountExportMedia";
const commentMediaV9=process.env.NEXT_PUBLIC_ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED==="true";
const privateChatV10=process.env.NEXT_PUBLIC_ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED==="true";
type ExportMode="standard"|"private-chat";
const mediaEnabled=process.env.NEXT_PUBLIC_ACCOUNT_EXPORT_MEDIA_ENABLED==="true";

import {commentOriginalFilename,downloadCommentOriginal,loadCommentOriginals,type CommentOriginal,type CommentOriginals} from "../apps/mobile/src/native/accountExportCommentMedia";
import {COMMENT_MEDIA_EXPORT_SCOPE,PRIVATE_CHAT_EXPORT_SCOPE,requestDurableExport,type ExportJob,type ExportAction} from "../apps/mobile/src/native/accountExport";
type Job=ExportJob;
type Action=ExportAction;
export default function AccountExportJobs({uid}:{uid:string}){
 const [selectedMode,setSelectedMode]=useState<ExportMode|null>(null);
 const selectedModeRef=useRef<ExportMode|null>(null);
 const [job,setJob]=useState<Job|null>(null),[after,setAfter]=useState<number|null>(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [media,setMedia]=useState<ExportMediaManifest|null>(null),[transfer,setTransfer]=useState<number|null>(null);
 const [commentOriginals,setCommentOriginals]=useState<{value:CommentOriginals;page:number}|null>(null);
 const current=useRef<AbortController|null>(null),active=useRef(true),key=useRef<string|null>(null);
 useEffect(()=>{
  active.current=true;
  const sub=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||session?.user.id!==uid){active.current=false;current.current?.abort();key.current=null;selectedModeRef.current=null;setSelectedMode(null);setJob(null);setMedia(null);setCommentOriginals(null);setTransfer(null);setAfter(0);setMessage("");}
  });
  return()=>{active.current=false;current.current?.abort();sub.data.subscription.unsubscribe();};
 },[uid]);
 async function action(kind:Action,requestedMode:ExportMode=selectedModeRef.current??"standard"){
  if(!active.current||current.current)return;
  if((requestedMode==="private-chat"&&!privateChatV10)||(selectedModeRef.current!==null&&selectedModeRef.current!==requestedMode)||(selectedModeRef.current===null&&kind!=="request"))return;
  const id=job?.id??key.current??crypto.randomUUID();
  const cursor=kind==="download"?after:0;
  if(cursor===null||(kind==="download"&&(job?.state!=="ready"||!job.expires_at||Date.parse(job.expires_at)<=Date.now())))return;
  selectedModeRef.current=requestedMode;setSelectedMode(requestedMode);key.current=id;
  const c=new AbortController();current.current=c;setBusy(true);setMessage("");
  const timeout=setTimeout(()=>c.abort(),30000);
  try{
   const session=await supabase.auth.getSession();
   if(session.error||session.data.session?.user.id!==uid||!active.current||c.signal.aborted)throw Error("account");
   const token=session.data.session.access_token;
   const verify=async()=>{
    const verified=await supabase.auth.getUser(token),latest=await supabase.auth.getSession();
    if(verified.error||verified.data.user?.id!==uid||latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==token||!active.current||c.signal.aborted)throw Error("account");
   };
   await verify();
   const result=await requestDurableExport(window.location.origin,token,kind,id,cursor,c.signal,undefined,requestedMode==="standard"&&commentMediaV9,requestedMode==="private-chat");
   await verify();
   if(job&&(result.value.id!==job.id||result.value.scope!==job.scope))throw Error("Export scope changed.");
   if(result.kind==="page"){
    const value=result.value;
    if(Date.parse(value.expires_at)<=Date.now())throw Error("expired");
    const href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));
    try{const a=document.createElement("a");a.href=href;a.download="hoopcheck-export-"+id+"-after-"+cursor+".json";a.click();}
    finally{setTimeout(()=>URL.revokeObjectURL(href),1000);}
    setAfter(value.next_after);
    setMessage(value.next_after===null?"Last available page sent to your browser. Check Downloads to confirm it saved. This is not a complete legal data export.":"Page sent to your browser. Check Downloads before continuing.");
   }else{
    const value=result.value;
    setJob(value);key.current=value.id;
    if(value.state!=="ready"){setMedia(null);setCommentOriginals(null);}
    if(kind==="cancel")setAfter(0);
    setMessage(kind==="request"?"Export job located. Check its status before downloading.":"Export status updated.");
   }
  }catch{if(active.current)setMessage("Export action could not be confirmed. Refresh or retry with the same job.");}
  finally{clearTimeout(timeout);if(current.current===c){current.current=null;if(active.current)setBusy(false);}}
 }
 async function mediaAction(item?:ExportMediaItem,next=false){
  if(!mediaEnabled||!active.current||current.current||job?.scope===PRIVATE_CHAT_EXPORT_SCOPE||job?.state!=="ready"||!job.expires_at||Date.parse(job.expires_at)<=Date.now())return;
  const id=job.id,expiry=job.expires_at;
  const c=new AbortController();current.current=c;setBusy(true);setMessage("");
  const timer=setTimeout(()=>c.abort(),900000);
  try{
   const session=await supabase.auth.getSession();
   if(session.error||session.data.session?.user.id!==uid)throw Error("account");
   const token=session.data.session.access_token;
   const verify=async()=>{const user=await supabase.auth.getUser(token),latest=await supabase.auth.getSession();if(user.error||user.data.user?.id!==uid||latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==token||!active.current||c.signal.aborted||Date.parse(expiry)<=Date.now())throw Error("account");};
   await verify();
   if(item){
    const parts:BlobPart[]=[];setTransfer(0);
    await downloadExportMediaToSink(window.location.origin,token,id,item,c.signal,bytes=>{parts.push(bytes.buffer as ArrayBuffer);},verify,(done,total)=>setTransfer(Math.floor(done*100/total)));
    await verify();
    const href=URL.createObjectURL(new Blob(parts,{type:"application/octet-stream"}));parts.length=0;
    try{const a=document.createElement("a");a.href=href;a.download="hoopcheck-original-"+item.id+".bin";a.click();}finally{setTimeout(()=>URL.revokeObjectURL(href),1000);}
    setMessage("Approved original sent to your browser. Check Downloads to confirm it saved.");
   }else{
    const value=await loadExportMedia(window.location.origin,token,id,next?media?.next_after??null:null,c.signal);
    await verify();setMedia(value);
   }
  }catch{if(active.current){setMedia(null);setMessage("Media could not be verified. Refresh to retry.");}}
  finally{clearTimeout(timer);if(current.current===c){current.current=null;if(active.current){setBusy(false);setTransfer(null);}}}
 }
 async function commentOriginalAction(item?:CommentOriginal,next=false){
  if(!commentMediaV9||!active.current||current.current||document.visibilityState!=="visible"||
    job?.scope!==COMMENT_MEDIA_EXPORT_SCOPE||job.state!=="ready"||!job.expires_at||Date.parse(job.expires_at)<=Date.now())return;
  const page=next?(commentOriginals?.page??0)+1:1, after=next?commentOriginals?.value.next_after??null:null;
  if((next&&(!after||page>4))||(item&&!commentOriginals?.value.items.includes(item)))return;
  const id=job.id,expiry=job.expires_at,c=new AbortController();current.current=c;setBusy(true);setMessage("");
  const timeout=setTimeout(()=>c.abort(),30000);
  const hide=()=>{if(document.visibilityState!=="visible")c.abort();};
  document.addEventListener("visibilitychange",hide);
  try {
   const session=await supabase.auth.getSession();
   if(session.error||session.data.session?.user.id!==uid)throw Error("Account changed.");
   const token=session.data.session.access_token;
   const verify=async()=>{
    const identity=await supabase.auth.getUser(token),latest=await supabase.auth.getSession();
    if(identity.error||identity.data.user?.id!==uid||latest.error||latest.data.session?.user.id!==uid||
       latest.data.session.access_token!==token||!active.current||c.signal.aborted||Date.parse(expiry)<=Date.now())throw Error("Account changed.");
   };
   await verify();
   if(item){
    const bytes=await downloadCommentOriginal(window.location.origin,token,id,item,c.signal);
    await verify();
    const href=URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer],{type:item.media_type}));
    try{const anchor=document.createElement("a");anchor.href=href;anchor.download=commentOriginalFilename(item);anchor.click();}
    finally{setTimeout(()=>URL.revokeObjectURL(href),1000);}
    setMessage("Approved comment original sent to your browser. Check Downloads to confirm it saved.");
   }else{
    const value=await loadCommentOriginals(window.location.origin,token,id,after,c.signal);
    await verify();
    if(page===4&&value.next_after!==null)throw Error("Comment originals unavailable.");
    setCommentOriginals({value,page});
   }
  }catch{if(active.current){setCommentOriginals(null);setMessage("Comment originals could not be verified. Refresh to retry.");}}
  finally{
   clearTimeout(timeout);document.removeEventListener("visibilitychange",hide);
   if(current.current===c){current.current=null;if(active.current)setBusy(false);}
  }
 }
 return <section aria-label="Personal data export">
  <h2>Personal data export</h2>
  <p>Request and download an available copy of selected records. This pilot is not complete privacy-request fulfillment. Saved files may remain on your device.</p>
  {!job?<>
   {selectedMode!=="private-chat"&&<button className="btn" disabled={busy} onClick={()=>void action("request","standard")}>Request or resume export</button>}
   {privateChatV10&&selectedMode!=="standard"&&<><p>Includes your own private-chat text and attachment details, not original media. Existing exports must be finished or cancelled first.</p><button className="btn" disabled={busy} onClick={()=>void action("request","private-chat")}>{selectedMode==="private-chat"?"Retry private-chat export":"Request or resume private-chat export"}</button></>}
  </>:<>
   <p role="status">Status: {job.state} · {job.row_count} records</p>
   {selectedMode==="private-chat"&&<p>{job.scope===PRIVATE_CHAT_EXPORT_SCOPE?"Private-chat record export":"Existing legacy export; private-chat records are not included."}</p>}
   {job.expires_at&&<p>Download expires: {new Date(job.expires_at).toLocaleString()}</p>}
   <button className="btn" disabled={busy} onClick={()=>void action("status")}>Refresh export</button>
   {job.state==="ready"&&<><button className="btn" disabled={busy||after===null} onClick={()=>void action("download")}>Download {after===0?"first":"next"} page</button><button className="btn" disabled={busy} onClick={()=>setAfter(0)}>Restart download</button></>}
   {mediaEnabled&&job.scope!==PRIVATE_CHAT_EXPORT_SCOPE&&job.state==="ready"&&<section aria-label="Approved original media">
    <h3>Original media</h3><p>Only individually approved files are available. Other files may require review.</p>
    <button className="btn" disabled={busy} onClick={()=>void mediaAction()}>Refresh approved originals</button>
    {transfer!==null&&<><p role="status">Downloading approved original · {transfer}%</p><button className="btn" onClick={()=>current.current?.abort()}>Cancel download</button></>}
    {media&&<><p role="status">{media.state==="pending_inventory"?"Inventory not prepared":media.state==="review_required"?"The media inventory exceeded the reviewed limit. Request a privacy review for your media.":media.pending_count+" pending · "+media.denied_count+" not approved"}</p>
     {media.items.map(item=><button key={item.id} className="btn" disabled={busy} onClick={()=>void mediaAction(item)}>Download original {item.id.slice(0,8)} ({Math.ceil(item.bytes/1024)} KB)</button>)}
     {media.next_after&&<button className="btn" disabled={busy} onClick={()=>void mediaAction(undefined,true)}>Next media page</button>}
    </>}
   </section>}
   {commentMediaV9&&job.scope===COMMENT_MEDIA_EXPORT_SCOPE&&job.state==="ready"&&<section aria-label="Approved comment originals">
    <h3>Approved comment originals</h3><p>Pictures and GIFs from your own approved HoopFeed comments. This is not a complete export.</p>
    <button className="btn" disabled={busy} onClick={()=>void commentOriginalAction()}>Find my comment originals</button>
    {commentOriginals&&commentOriginals.value.items.length===0&&<p role="status">No approved comment originals in this export.</p>}
    {commentOriginals?.value.items.map(item=><button key={item.id} className="btn" disabled={busy} onClick={()=>void commentOriginalAction(item)}>Download comment original {item.id.slice(0,8)} ({Math.ceil(item.bytes/1024)} KB)</button>)}
    {commentOriginals?.value.next_after&&<button className="btn" disabled={busy} onClick={()=>void commentOriginalAction(undefined,true)}>Next comment originals page</button>}
   </section>}
   {["queued","ready"].includes(job.state)?<button className="btn" disabled={busy} onClick={()=>void action("cancel")}>Cancel export</button>:<button className="btn" disabled={busy} onClick={()=>{setJob(null);setMedia(null);setCommentOriginals(null);setAfter(0);key.current=null;selectedModeRef.current=null;setSelectedMode(null);}}>New export</button>}
  </>}
  {message&&<p role="status">{message}</p>}
 </section>;
}

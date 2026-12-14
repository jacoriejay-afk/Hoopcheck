"use client";

import {useEffect,useRef,useState} from "react";
import {downloadPrivateGroupMedia,listPrivateGroupMedia,privateGroupMediaLimit,uploadPrivateGroupMedia,type PrivateGroupMedia,type PrivateGroupMediaMime} from "../lib/hoopgroups/private-chat";
import {useLanguage} from "./LanguageProvider";
import {privateGroupMediaText} from "../lib/mobile-copy/private-group-media-copy";
import {supabase} from "../lib/supabase";

const type=(value:string):PrivateGroupMediaMime|null=>value==="image/jpeg"||value==="application/pdf"||value==="audio/mp4"?value:
 value==="audio/m4a"||value==="audio/x-m4a"?"audio/mp4":null;
const webFetch=(url:string,init:RequestInit)=>fetch(url,init);
export function PrivateGroupMediaWeb({owner,group,message,mine}:{owner:string;group:string;message:string;mine:boolean}){
 const {language}=useLanguage();const text=(key:Parameters<typeof privateGroupMediaText>[1])=>privateGroupMediaText(language,key);
 const [draft,setDraft]=useState<{file:File;mime:PrivateGroupMediaMime;id:string}|null>(null);
 const [asset,setAsset]=useState<PrivateGroupMedia|null>(null);
 const [source,setSource]=useState<string|null>(null);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const requestRef=useRef<AbortController|null>(null);
 const sourceRef=useRef<string|null>(null);
 useEffect(()=>{
  const release=()=>{requestRef.current?.abort();if(sourceRef.current){URL.revokeObjectURL(sourceRef.current);sourceRef.current=null;}setSource(null);};
  const visible=()=>{if(document.hidden)release();};
  document.addEventListener("visibilitychange",visible);
  return ()=>{document.removeEventListener("visibilitychange",visible);requestRef.current?.abort();if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);};
 },[]);
 async function task(run:(c:AbortSignal)=>Promise<void>){
  if(requestRef.current||document.hidden)return;
  const c=new AbortController();requestRef.current=c;setBusy(true);setNotice("");
  const timeout=setTimeout(()=>c.abort(),25000);
  try{await run(c.signal);}catch{if(requestRef.current===c)setNotice(text("retry"));}
  finally{clearTimeout(timeout);if(requestRef.current===c){requestRef.current=null;setBusy(false);}}
 }
 const refresh=()=>task(async signal=>{
  const next=await listPrivateGroupMedia(supabase,owner,group,message,signal);
  if(signal.aborted)return;
  if(asset?.id!==next?.id&&sourceRef.current){URL.revokeObjectURL(sourceRef.current);sourceRef.current=null;setSource(null);}
  setAsset(next);if(!next)setNotice(text("empty"));
 });
 const submit=()=>draft&&task(async signal=>{
  const bytes=await draft.file.arrayBuffer();
  await uploadPrivateGroupMedia(supabase,owner,group,message,draft.id,window.location.origin,bytes,draft.mime,signal,webFetch);
  if(!signal.aborted){setDraft(null);setNotice(text("pending"));}
 });
 const open=()=>asset&&task(async signal=>{
  const bytes=await downloadPrivateGroupMedia(supabase,owner,group,asset,window.location.origin,signal,webFetch);
  if(signal.aborted)return;
  if(sourceRef.current)URL.revokeObjectURL(sourceRef.current);
  sourceRef.current=URL.createObjectURL(new Blob([bytes],{type:asset.mime}));setSource(sourceRef.current);
 });
 return <section aria-label={text("attachments")} className="hc-private-group-card">
   <button type="button" disabled={busy} onClick={()=>void refresh()}>{text("check")}</button>
   {asset?<button type="button" disabled={busy} onClick={()=>void open()}>{text("open")}</button>:null}
   {source&&asset?.mime==="audio/mp4"?<audio controls preload="none" src={source} aria-label={text("play")}/>:null}
   {source&&asset&&asset.mime!=="audio/mp4"?<a href={source} download={asset.mime==="image/jpeg"?"attachment.jpg":"attachment.pdf"}>{text("save")}</a>:null}
   {mine&&!asset?<><label>{text("pick")}<input type="file" accept="image/jpeg,audio/mp4,audio/m4a,application/pdf" disabled={busy}
     onChange={event=>{
      const file=event.currentTarget.files?.[0],mime=file?type(file.type):null;
      if(!file||!mime||file.size<1||file.size>privateGroupMediaLimit){setDraft(null);setNotice(text("limit"));return;}
      setDraft({file,mime,id:crypto.randomUUID()});setNotice("");
     }}/></label>
    {draft?<button type="button" disabled={busy} onClick={()=>void submit()}>{text("submit")}</button>:null}</>:null}
   {notice?<p role="status">{notice}</p>:null}
 </section>;
}

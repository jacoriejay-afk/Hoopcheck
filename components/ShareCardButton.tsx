"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {sameAuthSessionToken} from "../lib/auth/mfa-core";
import {shareCardRequest,type ShareCardFormat,type ShareCardSubject} from "../lib/share-card";

type Preview={blob:Blob;url:string;owner:string;token:string;format:ShareCardFormat};
async function session(){
 const result=await supabase.auth.getSession();
 return !result.error?result.data.session:null;
}
function headers(token:string){return {Authorization:"Bearer "+token};}
function track(subject:ShareCardSubject,token:string,event:"sharecard_opened"|"sharecard_shared",target:null|"download"=null){
 void fetch(shareCardRequest(subject),{method:"POST",headers:{...headers(token),"Content-Type":"application/json"},body:JSON.stringify({event,target}),cache:"no-store",redirect:"error",keepalive:true}).catch(()=>{});
}

export default function ShareCardButton({kind,id}:{kind:ShareCardSubject["kind"];id:string}){
 const [available,setAvailable]=useState(false),[preview,setPreview]=useState<Preview|null>(null),[format,setFormat]=useState<ShareCardFormat>("portrait"),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const dialog=useRef<HTMLDialogElement>(null),opener=useRef<HTMLButtonElement>(null),request=useRef<AbortController|null>(null),tempUrl=useRef<string|null>(null),generation=useRef(0);
 const fileName="hoopcheck-"+(kind==="player"?"player":"club")+"-card.png";
 const dispose=useCallback(()=>{
  generation.current++;request.current?.abort();request.current=null;
  if(tempUrl.current)URL.revokeObjectURL(tempUrl.current);
  tempUrl.current=null;
 },[]);
 useEffect(()=>{
  let live=true;let check:AbortController|null=null;let owner:string|null|undefined;
  const update=async()=>{
   check?.abort();
   const c=new AbortController();check=c;
   try{
    const active=await session();
    if(!active||c.signal.aborted){if(live&&!c.signal.aborted)setAvailable(false);return;}
    const response=await fetch(shareCardRequest({kind,id},"portrait",true),{headers:headers(active.access_token),cache:"no-store",redirect:"error",signal:c.signal});
    const current=await session();
    if(live&&!c.signal.aborted)setAvailable(response.ok&&Boolean(current&&current.user.id===active.user.id&&sameAuthSessionToken(active.access_token,current.access_token)));
   }catch{if(live&&!c.signal.aborted)setAvailable(false);}
  };
  const {data}=supabase.auth.onAuthStateChange((event,current)=>{
   const next=current?.user.id??null;
   if(owner!==undefined&&owner===next&&event!=="SIGNED_OUT"&&event!=="USER_UPDATED")return;
   owner=next;
   dispose();dialog.current?.close();setPreview(null);setAvailable(false);
   queueMicrotask(()=>{if(live)void update();});
  });
  return ()=>{live=false;check?.abort();data.subscription.unsubscribe();dispose();};
 },[kind,id,dispose]);
 const close=()=>{dispose();setPreview(null);setLoading(false);setError("");opener.current?.focus();};
 async function load(next:ShareCardFormat,opened=false){
  dispose();const g=generation.current,c=new AbortController();request.current=c;
  setFormat(next);setPreview(null);setError("");setLoading(true);
  const timer=setTimeout(()=>c.abort(),17000);
  try{
   const active=await session();if(!active||g!==generation.current||c.signal.aborted)throw Error();
   const subject={kind,id};
   if(opened)track(subject,active.access_token,"sharecard_opened");
   const result=await fetch(shareCardRequest(subject,next),{headers:headers(active.access_token),cache:"no-store",redirect:"error",signal:c.signal});
   const length=Number(result.headers.get("content-length")??"0");
   if(!result.ok||result.headers.get("content-type")!=="image/png"||length<=0||length>2*1024*1024)throw Error();
   const blob=await result.blob(),current=await session();
   if(blob.size!==length||!current||current.user.id!==active.user.id||!sameAuthSessionToken(active.access_token,current.access_token)||c.signal.aborted||g!==generation.current)throw Error();
   const url=URL.createObjectURL(blob);tempUrl.current=url;
   setPreview({blob,url,owner:current.user.id,token:current.access_token,format:next});
  }catch{if(g===generation.current)setError("This card could not be prepared. Try again.");}
  finally{clearTimeout(timer);if(g===generation.current)setLoading(false);}
 }
 async function share(){
  if(!preview)return;
  const current=await session(),g=generation.current;
  if(!current||current.user.id!==preview.owner||!sameAuthSessionToken(preview.token,current.access_token)||tempUrl.current!==preview.url)return;
  const file=new File([preview.blob],fileName,{type:"image/png"});
  const payload={files:[file]};
  try{
   if(navigator.canShare?.(payload)&&navigator.share){await navigator.share(payload);if(g===generation.current)track({kind,id},current.access_token,"sharecard_shared");return;}
   download();
  }catch(failure){if(g===generation.current&&!(failure instanceof DOMException&&failure.name==="AbortError"))setError("Couldn’t open sharing. Use Download PNG instead.");}
 }
 function download(){
  if(!preview||tempUrl.current!==preview.url)return;
  const link=document.createElement("a");link.download=fileName;link.href=preview.url;link.click();
  track({kind,id},preview.token,"sharecard_shared","download");
 }
 return <>
  {available?<button ref={opener} type="button" className="btn" onClick={()=>{dialog.current?.showModal();void load("portrait",true);}}>Share card</button>:null}
  <dialog ref={dialog} aria-label="Share HoopCheck card" onClose={close} style={{width:"min(92vw,520px)",maxHeight:"90vh",border:"1px solid #555",borderRadius:16,padding:18,background:"#090909",color:"#FFFFFF",overscrollBehavior:"contain"}}>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}><h2 style={{fontSize:21,margin:0}}>Share card</h2><button type="button" className="btn" onClick={()=>dialog.current?.close()}>Close</button></div>
   <div role="group" aria-label="Card format" style={{display:"flex",gap:8,margin:"12px 0"}}>
    <button type="button" className="btn" aria-pressed={format==="portrait"} onClick={()=>void load("portrait")} disabled={loading}>Portrait</button>
    <button type="button" className="btn" aria-pressed={format==="square"} onClick={()=>void load("square")} disabled={loading}>Square</button>
   </div>
   {loading?<p role="status">Preparing your card…</p>:null}
   {error?<p role="alert">{error}</p>:null}
   {preview?<>
    {/* Local object URL from an authenticated PNG response, never a remote URL. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={preview.url} alt="Preview of the HoopCheck share card" style={{objectFit:"contain",width:"100%",height:"auto",maxHeight:"54vh",borderRadius:12}}/>
    <div style={{display:"flex",gap:8,marginTop:12,flexWrap:"wrap"}}><button type="button" className="btn" onClick={()=>void share()}>Share image</button><button type="button" className="btn" onClick={download}>Download PNG</button></div>
   </>:!loading?<button type="button" className="btn" onClick={()=>void load(format)}>Try again</button>:null}
  </dialog>
 </>;
}

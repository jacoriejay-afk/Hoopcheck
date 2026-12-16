"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {assertCurrentScope,verified} from "../lib/verified-scope";
import {clubStyles,parseClubBranding,validClubBrandId,type ClubBranding,type ClubDirectory,type ClubStyle} from "../lib/club-branding/model";
import "./club-brand-studio.css";

const labels:Record<ClubStyle,string>={courtside:"Courtside",baseline:"Night game",hardwood:"Hardwood"};

export default function ClubBrandStudio({directory,clubId,edit=false}:{directory:ClubDirectory;clubId:string;edit?:boolean}){
 if(process.env.NEXT_PUBLIC_HOOPCHECK_CLUB_BRANDING!=="true"||!validClubBrandId(clubId))return null;
 return <BrandStudio key={directory+":"+clubId+":"+edit} directory={directory} clubId={clubId} edit={edit}/>;
}
function BrandStudio({directory,clubId,edit}:{directory:ClubDirectory;clubId:string;edit:boolean}){
 const endpoint="/api/club-branding?"+new URLSearchParams({directory,clubId});
 const [data,setData]=useState<ClubBranding|null>(null),[style,setStyle]=useState<ClubStyle>("courtside"),[intro,setIntro]=useState("");
 const [file,setFile]=useState<File|null>(null),[remove,setRemove]=useState(false),[preview,setPreview]=useState<string|null>(null);
 const [status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 const generation=useRef(0),lock=useRef(false);
 useEffect(()=>{
  if(!file){setPreview(null);return;}
  const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);
 },[file]);
 useEffect(()=>{
  let current:AbortController|undefined;let closed=false;
  const refresh=()=>{
   if(closed)return;
   current?.abort();const controller=new AbortController();current=controller;const id=++generation.current;
   setData(null);setFile(null);setRemove(false);setStatus("");setBusy(false);
   void (async()=>{
    const session=edit?await verified().catch(()=>null):null;
    const response=await fetch(endpoint,{headers:session?{Authorization:session.bearer}:{},cache:"no-store",signal:controller.signal});
    const row=response.ok?parseClubBranding(await response.json()):null;
    if(session)await assertCurrentScope(session);
    if(row&&id===generation.current){setData(row);setStyle(row.style);setIntro(row.intro);}
   })().catch(()=>{});
  };
  refresh();
  const subscription=edit?supabase.auth.onAuthStateChange(event=>{
   if(event==="SIGNED_IN"||event==="SIGNED_OUT"||event==="USER_UPDATED")setTimeout(refresh,0);
  }).data.subscription:null;
  return()=>{closed=true;generation.current++;current?.abort();subscription?.unsubscribe();};
 },[edit,endpoint]);
 const cover=data?.hasCover?endpoint+"&cover="+data.revision:null;
 async function save(){
  if(lock.current||!data?.canEdit)return;
  lock.current=true;setBusy(true);setStatus("");const version=generation.current;
  try{
   const session=await verified();
   if(!session||version!==generation.current)return;
   const form=new FormData();form.set("style",style);form.set("intro",intro.trim());form.set("expected",data.revision??"");
   form.set("action",file?"replace":remove?"remove":"keep");if(file)form.set("cover",file);
   const r=await fetch(endpoint,{method:"POST",headers:{Authorization:session.bearer},body:form,cache:"no-store",redirect:"error"});
   const result=await r.json();
   await assertCurrentScope(session);
   if(version!==generation.current)return;
   if(!r.ok||result.ok!==true||!validClubBrandId(result.revision)){setStatus(typeof result.error==="string"?result.error:"Refresh before trying again.");return;}
   setData({...data,revision:result.revision,style,intro:intro.trim(),hasCover:!!file||(!remove&&data.hasCover)});
   setFile(null);setRemove(false);setStatus("Club branding saved.");
  }catch{if(version===generation.current)setStatus("The update couldn’t be confirmed. Refresh before trying again.");}
  finally{lock.current=false;if(version===generation.current)setBusy(false);}
 }
 if(!data||(!data.canEdit&&!data.revision))return null;
 const rendered=preview??(remove?null:cover);
 return <section className="hc-club-brand" aria-label="Club branding">
   {(rendered||data.revision||data.canEdit)&&<div className="hc-club-brand-cover" data-club-style={style}>
     {rendered&&<img src={rendered} alt="" loading="lazy" decoding="async"/>}
   </div>}
   {data.intro&&<p className="hc-club-brand-intro">{data.intro}</p>}
   {data.canEdit&&edit&&<details className="hc-club-brand-editor">
    <summary>Customize club profile</summary>
    <p>Set a cover and short introduction for your team profile and fan page. Your official logo and verified team details stay separate.</p>
    <label>Cover style<select value={style} disabled={busy} onChange={event=>setStyle(event.target.value as ClubStyle)}>{clubStyles.map(value=><option key={value} value={value}>{labels[value]}</option>)}</select></label>
    <label>Club introduction<textarea value={intro} maxLength={280} disabled={busy} onChange={event=>setIntro(event.target.value)} rows={3}/></label>
    <label>Cover photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{
     const next=event.target.files?.[0];event.target.value="";
     if(!next)return;
     if(next.size>3*1024*1024||!["image/jpeg","image/png","image/webp"].includes(next.type)){setStatus("Choose a JPEG, PNG or WebP up to 3 MB.");return;}
     setFile(next);setRemove(false);setStatus("");
    }}/></label>
    <p>Wide photos work best. HoopCheck crops them to 3:1 and reviews the result before publishing.</p>
    {(file||cover&&!remove)&&<button type="button" className="btn dark" disabled={busy} onClick={()=>{setFile(null);setRemove(true);}}>Remove cover photo</button>}
    <button type="button" className="btn" disabled={busy} onClick={()=>void save()}>{busy?"Reviewing and saving…":"Save club branding"}</button>
    {status&&<p role="status">{status}</p>}
   </details>}
 </section>;
}

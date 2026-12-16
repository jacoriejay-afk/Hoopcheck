"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {useLanguage} from "./LanguageProvider";
import {talentDraftText,talentHandle,talentText,type TalentCopyKey,type PublicProspect,type TalentRole} from "../lib/network/premium-talent";

export default function PremiumTalentWorkbench({role}:{role:TalentRole}){
 const {language}=useLanguage();
 const copy=(key:TalentCopyKey)=>talentText(language,key);
 const [owner,setOwner]=useState(""),[handle,setHandle]=useState(""),[rows,setRows]=useState<PublicProspect[]>([]);
 const [notes,setNotes]=useState<Record<string,string>>({}),[notice,setNotice]=useState<TalentCopyKey|"">(""),[busy,setBusy]=useState(false);
 const generation=useRef(0), inFlight=useRef(false);
 useEffect(()=>{
  const scope=generation;
  let active=true,timer:number|undefined;
  const read=async()=>{
   if(!active)return;
   const g=++scope.current;
   setOwner("");setRows([]);setNotes({});setHandle("");setNotice("");setBusy(false);inFlight.current=false;
   try{
    const result=await supabase.auth.getSession();
    const session=result.data.session;
    if(result.error||!session||g!==scope.current)return;
    const r=await fetch("/api/network/premium-talent",{headers:{Authorization:"Bearer "+session.access_token},cache:"no-store",redirect:"error"});
    const info=await r.json();
    const live=await supabase.auth.getSession();
    if(r.ok&&info.ownerId===session.user.id&&info.role===role&&!live.error&&live.data.session?.access_token===session.access_token&&g===scope.current)setOwner(info.ownerId);
   }catch{}
  };
  const {data}=supabase.auth.onAuthStateChange((event)=>{
   if(event==="INITIAL_SESSION")return;
   scope.current++;setOwner("");setRows([]);setNotes({});setHandle("");setNotice("");
   window.clearTimeout(timer);
   timer=window.setTimeout(()=>{void read();},0);
  });
  void read();
  return ()=>{active=false;window.clearTimeout(timer);scope.current++;data.subscription.unsubscribe();};
 },[role]);
 async function lookup(username:string,g:number){
  const before=await supabase.auth.getSession(),session=before.data.session;
  if(before.error||session?.user.id!==owner||g!==generation.current)throw Error();
  const r=await fetch("/api/network/premium-talent?username="+encodeURIComponent(username),{headers:{Authorization:"Bearer "+session.access_token},cache:"no-store",redirect:"error"});
  const payload=await r.json();
  const after=await supabase.auth.getSession();
  if(!r.ok||payload.ownerId!==owner||payload.role!==role||after.error||after.data.session?.access_token!==session.access_token||g!==generation.current)throw Error();
  return payload.prospect as PublicProspect|null;
 }
 async function act(action:()=>Promise<void>){
  if(!owner||inFlight.current)return;
  const g=generation.current;
  inFlight.current=true;setBusy(true);setNotice("");
  try{await action();}catch{if(g===generation.current)setNotice("accessError");}
  finally{if(g===generation.current){inFlight.current=false;setBusy(false);}}
 }
 function add(){
  const username=handle.trim().replace(/^@/,"");
  const g=generation.current;
  if(!talentHandle.test(username)||rows.length>=4)return;
  void act(async()=>{
   const found=await lookup(username,g);
   if(g!==generation.current)return;
   if(!found){setNotice("missing");return;}
   setRows(prev=>prev.some(p=>p.id===found.id)?prev:[...prev,found].slice(0,4));setHandle("");
  });
 }
 function exportDraft(){
  const g=generation.current;
  void act(async()=>{
   const verified=await Promise.all(rows.map(p=>lookup(p.username,g)));
   if(g!==generation.current)return;
   if(verified.some((p,i)=>!p||p.id!==rows[i].id)){setNotice("unavailable");return;}
   const payload=talentDraftText(role,verified as PublicProspect[],notes,language);
   const url=URL.createObjectURL(new Blob([payload],{type:"text/plain;charset=utf-8"}));
   const a=document.createElement("a");a.href=url;a.download=role==="agent"?"hoopcheck-player-research-draft.txt":"hoopcheck-private-scouting-comparison.txt";document.body.appendChild(a);
   try{a.click();}finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  });
 }
 if(!owner)return null;
 return <section className="dashboard-card" aria-label={copy(role==="agent"?"agent":"scout")}>
  <p className="eyebrow">PREMIUM</p>
  <h2>{copy(role==="agent"?"agent":"scout")}</h2>
  <p className="muted">{copy("intro")} {copy(role==="agent"?"agentNote":"scoutNote")}</p>
  <form onSubmit={event=>{event.preventDefault();add();}}>
   <label>{copy("username")} <input value={handle} onChange={event=>setHandle(event.target.value)} maxLength={21} disabled={busy||rows.length>=4} /></label>
   <button type="submit" className="btn" disabled={busy||rows.length>=4||!talentHandle.test(handle.trim().replace(/^@/,""))}>{copy("add")}</button>
  </form>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:12}}>
   {rows.map(p=><article key={p.id}><h3>{p.displayName}</h3><p>@{p.username}{p.position?" · "+p.position:""}{p.team?" · "+p.team:""}</p>
    {role==="scout"?<label>{copy("note")} <textarea value={notes[p.id]??""} maxLength={400} disabled={busy} onChange={event=>{const value=event.target.value;setNotes(prev=>({...prev,[p.id]:value}));}}/></label>:null}
    <button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>{setRows(prev=>prev.filter(row=>row.id!==p.id));setNotes(prev=>{const next={...prev};delete next[p.id];return next;});}}>{copy("remove")} {p.displayName}</button>
   </article>)}
  </div>
  {rows.length?<button type="button" className="btn" disabled={busy} onClick={exportDraft}>{copy(role==="agent"?"exportDraft":"exportComparison")}</button>:null}
  {notice?<p role="status">{copy(notice)}</p>:null}
 </section>;
}

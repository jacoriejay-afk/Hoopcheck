"use client";
import {useEffect,useRef,useState} from "react";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
import {verified,assertCurrentScope,type VerifiedScope} from "../../lib/verified-scope";
type Entry={id:string;attendedOn:string;gameLabel:string;venueLabel:string;recordedAt:string};
const enabled=process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true";
export default function PersonalAttendancePage(){return <VerifiedAccountBoundary><Journal/></VerifiedAccountBoundary>;}
function Journal(){
 const [day,setDay]=useState(""),[game,setGame]=useState(""),[venue,setVenue]=useState(""),[consent,setConsent]=useState(false);
 const [entries,setEntries]=useState<Entry[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(false);
 const pending=useRef<AbortController|null>(null),scopeRef=useRef<VerifiedScope|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;scopeRef.current=null;},[]);
 async function request(action:"history"|"record"){
  if(!enabled||pending.current)return;
  if(action==="record"&&(!consent||!day||uncertain))return;
  const controller=new AbortController();pending.current=controller;setBusy(true);setMessage("");
  const timer=window.setTimeout(()=>controller.abort(),15000);
  let attempted=false;
  try{
   const scope=await verified();
   if(!scope||controller.signal.aborted||pending.current!==controller)throw Error("Sign in required");
   scopeRef.current=scope;await assertCurrentScope(scope);
   if(controller.signal.aborted||pending.current!==controller)throw Error("Cancelled");
   attempted=action==="record";
   const response=await fetch("/api/native2/arena-personal-checkin",{method:"POST",headers:{Authorization:scope.bearer,"Content-Type":"application/json"},body:JSON.stringify(action==="history"?{action}:{action,attendedOn:day,gameLabel:game.trim(),venueLabel:venue.trim(),consent:true}),cache:"no-store",redirect:"error",signal:controller.signal});
   const data=await response.json();
   await assertCurrentScope(scope);
   if(controller.signal.aborted||pending.current!==controller||scopeRef.current!==scope)throw Error("Cancelled");
   if(!response.ok||data?.mode!=="personal_unverified")throw Error("Unavailable");
   if(action==="history"){
    if(!Array.isArray(data.entries)||data.entries.length>50)throw Error("Invalid history");
    setEntries(data.entries);setUncertain(false);setMessage("Private attendance history refreshed.");
   }else{
    if(typeof data.id!=="string")throw Error("Invalid receipt");
    setConsent(false);setGame("");setVenue("");setMessage("Personal attendance saved — unverified. Refresh history to view it.");
   }
  }catch{
   if(pending.current===controller){
    if(attempted){setUncertain(true);setConsent(false);setMessage("Save not confirmed. Refresh history before trying again.");}
    else{setEntries([]);setMessage("Could not load private history. Check your session and try again.");}
   }
  }finally{
   window.clearTimeout(timer);
   if(pending.current===controller){pending.current=null;setBusy(false);}
  }
 }
 return <main className="mx-auto max-w-2xl space-y-4 p-4">
  <h1 className="text-2xl font-bold">Personal Check-in</h1>
  <p>Keep a private record of games you attended, even when they are not listed. These records are unverified and do not affect Trust Scores or badges.</p>
  {!enabled?<p>Personal Check-in is not enabled.</p>:<>
   <section className="space-y-3 rounded-xl border border-current/20 p-4">
    <label className="block">Attendance date<input type="date" className="block w-full rounded border border-current/30 bg-transparent p-2" value={day} onChange={e=>setDay(e.target.value)} disabled={busy}/></label>
    <label className="block">Game or teams (optional)<input maxLength={120} className="block w-full rounded border border-current/30 bg-transparent p-2" value={game} onChange={e=>setGame(e.target.value)} disabled={busy}/></label>
    <label className="block">Arena (optional)<input maxLength={120} className="block w-full rounded border border-current/30 bg-transparent p-2" value={venue} onChange={e=>setVenue(e.target.value)} disabled={busy}/></label>
    <label className="flex gap-2"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>I confirm that I attended and agree to save this private record. No location is collected.</label>
    <button type="button" className="btn" disabled={busy||uncertain||!consent||!day} onClick={()=>void request("record")}>Save personal attendance</button>
   </section>
   <section className="space-y-3">
    <h2 className="font-bold">My personal attendance</h2>
    <button type="button" className="btn" disabled={busy} onClick={()=>void request("history")}>Refresh private history</button>
    {entries.map(e=><article key={e.id} className="rounded-xl border border-current/20 p-3"><strong>{e.gameLabel||"Personal attendance"}</strong><p>{e.attendedOn}{e.venueLabel?" · "+e.venueLabel:""}</p><p>Self-reported · Unverified</p></article>)}
   </section>
  </>}
  {message&&<p role="status">{message}</p>}
 </main>;
}

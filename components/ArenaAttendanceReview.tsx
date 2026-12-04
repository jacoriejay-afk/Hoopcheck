"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Row={checkinId:string;gameId:string;checkedInAt:string;venueName:string|null;attestations:{id:string;observedAt:string}[]};
type Session={owner:string;token:string};
function parseRows(value:unknown):Row[]{
 if(!value||typeof value!=="object"||!("rows" in value)||!Array.isArray(value.rows)||value.rows.length>25)throw Error("Unavailable");
 return value.rows.map((r:unknown)=>{
  if(!r||typeof r!=="object")throw Error("Unavailable");
  const row=r as Record<string,unknown>;
  if(typeof row.checkinId!=="string"||!UUID.test(row.checkinId)||typeof row.gameId!=="string"||!UUID.test(row.gameId)||
   typeof row.checkedInAt!=="string"||!Number.isFinite(Date.parse(row.checkedInAt))||
   !(row.venueName===null||(typeof row.venueName==="string"&&row.venueName.length<=160))||
   !Array.isArray(row.attestations)||row.attestations.length>10)throw Error("Unavailable");
  const attestations=row.attestations.map((a:unknown)=>{
   if(!a||typeof a!=="object"||!("id" in a)||typeof a.id!=="string"||!UUID.test(a.id)||!("observedAt" in a)||typeof a.observedAt!=="string"||!Number.isFinite(Date.parse(a.observedAt)))throw Error("Unavailable");
   return {id:a.id,observedAt:a.observedAt};
  });
  return {checkinId:row.checkinId,gameId:row.gameId,checkedInAt:row.checkedInAt,venueName:row.venueName,attestations};
 });
}
export default function ArenaAttendanceReview(){
 const [rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [selected,setSelected]=useState<Record<string,string>>({}),[confirmed,setConfirmed]=useState<Record<string,boolean>>({});
 const mounted=useRef(false),active=useRef<AbortController|null>(null),bound=useRef<Session|null>(null);
 useEffect(()=>{
  mounted.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   const previous=bound.current;
   if(previous&&(session?.user.id!==previous.owner||session?.access_token!==previous.token)){
    active.current?.abort();bound.current=null;setRows([]);setSelected({});setConfirmed({});setMessage("Session changed. Refresh the queue.");
   }
  });
  return()=>{mounted.current=false;active.current?.abort();bound.current=null;subscription.unsubscribe();};
 },[]);
 async function act(row?:Row,decision?:"verified"|"rejected"){
  if(!mounted.current||active.current)return;
  const attestation=row?selected[row.checkinId]:undefined;
  if(row&&(!decision||!confirmed[row.checkinId]||(decision==="verified"&&(!row.venueName||!row.attestations.some(a=>a.id===attestation)))))return;
  const controller=new AbortController();active.current=controller;const timer=setTimeout(()=>controller.abort(),20000);
  setBusy(true);setMessage("");
  if(!row){setRows([]);setSelected({});setConfirmed({});bound.current=null;}
  try{
   const initial=await supabase.auth.getSession(),session=initial.data.session;
   if(initial.error||!session?.access_token||controller.signal.aborted)throw Error("Session unavailable");
   const binding={owner:session.user.id,token:session.access_token};
   if(row&&(bound.current?.owner!==binding.owner||bound.current?.token!==binding.token))throw Error("Session changed");
   bound.current=binding;
   const response=await fetch(row?"/api/native2/arena-checkin-review":"/api/native2/arena-review-queue",{
    method:row?"POST":"GET",cache:"no-store",redirect:"error",signal:controller.signal,
    headers:{Authorization:"Bearer "+binding.token,"Content-Type":"application/json"},
    ...(row?{body:JSON.stringify({checkinId:row.checkinId,decision,...(decision==="verified"?{attestationId:attestation}:{})})}:{})
   });
   if(!response.ok||controller.signal.aborted)throw Error("Unavailable");
   const result:unknown=await response.json();
   const after=await supabase.auth.getSession();
   if(after.error||after.data.session?.user.id!==binding.owner||after.data.session?.access_token!==binding.token||controller.signal.aborted||!mounted.current)throw Error("Session changed");
   if(row){
    if(!result||typeof result!=="object"||!("status" in result)||result.status!==decision)throw Error("Unconfirmed");
    setRows(old=>old.filter(r=>r.checkinId!==row.checkinId));setMessage("Attendance decision recorded.");
   }else{setRows(parseRows(result));setMessage("Queue refreshed. Up to 25 pending requests shown.");}
  }catch{if(mounted.current){bound.current=null;setRows([]);setSelected({});setConfirmed({});setMessage(row?"Decision not confirmed. Refresh before retrying.":"Queue unavailable or administrator access changed.");}}
  finally{clearTimeout(timer);if(active.current===controller)active.current=null;if(mounted.current)setBusy(false);}
 }
 return <section className="dashboard-card" style={{marginTop:24}}>
  <h2>Arena attendance review</h2><p className="muted">Confidential pending check-ins. Independently review venue evidence before a decision. The server validates matching and unused attestations; an imported record alone is not approval.</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void act()}>Refresh attendance queue</button>
  {message&&<p role="status">{message}</p>}
  {rows.map(row=><article key={row.checkinId} style={{marginTop:16,borderTop:"1px solid currentColor",paddingTop:12}}>
   <h3>{row.venueName??"Venue unavailable"}</h3><p>Game: {row.gameId} · Check-in: {row.checkedInAt}</p>
   <label>Imported evidence<select className="input" disabled={busy} value={selected[row.checkinId]??""} onChange={e=>{setSelected(old=>({...old,[row.checkinId]:e.target.value}));setConfirmed(old=>({...old,[row.checkinId]:false}));}}>
    <option value="">Select evidence</option>{row.attestations.map(a=><option key={a.id} value={a.id}>{a.observedAt} · {a.id}</option>)}
   </select></label>
   <label><input type="checkbox" disabled={busy} checked={confirmed[row.checkinId]===true} onChange={e=>setConfirmed(old=>({...old,[row.checkinId]:e.target.checked}))}/> I independently reviewed the attendance evidence and confirm this decision.</label>
   <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:8}}>
    <button type="button" className="btn" disabled={busy||!confirmed[row.checkinId]||!selected[row.checkinId]||!row.venueName} onClick={()=>void act(row,"verified")}>Verify attendance</button>
    <button type="button" className="btn dark" disabled={busy||!confirmed[row.checkinId]} onClick={()=>void act(row,"rejected")}>Reject attendance</button>
   </div>
  </article>)}
 </section>;
}

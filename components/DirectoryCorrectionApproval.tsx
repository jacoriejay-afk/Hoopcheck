"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import {directoryCorrectionCapabilities,type parseCorrectionForReview} from "../apps/mobile/src/native/dataCorrection";
type Correction=NonNullable<ReturnType<typeof parseCorrectionForReview>>;
type Receipt={ticket_id:string;directory:string;record_id:string;field:string;value:string|null;status:"preview"|"applied"|"rejected"};
type Decision = Receipt & {prior:string|null;reason:string|null;source_id:string|null;reviewed_at:string};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export default function DirectoryCorrectionApproval({ticketId,description,status,correction,onApplied}:{ticketId:string;description:string;status:string;correction:Correction;onApplied:()=>void}){
 const [receipt,setReceipt]=useState<Receipt|null>(null),[source,setSource]=useState(""),[value,setValue]=useState(""),[confirmed,setConfirmed]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const [reason,setReason]=useState(""),[history,setHistory]=useState<Decision|null>(null);
 const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const capabilities=directoryCorrectionCapabilities(correction);
 const maxValue=correction.field==="logo"?500:120;
 if(process.env.NEXT_PUBLIC_HOOPCHECK_DIRECTORY_CORRECTION_APPLY_ENABLED!=="true"||!capabilities.canReview)return null;
 async function run(action:"preview"|"apply"|"read"|"history"|"reject"){
  if(lock.current||!alive.current||action==="apply"&&(!capabilities.canApply||!receipt||receipt.status!=="preview"||!confirmed||!uuid.test(source)||value.trim().length<2||value.trim().length>maxValue))return;
  if(action==="reject"&&(!receipt||receipt.status!=="preview"||reason.trim().length<2))return;
  setHistory(null);
  lock.current=true;setBusy(true);setMessage("");
  if(action==="preview"){setConfirmed(false);setSource("");setReason("");setReceipt(null);}
  try{
   const scope=await verified();if(!scope||!alive.current)throw Error();
   const call=async(a:string)=>{
    await assertCurrentScope(scope);if(!alive.current)throw Error();
    const r=await supabase.rpc("review_directory_team_correction",{p_action:a,p_ticket_id:ticketId,p_description:description,p_source_id:a==="apply"?source:null,p_expected_value:a==="apply"||a==="reject"?receipt?.value:null,p_new_value:a==="apply"?value.trim():a==="reject"?reason.trim():null,p_confirm:a==="reject"||(a==="apply"&&confirmed)}).setHeader("Authorization",scope.bearer);
    await assertCurrentScope(scope);if(r.error||!alive.current)throw Error();
    const x=r.data as Receipt|null;
    if(!x||Array.isArray(x)||x.ticket_id!==ticketId||x.directory!==correction.kind||x.record_id!==correction.entityId||x.field!==correction.field||(x.value!==null&&typeof x.value!=="string"))throw Error();
    if(a==="history"){
     const d=x as Decision;
     if(!["applied","rejected"].includes(d.status)||Object.keys(d).length!==10||
      typeof d.reviewed_at!=="string"||!Number.isFinite(Date.parse(d.reviewed_at))||
      (d.prior!==null&&typeof d.prior!=="string")||
      (d.status==="applied"?(typeof d.value!=="string"||!uuid.test(d.source_id??"")||d.reason!==null):
      (d.value!==null||d.source_id!==null||typeof d.reason!=="string")))throw Error();
     setHistory(d);
    }else if(Object.keys(x).length!==6||x.status!==(a==="preview"?"preview":a==="reject"?"rejected":"applied"))throw Error();
    return x;
   };
   const x=await call(action);
   if(action==="history"){setReceipt(null);return;}
   if(action==="reject"){
    const decision=await call("history") as Decision;
    if(decision.status!=="rejected"||decision.reason!==reason.trim()||decision.prior!==receipt?.value)throw Error();
    setReceipt(null);onApplied();return;
   }
   if(action==="apply"){const read=await call("read");if(read.value!==value.trim()||x.value!==read.value)throw Error();setReceipt(read);onApplied();}
   else{setReceipt(x);if(action==="preview")setValue(x.value??"");setMessage(action==="preview"?"Current directory value loaded. Independently verify evidence before applying.":"Applied correction confirmed.");}
  }catch{if(alive.current){setHistory(null);setReceipt(null);setConfirmed(false);setMessage("Correction not confirmed. Reload the current record and check the ticket before retrying.");}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 return <section aria-label="Admin directory correction" style={{display:"grid",gap:8,marginTop:12}}>
  <h3>Apply verified directory metadata correction</h3><p>Administrator only. Team name, city, country, primary league and official logo corrections; men’s league name, country, logo and current season label; and women’s league name and country require an approved redistributable evidence source. Historical memberships and schedules are not edited here. No automatic application of member text.</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void run("history")}>Check recorded decision</button>
  {history?<div role="status"><strong>{history.status==="applied"?"Correction applied":"Correction rejected"}</strong><p>{new Date(history.reviewed_at).toLocaleString()} · Recorded value: {history.prior??"Not listed"}</p><p>{history.status==="applied"?`Replacement: ${history.value} · Source: ${history.source_id}`:`Reason: ${history.reason}`}</p></div>:null}
  {status==="closed"?null:status==="resolved"?<button type="button" className="btn" disabled={busy} onClick={()=>void run("read")}>Confirm applied receipt</button>:<button type="button" className="btn" disabled={busy} onClick={()=>void run("preview")}>Read current record</button>}
  {receipt?.status==="preview"?<>
   <p>Current value: {receipt.value??"Not listed"}</p>
   {!capabilities.canApply?<p role="status">No public evidence supplied. This request cannot be applied, but an administrator can record a rejection.</p>:<>
   <label>Approved directory source UUID<input value={source} disabled={busy} maxLength={36} onChange={e=>{setSource(e.target.value);setConfirmed(false);}}/></label>
   <label>Verified replacement {correction.field==="league"?"league UUID":correction.field==="logo"?"approved HTTPS raster image URL":correction.field==="season"?"current league season (YYYY or YYYY-YYYY)":correction.field}<input value={value} disabled={busy} maxLength={maxValue} onChange={e=>{setValue(e.target.value);setConfirmed(false);}}/></label>
   <label><input type="checkbox" checked={confirmed} disabled={busy||!uuid.test(source)||value.trim().length<2||value.trim()===receipt.value} onChange={e=>setConfirmed(e.target.checked)}/> I independently verified this exact record, public evidence, source rights and replacement value.</label>
   <button className="btn dark" type="button" disabled={busy||!confirmed||!uuid.test(source)||value.trim()===receipt.value||value.trim().length<2} onClick={()=>void run("apply")}>Apply correction and resolve ticket</button>
   </>}
   <label>Reason for rejecting this request<input disabled={busy} value={reason} maxLength={240} onChange={e=>setReason(e.target.value)}/></label>
   <button type="button" className="btn" disabled={busy||reason.trim().length<2} onClick={()=>void run("reject")}>Reject request and record reason</button>
  </>:receipt?.status==="applied"?<p>Applied value: {receipt.value}</p>:null}
  {message?<p role="status">{message}</p>:null}
 </section>;
}

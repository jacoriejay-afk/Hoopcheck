"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import type {parseCorrectionForReview} from "../apps/mobile/src/native/dataCorrection";
type Correction=NonNullable<ReturnType<typeof parseCorrectionForReview>>;
type Receipt={ticket_id:string;directory:string;record_id:string;field:string;value:string|null;status:"preview"|"applied"};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export default function DirectoryCorrectionApproval({ticketId,description,status,correction,onApplied}:{ticketId:string;description:string;status:string;correction:Correction;onApplied:()=>void}){
 const [receipt,setReceipt]=useState<Receipt|null>(null),[source,setSource]=useState(""),[value,setValue]=useState(""),[confirmed,setConfirmed]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 if(process.env.NEXT_PUBLIC_HOOPCHECK_DIRECTORY_CORRECTION_APPLY_ENABLED!=="true"||!((["teams","womens"].includes(correction.kind)&&["name","city","country"].includes(correction.field))||(["leagues","womens/leagues"].includes(correction.kind)&&["name","country"].includes(correction.field)))||!correction.source)return null;
 async function run(action:"preview"|"apply"|"read"){
  if(lock.current||!alive.current||action==="apply"&&(!receipt||receipt.status!=="preview"||!confirmed||!uuid.test(source)||value.trim().length<2||value.trim().length>120))return;
  lock.current=true;setBusy(true);setMessage("");
  if(action==="preview"){setConfirmed(false);setSource("");setReceipt(null);}
  try{
   const scope=await verified();if(!scope||!alive.current)throw Error();
   const call=async(a:string)=>{
    await assertCurrentScope(scope);if(!alive.current)throw Error();
    const r=await supabase.rpc("review_directory_team_correction",{p_action:a,p_ticket_id:ticketId,p_description:description,p_source_id:a==="apply"?source:null,p_expected_value:a==="apply"?receipt?.value:null,p_new_value:a==="apply"?value.trim():null,p_confirm:a==="apply"&&confirmed}).setHeader("Authorization",scope.bearer);
    await assertCurrentScope(scope);if(r.error||!alive.current)throw Error();
    const x=r.data as Receipt|null;
    if(!x||Array.isArray(x)||Object.keys(x).length!==6||x.ticket_id!==ticketId||x.directory!==correction.kind||x.record_id!==correction.entityId||x.field!==correction.field||x.status!==(a==="preview"?"preview":"applied")||(x.value!==null&&typeof x.value!=="string"))throw Error();
    return x;
   };
   const x=await call(action);
   if(action==="apply"){const read=await call("read");if(read.value!==value.trim()||x.value!==read.value)throw Error();setReceipt(read);onApplied();}
   else{setReceipt(x);if(action==="preview")setValue(x.value??"");setMessage(action==="preview"?"Current directory value loaded. Independently verify evidence before applying.":"Applied correction confirmed.");}
  }catch{if(alive.current){setReceipt(null);setConfirmed(false);setMessage("Correction not confirmed. Reload the current record and check the ticket before retrying.");}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 return <section aria-label="Admin directory correction" style={{display:"grid",gap:8,marginTop:12}}>
  <h3>Apply verified directory metadata correction</h3><p>Administrator only. Team name, city and country or league name and country corrections require an approved redistributable evidence source. No automatic application of member text.</p>
  {status==="resolved"?<button type="button" className="btn" disabled={busy} onClick={()=>void run("read")}>Confirm applied receipt</button>:<button type="button" className="btn" disabled={busy} onClick={()=>void run("preview")}>Read current record</button>}
  {receipt?.status==="preview"?<>
   <p>Current value: {receipt.value??"Not listed"}</p>
   <label>Approved directory source UUID<input value={source} disabled={busy} maxLength={36} onChange={e=>{setSource(e.target.value);setConfirmed(false);}}/></label>
   <label>Verified replacement {correction.field}<input value={value} disabled={busy} maxLength={120} onChange={e=>{setValue(e.target.value);setConfirmed(false);}}/></label>
   <label><input type="checkbox" checked={confirmed} disabled={busy||!uuid.test(source)||value.trim().length<2||value.trim()===receipt.value} onChange={e=>setConfirmed(e.target.checked)}/> I independently verified this exact record, public evidence, source rights and replacement value.</label>
   <button className="btn dark" type="button" disabled={busy||!confirmed||!uuid.test(source)||value.trim()===receipt.value||value.trim().length<2} onClick={()=>void run("apply")}>Apply correction and resolve ticket</button>
  </>:receipt?.status==="applied"?<p>Applied value: {receipt.value}</p>:null}
  {message?<p role="status">{message}</p>:null}
 </section>;
}

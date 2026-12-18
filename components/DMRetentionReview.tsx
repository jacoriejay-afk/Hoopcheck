"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {sameAuthSessionToken} from "../lib/auth/mfa-core";
import {dmId} from "../lib/hoopchat/dm1-contract";

// Kept separate from routine moderation; the database checks eligibility, active
// session and MFA on every submission. Never prepopulate original evidence.
export function DMRetentionReview({reportId}:{reportId:string}){
 const [owner,setOwner]=useState<string|null>(null);
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((_event,session)=>setOwner(session?.user.id??null));
  return ()=>data.subscription.unsubscribe();
 },[]);
 if(process.env.NEXT_PUBLIC_HOOPCHECK_DM_RETENTION_REVIEW_ENABLED!=="true"||!owner||!dmId(reportId))return null;
 return <ReviewForm key={owner+":"+reportId} owner={owner} reportId={reportId}/>;
}
function ReviewForm({owner,reportId}:{owner:string;reportId:string}){
 const [open,setOpen]=useState(false),[category,setCategory]=useState(""),[redacted,setRedacted]=useState("");
 const [retain,setRetain]=useState(""),[hold,setHold]=useState(""),[holdUntil,setHoldUntil]=useState(""),[original,setOriginal]=useState("");
 const [attested,setAttested]=useState(false),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 function clear(){pending.current?.abort();pending.current=null;setOpen(false);setCategory("");setRedacted("");setRetain("");setHold("");setHoldUntil("");setOriginal("");setAttested(false);setSaving(false);setNotice("");}
 function expiry(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error("Choose a UTC expiry date.");const date=new Date(value+"T00:00:00Z");if(!Number.isFinite(date.valueOf())||date.toISOString().slice(0,10)!==value||date.valueOf()<=Date.now())throw Error("Choose a future UTC expiry date.");return date.toISOString();}
 async function submit(){
  if(pending.current||!category||!attested)return;
  const controller=new AbortController();pending.current=controller;setSaving(true);setNotice("");
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const retainAt=expiry(retain),holdAt=hold?expiry(holdUntil):null;
   if(holdAt&&(holdAt>retainAt||!original.trim()))throw Error("Hold evidence and an expiry within the case period are required.");
   const before=await supabase.auth.getSession();
   const token=before.data.session?.access_token;
   if(before.error||before.data.session?.user.id!==owner||!token||controller.signal.aborted)throw Error("Sign in again.");
   const response=await supabase.rpc("hoop_dm_review_retention",{p_report:reportId,p_category:category,p_redacted:redacted.trim()||null,p_attested:true,p_retain_until:retainAt,p_hold_reason:hold||null,p_hold_until:holdAt,p_original:hold?original.trim():null}).setHeader("Authorization","Bearer "+token).abortSignal(controller.signal);
   const after=await supabase.auth.getSession();
   if(controller.signal.aborted||after.error||after.data.session?.user.id!==owner||!sameAuthSessionToken(token,after.data.session.access_token))throw Error("Session changed.");
   if(response.error||!dmId(response.data))throw Error("Review was not confirmed.");
   clear();setNotice("Reviewed disposition saved. The original is not retained by default.");
  }catch{if(pending.current===controller)setNotice("Disposition not confirmed. Check the UTC dates, report eligibility, attestation and staff MFA, then retry.");}
  finally{clearTimeout(timeout);if(pending.current===controller){pending.current=null;setSaving(false);}}
 }
 return <div style={{display:"grid",gap:8}}>
  {!open?<button type="button" className="btn dark" onClick={()=>{setOpen(true);setNotice("");}}>Review deletion evidence</button>:<form onSubmit={event=>{event.preventDefault();void submit();}} style={{display:"grid",gap:10}}>
   <p>For account erasure cases: retain only necessary pseudonymized details and reviewed redacted evidence. Do not copy names, account IDs, message history or other identifiers.</p>
   <label>Case category<select value={category} onChange={e=>setCategory(e.target.value)} required disabled={saving}><option value="">Choose category</option><option value="harassment">Harassment</option><option value="spam">Spam</option><option value="safety">Safety</option><option value="fraud">Fraud</option><option value="other">Other</option></select></label>
   <label>Redacted case evidence (optional)<textarea maxLength={2000} rows={3} value={redacted} onChange={e=>setRedacted(e.target.value)} disabled={saving}/></label>
   <label>Case removal date (00:00 UTC)<input type="date" required value={retain} onChange={e=>setRetain(e.target.value)} disabled={saving}/></label>
   <label>Exceptional active hold<select value={hold} onChange={e=>{setHold(e.target.value);setOriginal("");setHoldUntil("");}} disabled={saving}><option value="">No original retained</option><option value="legal_hold">Legal hold</option><option value="active_safety_case">Active safety case</option></select></label>
   {hold?<><label>Hold expiry (00:00 UTC)<input type="date" required value={holdUntil} onChange={e=>setHoldUntil(e.target.value)} disabled={saving}/></label><label>Necessary original excerpt only<textarea required rows={3} maxLength={16000} value={original} onChange={e=>setOriginal(e.target.value)} disabled={saving}/></label></>:null}
   <label><input type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)} required disabled={saving}/> I reviewed and minimized the evidence, removed identifying details, and confirmed the necessary, time-limited basis for any hold.</label>
   <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="btn" type="submit" disabled={saving||!attested||!category}>Save reviewed disposition</button><button className="btn dark" type="button" onClick={clear}>Cancel</button></div>
  </form>}
  {notice?<p role="status">{notice}</p>:null}
 </div>;
}

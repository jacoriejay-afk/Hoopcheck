"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import VerifiedAccountBoundary from "./VerifiedAccountBoundary";
import {supabase} from "../lib/supabase";
import {assertCurrentScope,verified} from "../lib/verified-scope";
import {safeExternalEvidenceUrl} from "../lib/security/evidence-download";
import {parseAchievementReviewRows,reviewAchievementDecision,type AchievementReviewRow} from "../lib/achievements/review";

export default function PlayerAchievementReview(){
 return <VerifiedAccountBoundary><Queue/></VerifiedAccountBoundary>;
}
function Queue(){
 const [rows,setRows]=useState<AchievementReviewRow[]>([]),[message,setMessage]=useState(""),[canReview,setCanReview]=useState(false);
 const [busy,setBusy]=useState(false),[after,setAfter]=useState<string|null>(null),[next,setNext]=useState<string|null>(null);
 const [draft,setDraft]=useState<{id:string;note:string;confirmed:boolean}|null>(null);
 const mounted=useRef(false),request=useRef<AbortController|null>(null),loadedOwner=useRef<string|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current?.abort();request.current=null;loadedOwner.current=null;};},[]);
 const load=useCallback(async (cursor:string|null,notice="")=>{
  if(request.current)return;
  const c=new AbortController();request.current=c;const timer=setTimeout(()=>c.abort(),15000);
  const current=()=>mounted.current&&request.current===c;
  setRows([]);setCanReview(false);setBusy(true);setDraft(null);setMessage("");setNext(null);loadedOwner.current=null;
  try{
   const scope=await verified();
   if(!scope||!current()||c.signal.aborted)throw Error("No account");
   const result=await supabase.rpc("list_player_achievement_review_queue",{p_after:cursor}).setHeader("Authorization",scope.bearer).abortSignal(c.signal);
   await assertCurrentScope(scope);
   if(!current()||c.signal.aborted)throw Error("Changed account");
   if(result.error?.code==="42501"){setMessage("Approved owner access is required.");return;}
   if(result.error)throw Error("Unavailable");
   const page=parseAchievementReviewRows(result.data,scope.owner,cursor);
   setRows(page);loadedOwner.current=scope.owner;setCanReview(true);setAfter(cursor);
   setNext(page.length===50?page.at(-1)!.id:null);
   setMessage(notice||(!page.length?"No pending achievements on this page.":""));
  }catch{if(current())setMessage("Achievement review is unavailable. Refresh to try again.");}
  finally{clearTimeout(timer);if(current()){request.current=null;setBusy(false);}}
 },[]);
 useEffect(()=>{void load(null);},[load]);
 async function decide(row:AchievementReviewRow,approve:boolean){
  if(!canReview||request.current||draft?.id!==row.id||!rows.some(item=>item.id===row.id))return;
  const decision=reviewAchievementDecision(row,approve,draft.note,draft.confirmed&&Boolean(safeExternalEvidenceUrl(row.evidence_url)));
  if(!decision)return;
  const c=new AbortController();request.current=c;const timer=setTimeout(()=>c.abort(),15000);
  const current=()=>mounted.current&&request.current===c;
  setBusy(true);setMessage("");
  let notice="Decision not confirmed. Check the refreshed queue before retrying.";
  try{
   const scope=await verified();
   if(!scope||scope.owner!==loadedOwner.current||scope.owner===row.player_id||!current()||c.signal.aborted)throw Error("Account changed");
   const result=await supabase.rpc("moderate_player_achievement",decision).setHeader("Authorization",scope.bearer).abortSignal(c.signal);
   await assertCurrentScope(scope);
   if(!current()||c.signal.aborted)throw Error("Account changed");
   if(!result.error&&result.data===true)notice=approve?"Achievement approved.":"Achievement rejected.";
   else if(result.error?.code==="42501")notice="Approved owner access is required.";
  }catch{/* The subsequent authorized read is the only refresh after an ambiguous write. */}
  finally{
   clearTimeout(timer);
   if(current()){request.current=null;void load(after,notice);}
  }
 }
 return <section className="dashboard-card" style={{marginTop:20}}>
  <h2>Player achievement review</h2>
  <p className="muted">Confirm the exact player, honor, and date against an official league, club, or award organizer record. An unverified player claim never publishes automatically.</p>
  <button className="btn dark" type="button" disabled={busy} onClick={()=>void load(null)}>{busy?"Checking…":"Refresh review queue"}</button>
  {message&&<p role="status">{message}</p>}
  {rows.map(row=>{
   const evidence=safeExternalEvidenceUrl(row.evidence_url),editing=draft?.id===row.id;
   return <article className="card" key={row.id} style={{marginTop:12,overflowWrap:"anywhere"}}>
    <p className="eyebrow">{row.kind} · {row.awarded_on}</p><h3>{row.title}</h3>
    <p>{row.awarding_body}</p><p>Player reference: {row.player_id}</p>
    {evidence?<p><a href={evidence} target="_blank" rel="noopener noreferrer">Open external evidence</a> <small>Untrusted external site</small></p>:<p>Unsafe evidence link blocked.</p>}
    {editing?<div style={{display:"grid",gap:10}}>
     <label>Decision note <textarea className="input" maxLength={500} disabled={busy} value={draft.note} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
     <label><input type="checkbox" disabled={busy||!evidence} checked={draft.confirmed} onChange={e=>setDraft({...draft,confirmed:e.target.checked})}/> I verified the exact claim against an official source.</label>
     <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
      <button className="btn" type="button" disabled={busy||!draft.note.trim()||!draft.confirmed||!evidence} onClick={()=>void decide(row,true)}>Approve achievement</button>
      <button className="btn dark" type="button" disabled={busy||!draft.note.trim()} onClick={()=>void decide(row,false)}>Reject claim</button>
      <button className="btn dark" type="button" disabled={busy} onClick={()=>setDraft(null)}>Cancel</button>
     </div>
    </div>:<button className="btn dark" type="button" disabled={busy} onClick={()=>setDraft({id:row.id,note:"",confirmed:false})}>Review claim</button>}
   </article>;
  })}
  {next&&<button className="btn dark" type="button" disabled={busy} onClick={()=>void load(next)}>Next page</button>}
 </section>;
}

"use client";
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import VerifiedAccountBoundary from "./VerifiedAccountBoundary";
import {supabase} from "../lib/supabase";
import {assertCurrentScope,verified} from "../lib/verified-scope";
import {achievementKinds,achievementLabels,achievementRpc,achievementStatusLabels,achievementSubmission,emptyAchievement,type Achievement,type AchievementDraft,type AchievementOperation,type OwnAchievement} from "../lib/achievements/player";

export default function PlayerAchievements({player,ownerView}:{player:string;ownerView:boolean}){
 return <VerifiedAccountBoundary><Panel key={player+":"+ownerView} player={player} ownerView={ownerView}/></VerifiedAccountBoundary>;
}
function Panel({player,ownerView}:{player:string;ownerView:boolean}){
 const [rows,setRows]=useState<Achievement[]>([]),[own,setOwn]=useState<OwnAchievement[]>([]);
 const [draft,setDraft]=useState<AchievementDraft>(emptyAchievement),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [next,setNext]=useState<string|null>(null),[confirm,setConfirm]=useState<string|null>(null),[loaded,setLoaded]=useState(false);
 const job=useRef<AbortController|null>(null),alive=useRef(false);
 const run=useCallback(async(op:AchievementOperation)=>{
  if(job.current)return;
  const c=new AbortController();job.current=c;const timer=setTimeout(()=>c.abort(),15000);
  const current=()=>alive.current&&job.current===c;
  const fetchFor=(scope:{bearer:string})=>(name:string,args:Record<string,unknown>,signal:AbortSignal)=>
   supabase.rpc(name,args).setHeader("Authorization",scope.bearer).abortSignal(signal);
  setBusy(true);setMessage("");setConfirm(null);
  if(op.kind==="list"){setLoaded(false);setOwn([]);setNext(null);}
  try{
   const scope=await verified();
   if(!scope||!current()||c.signal.aborted||(ownerView&&scope.owner!==player))return;
   if(op.kind!=="public"&&!ownerView)throw Error("Player access required.");
   const result=await achievementRpc(op,c.signal,fetchFor(scope));
   await assertCurrentScope(scope);
   if(!current()||c.signal.aborted)return;
   if(result.kind==="public")setRows(result.rows);
   else if(result.kind==="list"){
    setOwn(result.rows);setNext(result.rows.length===50?result.rows.at(-1)!.id:null);setLoaded(true);
   }else{
    if(result.kind==="submit")setDraft(emptyAchievement);
    else setOwn(list=>list.map(row=>row.id===result.id?{...row,status:"withdrawn"}:row));
    setMessage(result.kind==="submit"?"Achievement submitted for review.":"Achievement withdrawn.");
    if(!current()||c.signal.aborted)return;
    const saved=await achievementRpc({kind:"list"},c.signal,fetchFor(scope));
    await assertCurrentScope(scope);
    if(current()&&!c.signal.aborted&&saved.kind==="list"){setOwn(saved.rows);setNext(saved.rows.length===50?saved.rows.at(-1)!.id:null);}
   }
  }catch(error){if(current()&&ownerView)setMessage(error instanceof Error?error.message:"Unable to verify achievements.");}
  finally{clearTimeout(timer);if(current()){job.current=null;setBusy(false);}}
 },[ownerView,player]);
 useEffect(()=>{alive.current=true;void run(ownerView?{kind:"list"}:{kind:"public",player});return()=>{alive.current=false;job.current?.abort();job.current=null;};},[ownerView,player,run]);
 function submit(event:FormEvent){
  event.preventDefault();if(!loaded||busy)return;
  try{void run({kind:"submit",input:achievementSubmission(draft)});}
  catch(error){setMessage(error instanceof Error?error.message:"Check the achievement details.");}
 }
 if(!ownerView&&!rows.length)return null;
 return <section className="dashboard-card">
  <h2>{ownerView?"My achievements":"Verified achievements"}</h2>
  {ownerView&&<><p className="muted">Player claims stay private until staff verify an official result. No awards are added automatically.</p>
   <form onSubmit={submit} style={{display:"grid",gap:10}}>
    <label>Type <select disabled={busy} value={draft.kind} onChange={e=>setDraft({...draft,kind:e.target.value as AchievementDraft["kind"]})}>{achievementKinds.map(kind=><option key={kind} value={kind}>{achievementLabels[kind]}</option>)}</select></label>
    <label>Achievement <input className="input" required maxLength={100} disabled={busy} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
    <label>Awarding organization <input className="input" required maxLength={100} disabled={busy} value={draft.awardingBody} onChange={e=>setDraft({...draft,awardingBody:e.target.value})}/></label>
    <label>Award date <input className="input" type="date" required disabled={busy} value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
    <label>Official evidence link <input className="input" type="url" required maxLength={500} disabled={busy} value={draft.evidence} onChange={e=>setDraft({...draft,evidence:e.target.value})}/></label>
    <button className="btn" disabled={!loaded||busy}>Submit for review</button>
   </form>
   <button className="btn dark" type="button" disabled={busy} onClick={()=>void run({kind:"list"})}>Refresh status</button>
   {message&&<p role="status">{message}</p>}
   {own.map(row=><article className="card" key={row.id} style={{marginTop:10}}>
    <h3>{row.title}</h3><p>{row.body} · {row.date} · {achievementStatusLabels[row.status]}</p>
    {row.reviewNote&&<p>{row.reviewNote}</p>}
    {row.status==="pending"||row.status==="approved"?confirm===row.id?
     <div><p>Withdraw this claim? If it is approved, it will be removed from public view.</p><button type="button" className="btn dark" disabled={busy} onClick={()=>void run({kind:"withdraw",id:row.id})}>Confirm withdrawal</button> <button type="button" className="btn dark" onClick={()=>setConfirm(null)}>Cancel</button></div>
     :<button type="button" className="btn dark" disabled={busy} onClick={()=>setConfirm(row.id)}>Withdraw achievement</button>:null}
   </article>)}
   {next&&<button className="btn dark" disabled={busy} type="button" onClick={()=>void run({kind:"list",after:next})}>Next page</button>}
  </>}
  {!ownerView&&rows.map(row=><article key={row.id}><h3>{row.title}</h3><p>{row.body} · {row.date}</p></article>)}
 </section>;
}

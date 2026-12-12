"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {verified,assertCurrentScope} from "../../lib/verified-scope";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
import {parseReelSubmissions as parse,parseExactReelSource,confirmReelSubmissionReceipt,reelSubmissionId,reelProgressLabel,reelSourceHint,type ReelSubmission as Row} from "../../apps/mobile/src/native/reelSubmissionReceipts";
import {awaitAbortable} from "../../apps/mobile/src/native/awaitAbortable";
export default function ReelSubmissions(){
 return <main className="page-shell"><div className="page-container"><h1>Submit to HoopReels</h1><Link href="/account">Back to account</Link>{process.env.NEXT_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true"?<VerifiedAccountBoundary><Panel/></VerifiedAccountBoundary>:<p>Reel submissions are not available yet.</p>}</div></main>;
}
function Panel(){
 const [rows,setRows]=useState<Row[]|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null);
 const [target,setTarget]=useState<string|null>(null);
 useEffect(()=>{const values=new URLSearchParams(window.location.search).getAll("post");setTarget(values.length===1?reelSourceHint(values[0]):null);},[]);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function run(action:"list"|"submit"|"withdraw",post?:string){
  if(pending.current||action!=="list"&&!reelSubmissionId(post)||action==="submit"&&!consent)return;
  const c=new AbortController();pending.current=c;setBusy(true);setRows(null);setMessage("");
  const timer=window.setTimeout(()=>c.abort(),15000);
  const bounded=<T,>(task:()=>PromiseLike<T>)=>awaitAbortable(task,c.signal,"Reel request not confirmed. Refresh before retrying.");
  try{
   const scope=await bounded(()=>verified());if(!scope||c.signal.aborted)throw Error();
   async function call(a:string,p?:string){
    await bounded(()=>assertCurrentScope(scope!));if(c.signal.aborted)throw Error();
    const r=await bounded(()=>supabase.rpc("reel_submission_execute",{p_action:a,p_post:p??null,p_consent:a==="submit"}).setHeader("Authorization",scope!.bearer).abortSignal(c.signal));
    await bounded(()=>assertCurrentScope(scope!));if(r.error||c.signal.aborted||pending.current!==c)throw Error();
    return r.data;
   }
   if(action!=="list"){const ack=await call(action,post);if(!post||!confirmReelSubmissionReceipt(ack,post,action==="submit"?"pending_review":"withdrawn"))throw Error();setConsent(false);}
   const list=target?parseExactReelSource(await call("get",target),target):parse(await call("list"));
   if(action!=="list"&&!list.some(r=>r.post_id===post&&r.state===(action==="submit"?"pending_review":"withdrawn")))throw Error();
   setRows(list);setMessage(action==="submit"?"Submitted for review. Not published.":action==="withdraw"?"Submission withdrawn.":"");
  }catch{if(pending.current===c){setRows(null);setConsent(false);setMessage("Request not confirmed. Refresh before retrying.");}}
  finally{window.clearTimeout(timer);if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 return <section className="dashboard-card"><p>Select one of your approved permanent HoopFeed videos. Submitting requests review for Reel processing; it does not publish the video. Only submit material you have permission to share, including audio. You can withdraw your submission, including after approval. Approval does not guarantee playback.</p>
 <label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I confirm I have the necessary rights and consent to video processing and moderation by HoopCheck and its approved video provider.</label>
 <p><Link href="/feed#reel-source">Record or choose a Reel source in HoopFeed</Link></p>
 {target&&<p>Selected HoopFeed video. Only an eligible video returned for your account can be submitted. <button type="button" className="btn" disabled={busy} onClick={()=>{setTarget(null);setRows(null);setConsent(false);setMessage("");}}>Show all my videos</button></p>}
 <p><button type="button" className="btn" disabled={busy} onClick={()=>void run("list")}>{busy?"Checking…":target?"Check selected video":"Load my videos"}</button></p>
 {message&&<p role="status">{message}</p>}
 {rows?.length===0&&<p>{target?"Selected video unavailable for this account or not eligible.":"No eligible videos or submissions. Create a video post in HoopFeed first."}</p>}
 {rows?.map(row=><article className="card" key={row.post_id} style={{marginTop:12}}><strong>{row.caption||"Video post"}</strong><p>{new Date(row.created_at).toLocaleDateString()} · {reelProgressLabel(row)}</p>
 {row.state==="eligible"?<button type="button" className="btn" disabled={!consent||busy} onClick={()=>void run("submit",row.post_id)}>Submit for review</button>:row.state==="pending_review"?<button type="button" className="btn dark" disabled={busy} onClick={()=>void run("withdraw",row.post_id)}>Withdraw Reel submission</button>:null}</article>)}
 </section>;
}

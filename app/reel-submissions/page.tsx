"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {verified,assertCurrentScope} from "../../lib/verified-scope";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";
type Row={post_id:string;caption:string;created_at:string;state:"eligible"|"pending_review"|"withdrawn"};
const id=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
function parse(v:unknown):Row[]{
 if(!Array.isArray(v)||v.length>50||new Set(v.map(r=>r?.post_id)).size!==v.length||v.some(r=>!r||Object.keys(r).length!==4||!id(r.post_id)||typeof r.caption!=="string"||r.caption.length>160||typeof r.created_at!=="string"||!Number.isFinite(Date.parse(r.created_at))||!["eligible","pending_review","withdrawn"].includes(r.state)))throw Error();
 return v;
}
export default function ReelSubmissions(){
 return <main className="page-shell"><div className="page-container"><h1>Submit to HoopReels</h1><Link href="/account">Back to account</Link>{process.env.NEXT_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true"?<VerifiedAccountBoundary><Panel/></VerifiedAccountBoundary>:<p>Reel submissions are not available yet.</p>}</div></main>;
}
function Panel(){
 const [rows,setRows]=useState<Row[]|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function run(action:"list"|"submit"|"withdraw",post?:string){
  if(pending.current||action==="submit"&&!consent)return;
  const c=new AbortController();pending.current=c;setBusy(true);setRows(null);setMessage("");
  const timer=window.setTimeout(()=>c.abort(),15000);
  try{
   const scope=await verified();if(!scope||c.signal.aborted)throw Error();
   async function call(a:string,p?:string){
    await assertCurrentScope(scope!);if(c.signal.aborted)throw Error();
    const r=await supabase.rpc("reel_submission_execute",{p_action:a,p_post:p??null,p_consent:a==="submit"}).setHeader("Authorization",scope!.bearer).abortSignal(c.signal);
    await assertCurrentScope(scope!);if(r.error||c.signal.aborted||pending.current!==c)throw Error();
    return r.data;
   }
   if(action!=="list"){const ack=await call(action,post);if(ack?.post_id!==post||ack?.state!==(action==="submit"?"pending_review":"withdrawn"))throw Error();setConsent(false);}
   const list=parse(await call("list"));
   if(action!=="list"&&!list.some(r=>r.post_id===post&&r.state===(action==="submit"?"pending_review":"withdrawn")))throw Error();
   setRows(list);setMessage(action==="submit"?"Submitted for review. Not published.":action==="withdraw"?"Submission withdrawn.":"");
  }catch{if(pending.current===c){setRows(null);setConsent(false);setMessage("Request not confirmed. Refresh before retrying.");}}
  finally{window.clearTimeout(timer);if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 return <section className="dashboard-card"><p>Select one of your approved permanent HoopFeed videos. Submitting requests review for Reel processing; it does not publish the video. Only submit material you have permission to share, including audio. You can withdraw a pending submission.</p>
 <label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I confirm I have the necessary rights and consent to video processing and moderation by HoopCheck and its approved video provider.</label>
 <p><button type="button" className="btn" disabled={busy} onClick={()=>void run("list")}>{busy?"Checking…":"Load my videos"}</button></p>
 {message&&<p role="status">{message}</p>}
 {rows?.length===0&&<p>No eligible videos or submissions. Create a video post in HoopFeed first.</p>}
 {rows?.map(row=><article className="card" key={row.post_id} style={{marginTop:12}}><strong>{row.caption||"Video post"}</strong><p>{new Date(row.created_at).toLocaleDateString()} · {row.state.replaceAll("_"," ")}</p>
 {row.state==="eligible"?<button type="button" className="btn" disabled={!consent||busy} onClick={()=>void run("submit",row.post_id)}>Submit for review</button>:row.state==="pending_review"?<button type="button" className="btn dark" disabled={busy} onClick={()=>void run("withdraw",row.post_id)}>Withdraw submission</button>:null}</article>)}
 </section>;
}

"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import VerifiedAccountBoundary from "./VerifiedAccountBoundary";
type Row={post_id:string;fence:string;source_sha256:string;asset_id:string;decision:"pending"|"approved"|"rejected";revoked:boolean};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
function parse(data:unknown):Row[]{
 if(!Array.isArray(data)||data.length>10||new Set(data.map(r=>r?.post_id)).size!==data.length||data.some(r=>!r||Object.keys(r).length!==6||!uuid(r.post_id)||!uuid(r.fence)||typeof r.source_sha256!=="string"||! /^[0-9a-f]{64}$/.test(r.source_sha256)||typeof r.asset_id!=="string"||! /^[A-Za-z0-9_-]{8,120}$/.test(r.asset_id)||!["pending","approved","rejected"].includes(r.decision)||typeof r.revoked!=="boolean"))throw Error();
 return data;
}
export default function ReviewedReelPanel(){
 return process.env.NEXT_PUBLIC_HOOPCHECK_REEL_REVIEW_ENABLED==="true"?<VerifiedAccountBoundary><Panel/></VerifiedAccountBoundary>:null;
}
function Panel(){
 const [rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [checks,setChecks]=useState<Record<string,{visual?:boolean;audio?:boolean;rights?:boolean}>>({});
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function run(action:"queue"|"approve"|"reject"|"revoke",row?:Row){
  if(pending.current||action!=="queue"&&!row)return;
  const marks=row?checks[row.post_id]:undefined;
  if(action==="approve"&&(!marks?.visual||!marks.audio||!marks.rights))return;
  const c=new AbortController();pending.current=c;setBusy(true);setRows([]);setMessage("");
  const timer=window.setTimeout(()=>c.abort(),15000);
  try{
   const scope=await verified();if(!scope||c.signal.aborted)throw Error();
   const call=async(a:string,r?:Row)=>{
    await assertCurrentScope(scope);
    if(c.signal.aborted)throw Error();
    const result=await supabase.rpc("review_reel_submission",{p_action:a,p_post:r?.post_id??null,p_fence:r?.fence??null,p_sha:r?.source_sha256??null,p_asset:r?.asset_id??null,p_visual:a==="approve"&&marks?.visual===true,p_audio:a==="approve"&&marks?.audio===true,p_rights:a==="approve"&&marks?.rights===true}).setHeader("Authorization",scope.bearer).abortSignal(c.signal);
    await assertCurrentScope(scope);
    if(result.error||c.signal.aborted||pending.current!==c)throw Error();
    return result.data;
   };
   if(action!=="queue"){
    const ack=await call(action,row);
    if(ack?.post_id!==row?.post_id||ack?.decision!==(action==="approve"?"approved":action==="reject"?"rejected":"revoked"))throw Error();
   }
   const list=parse(await call("queue"));
   if(action!=="queue"&&!list.some(r=>r.post_id===row?.post_id&&(action==="revoke"?r.revoked:r.decision===(action==="approve"?"approved":"rejected"))))throw Error();
   setRows(list);setChecks({});setMessage(action==="queue"?(list.length?"":"No matching review records."):"Decision confirmed.");
  }catch{if(pending.current===c){setRows([]);setChecks({});setMessage("Review not confirmed. Refresh before retrying.");}}
  finally{window.clearTimeout(timer);if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 return <section className="dashboard-card"><h2>HoopReels human review</h2>
 <p>Open the exact asset in the independently authorized Mux dashboard. Review the entire video and audio, confirm media rights and the matching approved post. An automated result alone is not sufficient. Revocation stops new catalog access; previously issued tokens may last until expiry.</p>
 <button type="button" className="btn" disabled={busy} onClick={()=>void run("queue")}>{busy?"Checking…":"Refresh review queue"}</button>
 {message&&<p role="status">{message}</p>}
 {rows.map(row=><article key={row.post_id} className="card" style={{marginTop:12}}><p>Post: {row.post_id}</p><p>Asset: {row.asset_id}</p><p>Source digest: {row.source_sha256}</p><p>{row.revoked?"revoked":row.decision}</p>
 {row.decision==="pending"?<>{(["visual","audio","rights"] as const).map(field=><label key={field} style={{display:"block"}}><input type="checkbox" disabled={busy} checked={checks[row.post_id]?.[field]===true} onChange={e=>setChecks(s=>({...s,[row.post_id]:{...s[row.post_id],[field]:e.target.checked}}))}/> {field==="visual"?"Complete visual review passed":field==="audio"?"Complete audio review passed, or no audio":"Rights and exact source match confirmed"}</label>)}<button type="button" className="btn" disabled={busy||!checks[row.post_id]?.visual||!checks[row.post_id]?.audio||!checks[row.post_id]?.rights} onClick={()=>void run("approve",row)}>Approve for held publication</button> <button type="button" className="btn dark" disabled={busy} onClick={()=>void run("reject",row)}>Reject</button></>:row.decision==="approved"&&!row.revoked?<button type="button" className="btn dark" disabled={busy} onClick={()=>void run("revoke",row)}>Revoke approval</button>:null}
 </article>)}
 </section>;
}

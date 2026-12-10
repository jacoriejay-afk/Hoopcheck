"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import VerifiedAccountBoundary from "../../../components/VerifiedAccountBoundary";
import {verified,assertCurrentScope} from "../../../lib/verified-scope";
import {parseArenaExport,parseArenaDeleted,arenaExportText,type ArenaPrivacyAction,type ArenaExportPage} from "../../../apps/mobile/src/native/arenaPrivacy";
const enabled=process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true";
function savePage(page:ArenaExportPage){
 const url=URL.createObjectURL(new Blob([arenaExportText(page)],{type:"application/json"}));
 try{const link=document.createElement("a");link.href=url;link.download="hoopcheck-self-attendance.json";link.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
export default function AttendancePrivacyPage(){return <VerifiedAccountBoundary>{enabled?<PrivacyPanel/>:<p>Attendance privacy is unavailable. <Link href="/privacy-center">Privacy Request Center</Link></p>}</VerifiedAccountBoundary>;}
function PrivacyPanel(){
 const [page,setPage]=useState<ArenaExportPage|null>(null),[message,setMessage]=useState(""),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false);
 const [selected,setSelected]=useState<string|null>(null);
 const pending=useRef<AbortController|null>(null),owner=useRef<string|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;owner.current=null;},[]);
 async function run(action:ArenaPrivacyAction|"save"){
  if(pending.current)return;
  if(action!=="save"&&((action.action==="delete_one"&&(selected!==action.gameId||!page?.records.some(record=>record.gameId===action.gameId)))||(action.action==="delete_all"&&!confirm)))return;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  pending.current=controller;setBusy(true);setMessage("");setSelected(null);setConfirm(false);
  try{
   const scope=await verified();
   if(!scope||(owner.current&&owner.current!==scope.owner))throw Error("Session changed");
   await assertCurrentScope(scope);
   if(controller.signal.aborted||pending.current!==controller)throw Error("Cancelled");
   owner.current=scope.owner;
   if(action==="save"){if(!page)throw Error("No page");savePage(page);setMessage("Export page prepared for download.");return;}
   const response=await fetch("/api/native2/arena-self-privacy",{method:"POST",headers:{Authorization:scope.bearer,"Content-Type":"application/json"},body:JSON.stringify(action),signal:controller.signal,cache:"no-store",redirect:"error"});
   if(!response.ok||response.redirected)throw Error("Unavailable");
   const data=await response.json();await assertCurrentScope(scope);
   if(controller.signal.aborted||pending.current!==controller)throw Error("Cancelled");
   if(action.action==="export"){setPage(parseArenaExport(data,action.after));setMessage("Export page ready. Download each page before continuing.");}
   else{const count=parseArenaDeleted(data,action.action==="delete_one");setPage(null);setConfirm(false);setMessage(count+" self-reported attendance records removed. Public posts and verified attendance are unchanged.");}
  }catch{if(pending.current===controller){setPage(null);setConfirm(false);setMessage("Action could not be confirmed. Reload your export before retrying.");}}
  finally{clearTimeout(timer);if(pending.current===controller){pending.current=null;setBusy(false);}}
 }
 return <main className="page-shell"><div className="page-container space-y-4">
  <h1>Self-reported attendance privacy</h1><p>Export or remove your own self-reported attendance. No membership purchase is required. Verified attendance and existing HoopFeed posts are not included.</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"export"})}>Load first export page</button>
  {page&&<section className="card space-y-2"><p>{page.records.length} records · {page.hasMore?"More pages available":"Last page"}</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void run("save")}>Download this JSON page</button>
  <h2>Remove individual records</h2>
  <p>Choose a record by its game ID and recorded time. Removing a record does not remove a published HoopFeed post.</p>
  {page.records.length===0?<p>No records on this page.</p>:<ul className="space-y-3">{page.records.map(record=><li key={record.gameId} className="rounded-xl border border-current/15 p-3">
    <p>{new Date(record.recordedAt).toLocaleString()} · Self-reported / unverified</p><p className="break-all text-sm">Game ID: {record.gameId}</p>
    {selected===record.gameId?<div className="space-y-2"><p>Remove this one private attendance record?</p><button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"delete_one",gameId:record.gameId,confirm:true})}>Confirm removal</button><button type="button" className="btn" disabled={busy} onClick={()=>setSelected(null)}>Cancel</button></div>:<button type="button" className="btn" disabled={busy} onClick={()=>{setSelected(record.gameId);setConfirm(false);}}>Select for removal</button>}
  </li>)}</ul>}

  {page.nextCursor&&<button type="button" className="btn" disabled={busy} onClick={()=>void run({action:"export",after:page.nextCursor!})}>Next page</button>}
  </section>}
  <section className="card space-y-2"><h2>Remove all self-reported attendance</h2><p>This removes your private history. It does not delete published posts, verified attendance or short-lived abuse counters.</p>
  <label><input type="checkbox" checked={confirm} disabled={busy} onChange={e=>{setConfirm(e.target.checked);setSelected(null);}}/> I understand and want to remove my self-reported history.</label>
  <button className="btn" type="button" disabled={busy||!confirm} onClick={()=>void run({action:"delete_all",confirm:true})}>Remove my history</button></section>
  {message&&<p role="status">{message}</p>}<Link href="/privacy-center">Other privacy requests</Link>
 </div></main>;
}

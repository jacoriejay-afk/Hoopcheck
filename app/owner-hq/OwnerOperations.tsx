"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../../lib/supabase";
import {ownerSettings} from "../../lib/admin-ops/owner-settings";
import {validateAnnouncement} from "../../lib/admin-ops/announcement";
type Settings=Awaited<ReturnType<typeof ownerSettings>>;
type Op=Parameters<typeof ownerSettings>[2];
export default function OwnerOperations({uid}:{uid:string}){
 const [settings,setSettings]=useState<Settings|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const live=useRef(false),pending=useRef<AbortController|null>(null);
 async function run(op:Op){
  if(!live.current||pending.current)return;
  const c=new AbortController();pending.current=c;const timer=setTimeout(()=>c.abort(),30000);
  setBusy(true);setStatus("");
  try{const result=await ownerSettings(supabase,uid,op,c.signal);if(live.current&&pending.current===c&&!c.signal.aborted){setSettings(result);setStatus(op.kind==="load"?"Settings loaded.":"Saved and verified.");}}
  catch{if(live.current&&pending.current===c){setSettings(null);setStatus("Settings unavailable or change not confirmed. Verify owner MFA and reload.");}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(live.current)setBusy(false);}}
 }
 useEffect(()=>{live.current=true;void run({kind:"load"});
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||event==="USER_UPDATED"||!session||session.user.id!==uid){live.current=false;pending.current?.abort();pending.current=null;setSettings(null);setBusy(false);setStatus("Verify account again.");}});
 return()=>{live.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 // keyed by owner
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[uid]);
 const a=settings?.announcement,r=settings?.runtime;
 return <section className="dashboard-card" style={{display:"grid",gap:12}}><h2>Owner operations</h2><p>Publish announcements and manage new post availability. Changes require verified owner MFA and confirmation.</p>
 {settings&&a&&r&&<>
 <h3>Home announcement</h3><label><input type="checkbox" checked={a.enabled} disabled={busy} onChange={e=>setSettings({...settings,announcement:{...a,enabled:e.target.checked}})}/> Show announcement</label>
 <label>Title<input maxLength={100} value={a.title} disabled={busy} onChange={e=>setSettings({...settings,announcement:{...a,title:e.target.value}})}/></label>
 <label>Message<textarea maxLength={500} value={a.body} disabled={busy} onChange={e=>setSettings({...settings,announcement:{...a,body:e.target.value}})}/></label>
 <button className="btn" disabled={busy||!!validateAnnouncement(a)} onClick={()=>{if(window.confirm(a.enabled?"Publish announcement?":"Hide announcement?"))void run({kind:"announcement",value:a});}}>Save announcement</button>
 <h3>Feature maintenance</h3><p>Pause creation of new HoopFeed or FanFeed posts. Existing posts, account access and billing remain available.</p>
 <label><input type="checkbox" checked={r.feed_publication_paused} disabled={busy} onChange={e=>setSettings({...settings,runtime:{...r,feed_publication_paused:e.target.checked}})}/> Pause new HoopFeed posts</label>
 <label><input type="checkbox" checked={r.fan_feed_publication_paused} disabled={busy} onChange={e=>setSettings({...settings,runtime:{...r,fan_feed_publication_paused:e.target.checked}})}/> Pause new FanFeed posts</label>
 <button className="btn" disabled={busy} onClick={()=>{if(window.confirm("Apply post availability changes?"))void run({kind:"runtime",value:r});}}>Save maintenance settings</button></>}
 <button className="btn" disabled={busy} onClick={()=>void run({kind:"load"})}>{busy?"Checking…":"Reload settings"}</button><p role="status">{status}</p></section>;
}

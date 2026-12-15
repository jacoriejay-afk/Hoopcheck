"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {healthLabel,isFreshHealth,type HealthSnapshot} from "../../lib/adminSystemHealth";
import {readAdminSystemHealth} from "../../lib/adminSystemHealthClient";
export default function AdminSystemHealth({uid}:{uid:string}) {
 const [snapshot,setSnapshot]=useState<HealthSnapshot|null>(null),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;let accountValid=true;let ctrl:AbortController|undefined;let deadline:ReturnType<typeof setTimeout>|undefined;
  const clear=()=>{ctrl?.abort();clearTimeout(deadline);if(active)setSnapshot(null);};
  async function refresh(){if(!accountValid)return;clear();const request=new AbortController();ctrl=request;deadline=setTimeout(()=>request.abort(),12000);
   try{const next=await readAdminSystemHealth(supabase,uid,"",request.signal);if(active&&!request.signal.aborted&&ctrl===request)setSnapshot(next);}catch{if(active&&ctrl===request)setSnapshot(null);}finally{if(ctrl===request)clearTimeout(deadline);}
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||session?.user.id!==uid||event==="USER_UPDATED"){accountValid=false;clear();}});
  const focus=()=>{if(document.visibilityState==="visible")void refresh();else clear();};
  document.addEventListener("visibilitychange",focus);const timer=setInterval(focus,30000);focus();
  return()=>{active=false;clear();clearInterval(timer);subscription.unsubscribe();document.removeEventListener("visibilitychange",focus);};
 },[uid,revision]);
 const current=snapshot&&isFreshHealth(snapshot.checkedAt)?snapshot:null;
 return <section className="dashboard-card hc-admin-inbox" aria-label="System health"><div className="hc-admin-toolbar"><h2>System health</h2><button className="btn" onClick={()=>setRevision(v=>v+1)}>Check now</button></div>
 <p role="status">Web API: {healthLabel(current?.web.state??"unknown")}</p><p>Authenticated database read: {healthLabel(current?.database??"unknown")}</p><p>High-priority billing support tickets: {current?.billingTickets??"Not confirmed"} <Link href="/admin/support">Open queue</Link></p>
 {current?.web.state==="unavailable"&&<p role="alert">Web API check failed. Verify connectivity and service status before declaring an outage.</p>}
 <p className="muted">{current?`Checked ${new Date(current.checkedAt).toLocaleTimeString()}`:"No fresh result"}. Foreground checks only. Billing, media, push and live-score provider health are not verified by these checks.</p></section>;
}

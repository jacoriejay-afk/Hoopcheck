"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { ADMIN_ALERT_FILTERS, ADMIN_ALERT_LABELS, parseAdminAlertFilter, type AdminAlertFilter } from "../../lib/admin-ops/alert-preferences";
import { countPreferredAdminAlerts, loadAdminAlertPreference, saveAdminAlertPreference } from "../../lib/admin-ops/alert-client";
export default function AdminAlertPreference({uid}:{uid:string}) {
  const [count,setCount]=useState<number|null>(null);
  const [value,setValue]=useState<AdminAlertFilter|null>(null),[status,setStatus]=useState("Loading saved alert preference…"),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
  const epoch=useRef(0), pending=useRef<AbortController|null>(null), lock=useRef(false);
  useEffect(()=>{
    const generation=++epoch.current;setValue(null);setCount(null);setStatus("Loading saved alert preference…");
    const ctrl=new AbortController();pending.current=ctrl;
    const timer=setTimeout(()=>ctrl.abort(),12000);
    const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(["SIGNED_OUT","SIGNED_IN","USER_UPDATED"].includes(event)){++epoch.current;pending.current?.abort();setValue(null);setCount(null);setBusy(false);setStatus("Session changed. Reload preferences.");}});
    void loadAdminAlertPreference(supabase,uid,ctrl.signal).then(async v=>{const n=await countPreferredAdminAlerts(supabase,uid,v,ctrl.signal);if(generation===epoch.current&&!ctrl.signal.aborted){setValue(v);setCount(n);setStatus("Saved preference loaded.");}}).catch(()=>{if(generation===epoch.current)setStatus("Preference unavailable. All urgent alerts remain visible.");}).finally(()=>clearTimeout(timer));
    return()=>{++epoch.current;pending.current?.abort();clearTimeout(timer);subscription.unsubscribe();};
  },[uid,revision]);
  async function save(){
    if(!value||lock.current)return;lock.current=true;setBusy(true);setStatus("Saving…");
    const generation=epoch.current,ctrl=new AbortController();pending.current?.abort();pending.current=ctrl;const timer=setTimeout(()=>ctrl.abort(),12000);
    try{const confirmed=await saveAdminAlertPreference(supabase,uid,value,ctrl.signal);const count=await countPreferredAdminAlerts(supabase,uid,confirmed,ctrl.signal);if(generation===epoch.current&&!ctrl.signal.aborted){setValue(confirmed);setCount(count);setStatus("Saved across devices. Urgent alerts always remain visible.");}}
    catch{if(generation===epoch.current){setValue(null);setCount(null);setStatus("Save not confirmed. Reload before retrying.");}}
    finally{clearTimeout(timer);lock.current=false;if(generation===epoch.current)setBusy(false);}
  }
  return <div className="hc-admin-search"><strong>Default alert view</strong><p className="muted">Applies to this staff account on website, iOS and Android. Not a push notification setting.</p>{value!==null&&<><label>Default view<select disabled={busy} value={value} onChange={e=>{const next=parseAdminAlertFilter(e.target.value);if(next){setValue(next);setCount(null);}}}>{ADMIN_ALERT_FILTERS.map(v=><option key={v} value={v}>{ADMIN_ALERT_LABELS[v]}</option>)}</select></label><button className="btn" disabled={busy} onClick={()=>void save()}>Save preference</button></>}<p>{count===null?"Filtered count unavailable":`${count} matching active priority alerts`}</p><p role="status">{status}</p><button className="btn" disabled={busy} onClick={()=>setRevision(v=>v+1)}>Reload preference</button></div>;
}

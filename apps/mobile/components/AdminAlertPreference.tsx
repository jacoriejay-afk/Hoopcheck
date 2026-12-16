import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { ADMIN_ALERT_FILTERS, ADMIN_ALERT_LABELS, type AdminAlertFilter } from "../../../lib/admin-ops/alert-preferences";
import { countPreferredAdminAlerts, loadAdminAlertPreference, saveAdminAlertPreference } from "../../../lib/admin-ops/alert-client";
export function AdminAlertPreference({uid}:{uid:string}){
 const t=useEntryTheme();const [value,setValue]=useState<AdminAlertFilter|null>(null),[count,setCount]=useState<number|null>(null),[status,setStatus]=useState(""),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const epoch=useRef(0),pending=useRef<AbortController|null>(null),lock=useRef(false);
 useEffect(()=>{
  const generation=++epoch.current;setValue(null);setCount(null);setStatus("Loading alert preference…");
  const ctrl=new AbortController();pending.current=ctrl;const timer=setTimeout(()=>ctrl.abort(),12000);
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(["SIGNED_OUT","SIGNED_IN","USER_UPDATED"].includes(event)){++epoch.current;pending.current?.abort();setValue(null);setCount(null);setBusy(false);setStatus("Session changed. Reload preferences.");}});
  void (async()=>{try{const v=await loadAdminAlertPreference(supabase,uid,ctrl.signal);const n=await countPreferredAdminAlerts(supabase,uid,v,ctrl.signal);if(generation===epoch.current&&!ctrl.signal.aborted){setValue(v);setCount(n);setStatus("Saved preference loaded.");}}catch{if(generation===epoch.current)setStatus("Preference unavailable. Use the full priority queue.");}finally{clearTimeout(timer);}})();
  return()=>{++epoch.current;pending.current?.abort();clearTimeout(timer);subscription.unsubscribe();};
 },[uid,revision]);
 async function save(){
  if(!value||lock.current)return;lock.current=true;setBusy(true);setCount(null);setStatus("Saving…");const generation=epoch.current,ctrl=new AbortController();pending.current?.abort();pending.current=ctrl;const timer=setTimeout(()=>ctrl.abort(),12000);
  try{const v=await saveAdminAlertPreference(supabase,uid,value,ctrl.signal);const n=await countPreferredAdminAlerts(supabase,uid,v,ctrl.signal);if(generation===epoch.current&&!ctrl.signal.aborted){setValue(v);setCount(n);setStatus("Saved across devices.");}}
  catch{if(generation===epoch.current){setValue(null);setCount(null);setStatus("Save not confirmed. Reload before retrying.");}}finally{clearTimeout(timer);lock.current=false;if(generation===epoch.current)setBusy(false);}
 }
 return <View style={{gap:8,paddingVertical:12}}><Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700"}}>Default alert view</Text><Text style={{color:t.muted}}>Urgent alerts are always included. This does not enable background push notifications.</Text>{value!==null&&<>{ADMIN_ALERT_FILTERS.map(v=><Pressable key={v} accessibilityRole="radio" accessibilityState={{checked:value===v,disabled:busy}} disabled={busy} onPress={()=>{setValue(v);setCount(null);}} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.foreground}}>{value===v?"✓ ":""}{ADMIN_ALERT_LABELS[v]}</Text></Pressable>)}<Pressable accessibilityRole="button" disabled={busy} onPress={()=>void save()} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent,fontWeight:"700"}}>Save alert preference</Text></Pressable></>}<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{count===null?"Filtered count unavailable":`${count} matching active priority alerts`}</Text><Text accessibilityRole="alert" style={{color:t.muted}}>{status}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>setRevision(v=>v+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent}}>Reload preference and count</Text></Pressable></View>;
}

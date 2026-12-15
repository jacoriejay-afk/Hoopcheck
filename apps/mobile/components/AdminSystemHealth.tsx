import {useEffect,useState} from "react";
import {AppState,Pressable,Text,View} from "react-native";
import {supabase} from "../src/lib/supabase";
import {useEntryTheme} from "../src/theme";
import {healthLabel,isFreshHealth,type HealthSnapshot} from "../../../lib/adminSystemHealth";
import {readAdminSystemHealth} from "../../../lib/adminSystemHealthClient";
export function AdminSystemHealth({uid}:{uid:string}){
 const t=useEntryTheme();const [snapshot,setSnapshot]=useState<HealthSnapshot|null>(null),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;let accountValid=true;let ctrl:AbortController|undefined;let deadline:ReturnType<typeof setTimeout>|undefined;
  const clear=()=>{ctrl?.abort();clearTimeout(deadline);if(active)setSnapshot(null);};
  async function refresh(){if(!accountValid)return;clear();const request=new AbortController();ctrl=request;deadline=setTimeout(()=>request.abort(),12000);
   try{const next=await readAdminSystemHealth(supabase,uid,"https://hoopcheck.online",request.signal);if(active&&!request.signal.aborted&&ctrl===request)setSnapshot(next);}catch{if(active&&ctrl===request)setSnapshot(null);}finally{if(ctrl===request)clearTimeout(deadline);}
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||session?.user.id!==uid||event==="USER_UPDATED"){accountValid=false;clear();}});
  const focus=()=>{if(AppState.currentState==="active")void refresh();else clear();};
  const sub=AppState.addEventListener("change",focus);const timer=setInterval(focus,30000);focus();
  return()=>{active=false;clear();clearInterval(timer);subscription.unsubscribe();sub.remove();};
 },[uid,revision]);
 const current=snapshot&&isFreshHealth(snapshot.checkedAt)?snapshot:null;
 return <View style={{gap:8,borderColor:t.border,borderBottomWidth:1,paddingVertical:12}}><Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700",fontSize:18}}>System health</Text>
 <Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>Web API: {healthLabel(current?.web.state??"unknown")}</Text><Text style={{color:t.foreground}}>Authenticated database read: {healthLabel(current?.database??"unknown")}</Text><Text style={{color:t.foreground}}>High-priority billing support tickets: {current?.billingTickets??"Not confirmed"}</Text>
 {current?.web.state==="unavailable"&&<Text accessibilityRole="alert" style={{color:t.foreground}}>Web API check failed. Verify connectivity before declaring an outage.</Text>}
 <Text style={{color:t.muted}}>{current?`Checked ${new Date(current.checkedAt).toLocaleTimeString()}`:"No fresh result"}. Foreground checks only. Other providers are not verified.</Text><Pressable accessibilityRole="button" onPress={()=>setRevision(v=>v+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent,fontWeight:"700"}}>Check now</Text></Pressable></View>;
}

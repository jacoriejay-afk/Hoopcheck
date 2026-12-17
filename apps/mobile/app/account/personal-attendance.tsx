import { useSafeAreaInsets } from "react-native-safe-area-context";
import {useEffect,useRef,useState} from "react";
import { Platform, ScrollView, TextInput, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {Stack} from "expo-router";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {Button} from "../../src/primitives";
import {readWithDeadline} from "../../src/native/readDeadline";
import {awaitAbortable} from "../../src/native/awaitAbortable";
const enabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true";
const privacyEnabled=enabled||process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED==="true";
import { arenaApiEndpoint } from "../../src/native/arenaApiEndpoint";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
type Entry={id:string;attendedOn:string;gameLabel:string;venueLabel:string;recordedAt:string;consent?:boolean};
type Cursor={beforeAt:string;beforeId:string};
export default function PersonalAttendance(){
 const {account,loading}=useNativeAccount(),active=useActiveScreen(),t=useEntryTheme(),insets=useSafeAreaInsets();
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12,paddingBottom:Platform.OS==="ios"?insets.bottom+100:16}}>
  <Stack.Screen options={{title:"Personal Check-in"}}/>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:24,fontWeight:"800"}}>Personal Check-in</Text>
  <Text style={{color:t.muted}}>Private, unverified attendance. No listed game or GPS required. Does not affect Trust Scores or badges.</Text>
  {active&&account&&privacyEnabled?<Journal key={account.user.id} owner={account.user.id} canWrite={enabled&&account.features.canUseLiveGameHub&&["player","fan"].includes(account.user.accountType)}/>:<Text style={{color:t.muted}}>{loading?"Checking attendance eligibility…":!privacyEnabled?"Personal attendance is not enabled in this release.":"Sign in to access private attendance."}</Text>}
 </ScrollView>;
}
function Journal({owner,canWrite}:{owner:string;canWrite:boolean}){
 const t=useEntryTheme();
 const [day,setDay]=useState(""),[game,setGame]=useState(""),[venue,setVenue]=useState(""),[consent,setConsent]=useState(false);
 const [entries,setEntries]=useState<Entry[]>([]),[historyLoaded,setHistoryLoaded]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(false);
 const [cursor,setCursor]=useState<Cursor|null>(null),[confirmDelete,setConfirmDelete]=useState<string|null>(null),[exportJson,setExportJson]=useState("");
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function request(action:"history"|"record"|"delete"|"export",id?:string){
  if(action==="delete"&&(!id||confirmDelete!==id))return;
  if(pending.current||action==="record"&&(!canWrite||!consent||uncertain||!/^\d{4}-\d{2}-\d{2}$/.test(day)))return;
  const controller=new AbortController();pending.current=controller;setBusy(true);setMessage("");setExportJson("");
  const timer=setTimeout(()=>controller.abort(),15000);
  const current=()=>pending.current===controller;
  let attempted=false;
  try{
   const initial=await readWithDeadline(()=>supabase.auth.getSession()),token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||token.length>8192||/\s/.test(token)||!current()||controller.signal.aborted)throw Error("Session changed");
   attempted=action==="record";
   const target=arenaApiEndpoint(action==="record"?"arena-personal-checkin":"arena-personal-privacy");
   const payload=action==="record"?{action,attendedOn:day,gameLabel:game.trim(),venueLabel:venue.trim(),consent:true}:action==="delete"?{action,id}:action==="export"&&cursor?{action:"export",...cursor}:{action:"export"};
   const response=await awaitAbortable(()=>firstPartyJsonFetch(target,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload),cache:"no-store",redirect:"error",signal:controller.signal}),controller.signal,"Personal check-in unavailable");
   if(!response.ok||response.redirected||response.url!==target)throw Error("Unavailable");
   const data=await awaitAbortable(()=>response.json(),controller.signal,"Personal check-in unavailable");
   const confirmed=await readWithDeadline(()=>supabase.auth.getSession());
   if(confirmed.error||confirmed.data.session?.user.id!==owner||confirmed.data.session?.access_token!==token||!current()||controller.signal.aborted||data?.mode!=="personal_unverified")throw Error("Session changed");
   if(action==="history"||action==="export"){
    if(!Array.isArray(data.entries)||data.entries.length>100||!data.entries.every((e:Entry)=>typeof e.id==="string"&&typeof e.attendedOn==="string"&&typeof e.gameLabel==="string"&&typeof e.venueLabel==="string"&&typeof e.recordedAt==="string"&&e.consent===true))throw Error("Invalid history");
    const next=data.nextCursor;
    if(next!==null&&(!next||typeof next.beforeAt!=="string"||typeof next.beforeId!=="string"))throw Error("Invalid cursor");
    setEntries(data.entries);setHistoryLoaded(true);setCursor(next);setConfirmDelete(null);setUncertain(false);
    if(action==="export")setExportJson(JSON.stringify({mode:"personal_unverified",entries:data.entries,nextCursor:next},null,2));
    setMessage(next?"Page loaded. Export this page or load the next one.":"Private attendance page loaded.");
   }else if(action==="delete"){
    if(data.deleted!==true)throw Error("Deletion unconfirmed");
    setEntries(previous=>previous.filter(e=>e.id!==id));setConfirmDelete(null);setCursor(null);setMessage("Attendance record deleted. Refresh to reconcile history.");
   }else{
    if(typeof data.id!=="string")throw Error("Invalid receipt");
    setConsent(false);setGame("");setVenue("");setMessage("Personal attendance saved — unverified. Refresh history to view it.");
   }
  }catch{
   if(current()){
    if(attempted){setUncertain(true);setConsent(false);setMessage("Save not confirmed. Refresh history before retrying.");}
    else{setEntries([]);setHistoryLoaded(false);setCursor(null);setConfirmDelete(null);setMessage(action==="delete"?"Deletion not confirmed. Refresh history before retrying.":"Could not load private history.");}
   }
  }finally{clearTimeout(timer);if(current()){pending.current=null;setBusy(false);}}
 }
 const inputStyle={borderWidth:1,borderColor:t.border,borderRadius:10,padding:12,color:t.foreground};
 return <View style={{gap:12}}>
  {canWrite?<View style={{gap:8}}>
   <Text style={{color:t.foreground}}>Attendance date (YYYY-MM-DD)</Text>
   <TextInput accessibilityLabel="Attendance date" value={day} onChangeText={setDay} maxLength={10} editable={!busy} placeholder="YYYY-MM-DD" placeholderTextColor={t.muted} style={inputStyle}/>
   <TextInput accessibilityLabel="Game or teams, optional" value={game} onChangeText={setGame} maxLength={120} editable={!busy} placeholder="Game or teams (optional)" placeholderTextColor={t.muted} style={inputStyle}/>
   <TextInput accessibilityLabel="Arena, optional" value={venue} onChangeText={setVenue} maxLength={120} editable={!busy} placeholder="Arena (optional)" placeholderTextColor={t.muted} style={inputStyle}/>
   <Button secondary disabled={busy} onPress={()=>setConsent(v=>!v)}>{consent?"Consent confirmed — tap to revoke":"I attended and consent to private recording"}</Button>
   <Button disabled={busy||uncertain||!consent||!/^\d{4}-\d{2}-\d{2}$/.test(day)} onPress={()=>void request("record")}>Save personal attendance</Button>
  </View>:<Text style={{color:t.muted}}>{enabled?"New check-ins require an eligible player or fan membership.":"New check-ins are currently disabled. Private history and deletion remain available."}</Text>}
  <Button secondary disabled={busy} onPress={()=>void request("history")}>Refresh private history</Button>
  <Button secondary disabled={busy||!historyLoaded} onPress={()=>setExportJson(JSON.stringify({mode:"personal_unverified",entries},null,2))}>Prepare displayed page for export</Button>
  {cursor?<Button secondary disabled={busy} onPress={()=>void request("export")}>Export next page</Button>:null}
  {exportJson?<View style={{gap:8}}><Text style={{color:t.muted}}>Private export — select and copy this page.</Text><Text selectable style={{color:t.foreground}}>{exportJson}</Text><Button secondary onPress={()=>setExportJson("")}>Close export</Button></View>:null}
  {entries.map(e=><View key={e.id} style={{borderWidth:1,borderColor:t.border,borderRadius:10,padding:12,gap:4}}>
   <Text style={{color:t.foreground,fontWeight:"700"}}>{e.gameLabel||"Personal attendance"}</Text>
   <Text style={{color:t.muted}}>{e.attendedOn}{e.venueLabel?" · "+e.venueLabel:""}</Text>
   <Text style={{color:t.muted}}>Self-reported · Unverified</Text>
   {confirmDelete===e.id?<><Text style={{color:t.muted}}>Delete this private record? Separate social posts are unaffected.</Text><Button disabled={busy} onPress={()=>void request("delete",e.id)}>Confirm deletion</Button><Button secondary disabled={busy} onPress={()=>setConfirmDelete(null)}>Cancel</Button></>:<Button secondary disabled={busy} onPress={()=>setConfirmDelete(e.id)}>Delete record</Button>}
  </View>)}
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{message}</Text>:null}
 </View>;
}

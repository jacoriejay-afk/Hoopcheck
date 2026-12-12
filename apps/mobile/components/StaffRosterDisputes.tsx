import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button,SectionHeader} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {nativeVerifiedRosterEnabled} from "../src/native/verifiedClubRoster";
import {requestRosterDisputes,type RosterDispute,type RosterDisputeAction} from "../src/native/rosterDisputeAdmin";

export function StaffRosterDisputes({uid}:{uid:string}){
 return nativeVerifiedRosterEnabled?<Panel key={uid} uid={uid}/>:null;
}
function Panel({uid}:{uid:string}){
 const t=useEntryTheme();
 const [rows,setRows]=useState<RosterDispute[]|null>(null),[selected,setSelected]=useState<{id:string;action:"uphold"|"reject"}|null>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const alive=useRef(false),pending=useRef<AbortController|null>(null);
 useEffect(()=>{
  alive.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   pending.current?.abort();pending.current=null;setRows(null);setSelected(null);setBusy(false);setMessage("Session changed. Refresh administrator access.");
  });
  return()=>{alive.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 },[]);
 async function run(op:RosterDisputeAction){
  if(!alive.current||pending.current||op.action!=="queue"&&!rows?.some(row=>row.dispute_id===op.id))return;
  const c=new AbortController();pending.current=c;setBusy(true);setRows(null);setSelected(null);setMessage("");
  const timer=setTimeout(()=>c.abort(),15000);
  try{
   const next=await requestRosterDisputes(supabase,uid,op,c.signal);
   if(alive.current&&pending.current===c&&!c.signal.aborted){
    setRows(next);if(op.action!=="queue")setMessage("Decision acknowledged; pending queue refreshed.");
   }
  }catch{
   if(alive.current&&pending.current===c){setRows(null);setMessage("Roster disputes unavailable or decision not confirmed. Refresh administrator access before retrying.");}
  }finally{
   clearTimeout(timer);if(pending.current===c){pending.current=null;if(alive.current)setBusy(false);}
  }
 }
 return <View style={{gap:12,padding:14,borderWidth:1,borderColor:t.border,borderRadius:14}}>
  <SectionHeader>Confidential roster disputes</SectionHeader>
  <Text style={{color:t.muted}}>Administrators only. Uphold only after an independently authorized canonical affiliation correction. Rejecting does not restore sharing.</Text>
  <Button secondary disabled={busy} onPress={()=>void run({action:"queue"})}>{busy?"Checking…":"Refresh dispute queue"}</Button>
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
  {rows?.length===0?<Text style={{color:t.muted}}>No pending roster disputes.</Text>:null}
  {rows?.map(row=><View key={row.dispute_id} style={{gap:8,paddingVertical:8,borderBottomWidth:1,borderColor:t.border}}>
   <Text style={{color:t.foreground,fontWeight:"800"}}>{row.team_name}</Text>
   <Text selectable style={{color:t.muted}}>Player: {row.owner_id} · Affiliation: {row.affiliation_id}</Text>
   <Text selectable style={{color:t.foreground}}>{row.reason}</Text>
   <Button secondary disabled={busy} onPress={()=>setSelected({id:row.dispute_id,action:"uphold"})}>Uphold after correction</Button>
   <Button secondary disabled={busy} onPress={()=>setSelected({id:row.dispute_id,action:"reject"})}>Reject dispute</Button>
   {selected?.id===row.dispute_id?<>
    <Text style={{color:t.foreground}}>{selected.action==="uphold"?"Confirm the canonical affiliation has already been corrected.":"Confirm rejection. Sharing remains withdrawn."}</Text>
    <Button disabled={busy} onPress={()=>void run(selected)}>Confirm decision</Button>
    <Button secondary disabled={busy} onPress={()=>setSelected(null)}>Cancel</Button>
   </>:null}
  </View>)}
 </View>;
}

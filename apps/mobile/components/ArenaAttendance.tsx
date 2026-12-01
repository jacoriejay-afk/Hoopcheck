import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {supabase} from "../src/lib/supabase";
import {NATIVE2_ENABLED} from "../src/lib/native2/contracts";
import {readArenaAttendance,type AttendanceStatus} from "../src/native/arenaAttendance";
const labels:Record<AttendanceStatus,string>={none:"No recorded check-in",pending:"Attendance pending review",verified:"Attendance verified",rejected:"Attendance not verified"};
export function ArenaAttendance({owner,gameId}:{owner:string;gameId:string}){
 const t=useEntryTheme(),active=useActiveScreen(),{account}=useNativeAccount();
 const allowed=NATIVE2_ENABLED.arenaCheckIn&&active&&account?.user.id===owner&&account.features.canUseLiveGameHub;
 const [state,setState]=useState<{scope:string;status:AttendanceStatus|null;error:string}|null>(null),[busy,setBusy]=useState(false);
 const scope=owner+":"+gameId;
 const generation=useRef(0),request=useRef<AbortController|null>(null);
 useEffect(()=>{generation.current++;setState(null);setBusy(false);
  return()=>{generation.current++;request.current?.abort();request.current=null;};
 },[allowed,scope]);
 async function check(){
  if(!allowed||request.current)return;
  const epoch=generation.current,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);setState(null);
  const current=()=>generation.current===epoch&&request.current===controller;
  try{const status=await readArenaAttendance(supabase,owner,gameId,controller.signal,current);if(current())setState({scope,status,error:""});}
  catch{if(current())setState({scope,status:null,error:"Could not confirm your attendance status. Try again."});}
  finally{clearTimeout(timer);if(current()){request.current=null;setBusy(false);}}
 }
 if(!allowed)return null;
 const value=state?.scope===scope?state:null;
 return <View style={{gap:6,padding:10,borderWidth:1,borderColor:t.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Arena attendance</Text>
  <Text style={{color:t.muted}}>Private check-in record for this game. Attendance does not change chat or membership access.</Text>
  {value?.status?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{labels[value.status]}</Text>:null}
  {value?.error?<Text accessibilityRole="alert" style={{color:t.muted}}>{value.error}</Text>:null}
  <Button secondary disabled={busy} onPress={()=>void check()}>{busy?"Checking attendance…":"Check my attendance status"}</Button>
 </View>;
}

import {useEffect,useRef,useState} from "react";
import {Text,View,Platform} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {supabase} from "../src/lib/supabase";
import {nativeArenaSelfEnabled,readArenaSelfHistory,submitArenaSelf,type SelfAttendance} from "../src/native/arenaSelfCheckIn";
import {awaitAbortable} from "../src/native/awaitAbortable";
type State={scope:string;consent:boolean;recorded:boolean;uncertain:boolean;message:string;history:SelfAttendance[]|null};
const empty=(scope:string):State=>({scope,consent:false,recorded:false,uncertain:false,message:"",history:null});
export function ArenaSelfAttendance({owner,gameId}:{owner:string;gameId:string}){
 const t=useEntryTheme(),active=useActiveScreen(),{account}=useNativeAccount();
 const allowed=nativeArenaSelfEnabled&&active&&(Platform.OS==="ios"||Platform.OS==="android")&&account?.user.id===owner&&account.features.canUseLiveGameHub&&(account.user.accountType==="player"||account.user.accountType==="fan");
 const scope=owner+":"+gameId;
 const [state,setState]=useState<State>(()=>empty(scope)),[busy,setBusy]=useState(false);
 const generation=useRef(0),request=useRef<AbortController|null>(null);
 useEffect(()=>{
  const reset=()=>{generation.current++;request.current?.abort();request.current=null;setState(empty(scope));setBusy(false);};
  reset();
  const {data}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION")reset();});
  return()=>{generation.current++;request.current?.abort();request.current=null;data.subscription.unsubscribe();};
 },[scope,allowed]);
 const value=state.scope===scope?state:empty(scope);
 async function run(action:"history"|"submit"){
  if(!allowed||request.current||(action==="submit"&&(!value.consent||value.recorded||value.uncertain)))return;
  const controller=new AbortController(),epoch=generation.current,timer=setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);
  const current=()=>generation.current===epoch&&request.current===controller;
  const alive=()=>current()&&!controller.signal.aborted;
  let attempted=false;
  try{
   const initial=await awaitAbortable(()=>supabase.auth.getSession(),controller.signal,"Session unavailable");
   const token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||!alive())throw Error("Session changed");
   const same=async()=>{const session=await awaitAbortable(()=>supabase.auth.getSession(),controller.signal,"Session unavailable");if(session.error||session.data.session?.user.id!==owner||session.data.session?.access_token!==token||!alive())throw Error("Session changed");};
   if(action==="history"){
    const history=await readArenaSelfHistory(token,controller.signal);
    await same();
    const found=history.some(item=>item.gameId===gameId.toLowerCase());
    setState(old=>({...old,scope,history,recorded:old.recorded||found,uncertain:found?false:old.uncertain,consent:false,message:found?"Self-reported attendance recorded.":old.uncertain?"No matching record in the latest 50. Submission remains unconfirmed.":"Latest self-reported attendance loaded."}));
   }else{
    attempted=true;await submitArenaSelf(gameId,value.consent,token,controller.signal);await same();
    setState(old=>({...old,scope,recorded:true,uncertain:false,consent:false,message:"Self-reported attendance recorded — unverified."}));
   }
  }catch{
   if(current())setState(old=>({...old,scope,consent:false,history:null,uncertain:old.uncertain||attempted,message:attempted?"Check-in not confirmed. Review your attendance history before retrying.":"Attendance history unavailable."}));
  }finally{clearTimeout(timer);if(current()){request.current=null;setBusy(false);}}
 }
 if(!allowed)return null;
 return <View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Self Check-in · Unverified</Text>
  <Text style={{color:t.muted}}>Record your own game attendance privately. No venue approval or GPS required. This never earns verified attendance badges or rewards.</Text>
  {value.recorded?<Text style={{color:t.foreground,fontWeight:"700"}}>Attendance recorded · Unverified</Text>:null}
  {value.message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{value.message}</Text>:null}
  {!value.recorded&&!value.uncertain?<><Button secondary disabled={busy} onPress={()=>setState(old=>({...old,scope,consent:!value.consent}))}>{value.consent?"Consent confirmed — tap to revoke":"I confirm I attended this game"}</Button>
   <Button disabled={busy||!value.consent} onPress={()=>void run("submit")}>{busy?"Working…":"Record my attendance"}</Button></>:null}
  <Button secondary disabled={busy} onPress={()=>void run("history")}>View latest attendance history</Button>
  {value.history!==null?<View style={{gap:4}}><Text style={{color:t.muted}}>Latest 50 self-reported games</Text>{value.history.length===0?<Text style={{color:t.muted}}>No recorded attendance.</Text>:value.history.map(item=><Text key={item.gameId} style={{color:t.foreground}}>{item.gameLabel??(item.gameId===gameId.toLowerCase()?"This game":"Game details unavailable")} · {new Date(item.recordedAt).toLocaleDateString()} · Unverified</Text>)}</View>:null}
 </View>;
}

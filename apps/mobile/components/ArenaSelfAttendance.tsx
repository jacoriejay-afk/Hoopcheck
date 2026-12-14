import {BrandMoment} from "./BrandMoment";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {useEffect,useRef,useState} from "react";
import {Text,View,Platform} from "react-native";
import {useRouter} from "expo-router";
import {useNativeArenaFeedDraft} from "../src/native/drafts";
import {arenaAttendanceDraft} from "../src/native/arenaShareDraft";
import {Button} from "../src/primitives";
import {DirectoryCrest} from "./DirectoryIdentity";
import {useEntryTheme} from "../src/theme";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {supabase} from "../src/lib/supabase";
import {nativeArenaSelfEnabled,readArenaSelfHistory,readArenaSelfStatus,submitArenaSelf,type SelfAttendance} from "../src/native/arenaSelfCheckIn";
import {awaitAbortable} from "../src/native/awaitAbortable";
type State={scope:string;consent:boolean;checked:boolean;recorded:boolean;submitted:boolean;uncertain:boolean;message:string;history:SelfAttendance[]|null};
const empty=(scope:string):State=>({scope,consent:false,checked:false,recorded:false,submitted:false,uncertain:false,message:"",history:null});
export function ArenaSelfAttendance({owner,gameId,historyOnly=false}:{owner:string;gameId:string;historyOnly?:boolean}){
 const t=useEntryTheme(),active=useActiveScreen(),{account}=useNativeAccount();
 const allowed=nativeArenaSelfEnabled&&active&&(Platform.OS==="ios"||Platform.OS==="android")&&account?.user.id===owner&&account.features.canUseLiveGameHub&&(account.user.accountType==="player"||account.user.accountType==="fan");
 const router=useRouter(),transferDraft=useNativeArenaFeedDraft();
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
 async function run(action:"history"|"status"|"submit"){
  if(!allowed||request.current||(action==="status"&&historyOnly)||(action==="submit"&&(historyOnly||!value.checked||!value.consent||value.recorded||value.uncertain)))return;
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
    const history=await readArenaSelfHistory(token,controller.signal,firstPartyJsonFetch);
    await same();
    const found=history.some(item=>item.gameId===gameId.toLowerCase());
    setState(old=>({...old,scope,history,checked:old.checked||found,recorded:old.recorded||found,submitted:false,uncertain:found?false:old.uncertain,consent:false,message:found?"Self-reported attendance recorded.":old.uncertain?"Check this game directly to confirm your submission.":"Latest self-reported attendance loaded."}));
   }else if(action==="status"){
    const status=await readArenaSelfStatus(gameId,token,controller.signal,firstPartyJsonFetch);
    await same();
    setState(old=>({...old,scope,checked:true,recorded:status==="self_reported",submitted:false,uncertain:false,consent:false,message:status==="self_reported"?"Self-reported attendance recorded.":"No attendance recorded for this game."}));
   }else{
    attempted=true;await submitArenaSelf(gameId,value.consent,token,controller.signal,firstPartyJsonFetch);await same();
    setState(old=>({...old,scope,recorded:true,submitted:true,uncertain:false,consent:false,message:"Self-reported attendance recorded — unverified."}));
   }
  }catch{
   if(current())setState(old=>({...old,scope,consent:false,history:null,uncertain:old.uncertain||attempted,message:attempted?"Check-in not confirmed. Check this game before retrying.":action==="status"?"Could not confirm attendance for this game. Try again.":"Attendance history unavailable."}));
  }finally{clearTimeout(timer);if(current()){request.current=null;setBusy(false);}}
 }
 async function share(record:SelfAttendance){
  if(!allowed||!account?.features.canWriteHoopFeed||request.current||!value.history?.includes(record))return;
  const draft=arenaAttendanceDraft(record);
  if(!draft)return;
  const controller=new AbortController(),epoch=generation.current,timer=setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);
  const current=()=>generation.current===epoch&&request.current===controller;
  try{
   const session=await awaitAbortable(()=>supabase.auth.getSession(),controller.signal,"Session unavailable");
   if(!current()||controller.signal.aborted||session.error||session.data.session?.user.id!==owner||!session.data.session.access_token)throw Error("Session changed");
   if(!transferDraft(owner,draft)){setState(old=>({...old,message:"Finish or clear your existing HoopFeed draft first."}));return;}
   setState(old=>({...old,message:"Draft prepared. Review and publish it in HoopFeed."}));
   router.push("/feed");
  }catch{if(current())setState(old=>({...old,message:"Unable to prepare an attendance draft."}));}
  finally{clearTimeout(timer);if(current()){request.current=null;setBusy(false);}}
 }
 if(!allowed)return null;
 return <View style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>{historyOnly?"My attendance · Private":"Self Check-in · Unverified"}</Text>
  <Text style={{color:t.muted}}>Record your own game attendance privately. No venue approval or GPS required. This never earns verified attendance badges or rewards.</Text>
  {value.submitted?<BrandMoment kind="confirmed" size={40} />:null}
  {value.recorded?<Text style={{color:t.foreground,fontWeight:"700"}}>Attendance recorded · Unverified</Text>:null}
  {value.message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{value.message}</Text>:null}
  {!historyOnly&&!value.recorded&&(!value.checked||value.uncertain)?<Button secondary disabled={busy} onPress={()=>void run("status")}>{busy?"Checking…":"Check attendance for this game"}</Button>:null}
  {!historyOnly&&value.checked&&!value.recorded&&!value.uncertain?<><Button secondary disabled={busy} onPress={()=>setState(old=>({...old,scope,consent:!value.consent}))}>{value.consent?"Consent confirmed — tap to revoke":"I confirm I attended this game"}</Button>
   <Button disabled={busy||!value.consent} onPress={()=>void run("submit")}>{busy?"Working…":"Record my attendance"}</Button></>:null}
  <Button secondary disabled={busy} onPress={()=>void run("history")}>View latest attendance history</Button>
  <Button secondary disabled={busy} onPress={()=>router.push("/account/privacy-center")}>Attendance privacy requests</Button>
  <Text style={{color:t.muted}}>Request access, correction, removal or export through the Privacy Request Center. A request does not itself delete or export your records.</Text>
  {value.history!==null?<View style={{gap:4}}><Text style={{color:t.muted}}>{value.history.length} self-reported games in the latest 50 records · Not verified attendance</Text>{value.history.length===0?<Text style={{color:t.muted}}>No recorded attendance.</Text>:value.history.map(item=><View key={item.gameId} style={{gap:4}}>{item.homeName&&item.awayName?<View style={{flexDirection:"row",gap:6}}><DirectoryCrest name={item.homeName} logoUrl={item.homeLogoUrl} size={24}/><DirectoryCrest name={item.awayName} logoUrl={item.awayLogoUrl} size={24}/></View>:null}<Text style={{color:t.foreground}}>{item.gameLabel??(item.gameId===gameId.toLowerCase()?"This game":"Game details unavailable")} · {new Date(item.recordedAt).toLocaleDateString()} · Unverified</Text>{account?.features.canWriteHoopFeed?<Button secondary disabled={busy} onPress={()=>void share(item)}>Prepare HoopFeed post · Unverified</Button>:null}</View>)}</View>:null}
 </View>;
}

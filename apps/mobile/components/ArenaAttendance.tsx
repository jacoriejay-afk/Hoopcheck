import { nativeRawCapabilityAllowed, guardNativeRawHttp } from "../src/native/reviewRawEffects";
import {useEffect,useRef,useState} from "react";
import {Text,View,Platform} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {supabase} from "../src/lib/supabase";
import {NATIVE2_ENABLED} from "../src/lib/native2/contracts";
import {readArenaAttendance,type AttendanceStatus} from "../src/native/arenaAttendance";
import {nativeArenaSubmissionEnabled,readArenaVenue,submitArenaCheckIn,type ArenaVenue} from "../src/native/arenaCheckIn";
import {readWithDeadline} from "../src/native/readDeadline";
const labels:Record<AttendanceStatus,string>={none:"No recorded check-in",pending:"Attendance pending review",verified:"Attendance verified",rejected:"Attendance not verified"};
type PanelState={scope:string;status:AttendanceStatus|null;error:string;venue:ArenaVenue|null;consent:boolean;uncertain:boolean};
const empty=(scope:string):PanelState=>({scope,status:null,error:"",venue:null,consent:false,uncertain:false});
export function ArenaAttendance({owner,gameId}:{owner:string;gameId:string}){
 const t=useEntryTheme(),active=useActiveScreen(),{account}=useNativeAccount();
 const allowed=NATIVE2_ENABLED.arenaCheckIn&&active&&account?.user.id===owner&&account.features.canUseLiveGameHub;
 const canSubmit=allowed&&nativeArenaSubmissionEnabled&&(Platform.OS==="ios"||Platform.OS==="android")&&(account?.user.accountType==="player"||account?.user.accountType==="fan");
 const [state,setState]=useState<PanelState|null>(null),[busy,setBusy]=useState(false);
 const scope=owner+":"+gameId;
 const generation=useRef(0),request=useRef<AbortController|null>(null),venueToken=useRef<string|null>(null);
 useEffect(()=>{generation.current++;setState(null);setBusy(false);venueToken.current=null;
  return()=>{generation.current++;request.current?.abort();request.current=null;venueToken.current=null;};
 },[allowed,canSubmit,scope]);
 const value=state?.scope===scope?state:null;
 async function check(action:"status"|"venue"|"submit"){
  if(!nativeRawCapabilityAllowed("first-party-api")||!allowed||request.current||(action!=="status"&&!canSubmit))return;
  if(action==="submit"&&(!value?.venue||!value.consent||value.status!=="none"||value.uncertain||!venueToken.current))return;
  if(action==="venue"&&(value?.status!=="none"||value.uncertain))return;
  const epoch=generation.current,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);
  const current=()=>generation.current===epoch&&request.current===controller;
  const alive=()=>current()&&!controller.signal.aborted;
  let attempted=false;
  try{
   if(action==="status"){
    venueToken.current=null;setState(empty(scope));
    const status=await readArenaAttendance(supabase,owner,gameId,controller.signal,current);
    if(alive())setState({...empty(scope),status});
    return;
   }
   const initial=await readWithDeadline(()=>supabase.auth.getSession());
   const token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||!alive())throw Error("Session changed");
   if(action==="submit"&&token!==venueToken.current)throw Error("Session changed");
   const sameSession=async()=>{
    const confirmed=await readWithDeadline(()=>supabase.auth.getSession());
    if(confirmed.error||confirmed.data.session?.user.id!==owner||confirmed.data.session?.access_token!==token||!alive())throw Error("Session changed");
   };
   if(action==="venue"){
    const venue=await guardNativeRawHttp(()=>readArenaVenue(gameId,token,controller.signal));
    await sameSession();
    venueToken.current=token;
    setState({...empty(scope),status:"none",venue});
   }else if(value?.venue){
    attempted=true;
    const venue=value.venue,consent=value.consent;
    const status=await guardNativeRawHttp(()=>submitArenaCheckIn(venue,consent,token,controller.signal));
    await sameSession();
    venueToken.current=null;setState({...empty(scope),status});
   }
  }catch{
   if(current()){
    venueToken.current=null;
    setState({...empty(scope),uncertain:attempted,error:attempted?"Unable to confirm check-in. Check attendance status before retrying.":action==="venue"?"A confirmed venue is not available for this game.":"Could not confirm your attendance status. Try again."});
   }
  }finally{clearTimeout(timer);if(current()){request.current=null;setBusy(false);}}
 }
 if(!allowed)return null;
 return <View style={{gap:6,padding:10,borderWidth:1,borderColor:t.border,borderRadius:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Verified Check-in</Text>
  <Text style={{color:t.muted}}>Authorized venue · Evidence required. Requests remain private and are not proof of attendance. Attendance does not change chat or membership access.</Text>
  {value?.status?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{labels[value.status]}</Text>:null}
  {value?.error?<Text accessibilityRole="alert" style={{color:t.muted}}>{value.error}</Text>:null}
  <Button secondary disabled={busy} onPress={()=>void check("status")}>{busy?"Checking attendance…":"Check my attendance status"}</Button>
  {canSubmit&&value?.status==="none"&&!value.uncertain?<>
   {!value.venue?<Button secondary disabled={busy} onPress={()=>void check("venue")}>Find confirmed game venue</Button>:<>
    <Text style={{color:t.foreground,fontWeight:"700"}}>{value.venue.venueName}</Text>
    <Text style={{color:t.muted}}>Only check in if you are attending this game. Your game and venue will be saved privately for review. No GPS or background location is collected. A request is not proof of attendance.</Text>
    <Button secondary disabled={busy} onPress={()=>setState(previous=>previous?.scope===scope&&previous.venue?{...previous,consent:!previous.consent}:previous)}>{value.consent?"Attendance consent confirmed — tap to revoke":"I confirm attendance and consent to review"}</Button>
    <Button disabled={busy||!value.consent} onPress={()=>void check("submit")}>{busy?"Submitting…":"Request Arena check-in"}</Button>
   </>}
  </>:null}
 </View>;
}

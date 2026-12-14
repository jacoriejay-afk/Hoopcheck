import {firstPartyPhotoReadFetch} from "../src/native/firstPartyJsonFetch";
import {AppState,Image as WebImage,Platform,Text,View} from "react-native";
import {Image} from "expo-image";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useEffect,useRef,useState} from "react";
import {scopedMembershipAuthTransition,type GroupScope} from "../../../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedPhotoRead} from "../../../lib/team-hq/scoped-group-photo-read.mjs";
const enabled=process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_PHOTO_READ_ACCEPTED==="true";
type Props=GroupScope & {userId:string;groupId:string;submissionId:string;mode:"member"|"review"};
export default function ScopedFanGroupPhotoView(props:Props){return <PhotoView key={props.directory+":"+props.clubId+":"+props.userId+":"+props.groupId+":"+props.submissionId+":"+props.mode} {...props}/>;}
function PhotoView({directory,clubId,userId,groupId,submissionId,mode}:Props){
 const theme=useEntryTheme();const [uri,setUri]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),owner=useRef(userId),active=useRef(true);
 function clear(){pending.current?.abort();pending.current=null;setUri(null);setBusy(false);setMessage("");}
 useEffect(()=>{if(!enabled)return;active.current=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!active.current)return;const next=scopedMembershipAuthTransition(event,owner.current,session?.user.id);owner.current=next.owner;if(next.reset)clear();});
 const background=AppState.addEventListener("change",state=>{if(state!=="active")clear();});
 return()=>{active.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();background.remove();};},[]);
 async function load(){
  if(!enabled||!active.current||owner.current!==userId||pending.current)return;
  const c=new AbortController();pending.current=c;setUri(null);setBusy(true);setMessage("");
  try{const value=await requestScopedPhotoRead({enabled,origin:process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online",scope:{directory,clubId},userId,groupId,submissionId,mode,signal:c.signal,request:firstPartyPhotoReadFetch,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;}});
   if(pending.current===c&&!c.signal.aborted)setUri(value);
  }catch{if(pending.current===c&&!c.signal.aborted)setMessage("No photo available or access could not be confirmed.");}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!enabled)return null;
 return <View style={{gap:theme.spacing.sm}}>{uri?<>{Platform.OS==="web"?<WebImage source={{uri,cache:"reload"}} accessibilityLabel="Group photo" resizeMode="contain" style={{width:"100%",height:240}}/>:<Image source={{uri}} accessibilityLabel="Group photo" cachePolicy="none" recyclingKey={submissionId} contentFit="contain" transition={0} style={{width:"100%",height:240}}/>}<Button secondary onPress={clear}>Hide photo</Button></>:<Button secondary disabled={busy} onPress={()=>void load()}>{busy?"Checking…":"View attached photo"}</Button>}<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{message}</Text></View>;
}

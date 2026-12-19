import {useCallback,useState} from "react";
import {View} from "react-native";
import {useFocusEffect,useRouter} from "expo-router";
import {AppText as Text} from "./AppText";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {useMfaSession} from "../src/native/mfa";
import {readPrivateHoopCamDraftSummary,type PrivateHoopCamDraftSummary} from "../src/native/privateHoopCamDraft";

type Shelf={owner:string;draft:PrivateHoopCamDraftSummary|null;unavailable:boolean};
export function CreatorReelDraftShelf({owner}:{owner:string}){
 const t=useEntryTheme(),router=useRouter(),security=useMfaSession();
 const ready=security.phase==="ready"&&security.owner===owner;
 const [shelf,setShelf]=useState<Shelf|null>(null);
 useFocusEffect(useCallback(()=>{
  setShelf(null);
  if(!ready)return;
  let active=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(session?.user.id!==owner){active=false;setShelf(null);}
  });
  void readPrivateHoopCamDraftSummary(owner,()=>active).then(
   draft=>{if(active)setShelf({owner,draft,unavailable:false});},
   ()=>{if(active)setShelf({owner,draft:null,unavailable:true});}
  );
  return()=>{active=false;subscription.unsubscribe();};
 },[owner,ready]));
 if(!ready)return null;
 const local=shelf?.owner===owner?shelf:null;
 const draft=local?.draft;
 const seconds=draft?.durationMs?Math.ceil(draft.durationMs/1000):null;
 return <GlassCard style={{gap:t.spacing.sm}}>
  <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>HoopCam drafts</Text>
  <Text style={{...t.type.body,color:t.muted}}>Saved on this device, not published.</Text>
  {draft?<View style={{gap:t.spacing.sm}}>
   <Text style={{...t.type.body,color:t.foreground}}>HoopCam video draft</Text>
   <Text style={{...t.type.body,color:t.muted}}>No cover saved · {seconds===null?"Duration unavailable":`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")} source length`}</Text>
   {draft.savedAtMs!==null?<Text style={{...t.type.body,color:t.muted}}>Saved {new Date(draft.savedAtMs).toLocaleString()}</Text>:null}
   <Button secondary onPress={()=>router.push({pathname:"/account/highlight-camera",params:{draft:"1"}})}>Continue editing</Button>
  </View>:<Text accessibilityLiveRegion="polite" style={{...t.type.body,color:t.muted}}>{!local?"Checking this device for a saved draft…":local.unavailable?"Saved draft couldn’t be read.": "No saved video drafts on this device."}</Text>}
 </GlassCard>;
}

import {useCallback,useRef,useState} from "react";
import {Alert,Switch,View} from "react-native";
import {useFocusEffect} from "expo-router";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNetwork} from "../src/native/network";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {supabase} from "../src/lib/supabase";
import {usePeoplePublicConsent} from "../../../lib/social/use-people-consent";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy";
import {peopleText} from "../../../lib/mobile-copy/people-copy";
import {readFollowAccountMode,changeFollowAccountMode,type FollowAccountMode,type FollowMode} from "../src/native/followPrivacyClient";
import {publishFollowRequestBadge} from "../src/native/NativeAlertsBadge";
export function FollowPrivacySetting({owner}:{owner:string}){
 const theme=useEntryTheme(),{language}=useNativeLanguage(),{offline}=useNetwork();
 const t=(key:Parameters<typeof followPrivacyText>[1])=>followPrivacyText(language,key);
 const [result,setResult]=useState<FollowAccountMode|null>(null),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
 const generation=useRef(0),lock=useRef(false);
 const active=useActiveScreen();
 const peopleConsent=usePeoplePublicConsent(supabase,owner,process.env.EXPO_PUBLIC_HOOPCHECK_PEOPLE_DISCOVERY_ENABLED==="true"&&active&&!offline&&result?.status==="ok"&&result.mode==="public");
 useFocusEffect(useCallback(()=>{
  // Explicit retry revisions start a new read without replaying a mutation.
  void retry;
  const current=++generation.current,controller=new AbortController();setResult(null);
  if(!offline)void readFollowAccountMode(owner,controller.signal).then(value=>{if(generation.current===current){setResult(value);if(value.status==="ok"&&value.pending_count!==null)publishFollowRequestBadge(owner,value.pending_count);}});
  return()=>{generation.current++;controller.abort();};
 },[owner,offline,retry]));
 async function change(mode:FollowMode,confirmed:boolean,current:number){
  if(lock.current||offline||generation.current!==current||peopleConsent.busy)return;
  lock.current=true;setBusy(true);
  try{
   const receipt=await changeFollowAccountMode(owner,mode,confirmed);
   if(generation.current!==current)return;
   // Never replay a write after a lost receipt; re-read the actual mode.
   const next=await readFollowAccountMode(owner);
   if(generation.current!==current)return;
   setResult(next);
   if(receipt.status==="ok"&&next.status==="ok"&&next.pending_count!==null)publishFollowRequestBadge(owner,next.pending_count);
  }finally{lock.current=false;setBusy(false);}
 }
 function toggle(value:boolean){
  if(!result?.enabled||result.status!=="ok"||result.mode===null||busy||peopleConsent.busy||offline)return;
  const current=generation.current,mode=value?"private":"public";
  if(mode==="public")Alert.alert(t("privacyTitle"),t("makePublicWarning"),[{text:t("cancel"),style:"cancel"},{text:t("confirm"),onPress:()=>void change(mode,true,current)}]);
  else void change(mode,false,current);
 }
 if(result?.status==="held")return null;
 return <View style={{padding:12,gap:6}}>
  {result?.status==="ok"&&result.mode?<><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}><Text style={{color:theme.foreground,flex:1,fontSize:17}}>{t("privateAccount")}</Text><Switch accessibilityLabel={t("privateAccount")} disabled={busy||peopleConsent.busy||offline} value={result.mode==="private"} onValueChange={toggle}/></View><Text style={{color:theme.muted}}>{t("privateExplanation")}</Text><Text style={{color:theme.muted}}>{peopleText(language,"discoverable")}</Text>
  {peopleConsent.result?.status==="ok"&&peopleConsent.result.needs_confirmation?<Button secondary disabled={busy||peopleConsent.busy||offline} onPress={()=>Alert.alert(t("privacyTitle"),peopleText(language,"discoverable")+"\n"+peopleText(language,"restricted"),[{text:t("cancel"),style:"cancel"},{text:t("confirm"),onPress:()=>void peopleConsent.confirm()}])}>{peopleText(language,"confirmPublicDiscovery")}</Button>:null}
  {peopleConsent.failed?<><Text accessibilityRole="alert" style={{color:theme.muted}}>{t("changeUnconfirmed")}</Text><Button secondary onPress={peopleConsent.refresh}>{t("retry")}</Button></>:peopleConsent.result?.status==="unavailable"?<Button secondary onPress={peopleConsent.refresh}>{t("retry")}</Button>:null}</>:<><Text style={{color:theme.muted}}>{offline||result?t("privacyUnavailable"):t("loading")}</Text>{!offline&&result?<Button secondary onPress={()=>setRetry(n=>n+1)}>{t("retry")}</Button>:null}</>}
 </View>;
}

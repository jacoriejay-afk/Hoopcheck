import {useEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {supabase} from "../src/lib/supabase";
import {requestClubReviewAlert} from "../../../lib/team-hq/review-alerts";

export function ClubReviewAlertPreference({owner,teamId}:{owner:string;teamId:string}){
 const t=useEntryTheme(),{language}=useNativeLanguage(),ft=(s:string)=>nativeFeatureText(language,s);
 const [value,setValue]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),mounted=useRef(false);
 async function run(next?:boolean){
   if(pending.current||!mounted.current)return;
   const c=new AbortController();pending.current=c;const timer=setTimeout(()=>c.abort(),12000);
   setBusy(true);setMessage("");
   try{const result=await requestClubReviewAlert(supabase,owner,teamId,next,c.signal);if(!c.signal.aborted&&mounted.current){setValue(result);if(next!==undefined)setMessage("Preference saved.");}}
   catch{if(mounted.current&&pending.current===c){setValue(null);setMessage(next===undefined?"Preference unavailable.":"Change not confirmed. Reload your preference before retrying.");}}
   finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(mounted.current)setBusy(false);}}
 }
 useEffect(()=>{
   mounted.current=true;setValue(null);void run();
   const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
     if(!session||session.user.id!==owner||event==="SIGNED_OUT"||event==="USER_UPDATED"){mounted.current=false;pending.current?.abort();pending.current=null;setValue(null);setMessage("Verify your account again.");setBusy(false);}
   });
   return()=>{mounted.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
   // Parent keys the panel by account and club and unmounts it off-screen.
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner,teamId]);
 return <View style={{gap:t.spacing.sm}}>
   <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ft("Club review notifications")}</Text>
   <Text style={{...t.type.body,color:t.muted}}>{ft("Receive in-app alerts for newly approved club reviews. Global notification preferences still apply.")}</Text>
   <Button secondary disabled={busy} onPress={()=>void run(value===null?undefined:!value)}>{ft(busy?"Loading…":value===null?"Reload preference":value?"Review alerts: On":"Review alerts: Off")}</Button>
   {message?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{ft(message)}</Text>:null}
 </View>;
}

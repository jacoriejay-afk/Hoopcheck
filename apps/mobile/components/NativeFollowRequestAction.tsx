import {useRef,useState} from "react";
import {View} from "react-native";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy";
import {changeFollowRelationship,followActionFor,type FollowProfileView} from "../src/native/followPrivacyClient";
export function NativeFollowRequestAction({owner,target,receipt,onRefresh,onInvalidate}:{owner:string;target:string;receipt:FollowProfileView;onRefresh:()=>void;onInvalidate:()=>void}){
 const theme=useEntryTheme(),{language}=useNativeLanguage();
 const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const lock=useRef(false),action=followActionFor(receipt);
 if(!action)return null;
 async function change(){
  if(!action||lock.current||owner===target)return;
  lock.current=true;setBusy(true);setFailed(false);onInvalidate();
  try{const result=await changeFollowRelationship(owner,target,action.action);if(result.status!=="ok")setFailed(true);}
  finally{lock.current=false;setBusy(false);onRefresh();}
 }
 return <View style={{gap:4}}><Button secondary={action.action!=="follow"} disabled={busy} onPress={()=>void change()}>{followPrivacyText(language,action.label)}</Button>{failed?<Text style={{color:theme.muted}}>{followPrivacyText(language,"changeUnconfirmed")}</Text>:null}</View>;
}

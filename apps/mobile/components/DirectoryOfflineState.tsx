import {useEffect,useState} from "react";
import {View} from "react-native";
import {AppText as Text} from "./AppText";
import {BrandMark} from "./BrandLockup";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";

export function DirectoryOfflineState({retry}:{retry:()=>void}){
  const theme=useEntryTheme(),{language}=useNativeLanguage();
  const copy=(value:string)=>nativeFeatureText(language,value);
  return <View accessibilityRole="alert" style={{padding:20,gap:10,alignItems:"center"}}>
    <BrandMark size={40}/><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{copy("You’re offline")}</Text>
    <Text style={{color:theme.muted,textAlign:"center"}}>{copy("Reconnect to load this page.")}</Text>
    <Button secondary onPress={retry}>{copy("Try again")}</Button>
  </View>;
}
export function DirectoryLastUpdated({savedAt}:{savedAt:number|null}){
  const theme=useEntryTheme(),{language}=useNativeLanguage();
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    if(savedAt===null)return;
    const clock=setInterval(()=>setNow(Date.now()),60000);
    return ()=>clearInterval(clock);
  },[savedAt]);
  if(savedAt===null||now-savedAt<5*60*1000)return null;
  const minutes=Math.round((savedAt-now)/60000),hours=Math.round(minutes/60);
  const relative=new Intl.RelativeTimeFormat(language,{numeric:"auto"}).format(Math.abs(minutes)<60?minutes:hours,Math.abs(minutes)<60?"minute":"hour");
  return <Text style={{color:theme.muted,paddingHorizontal:14,paddingVertical:4}}>{nativeFeatureText(language,"Last updated")} · {relative}</Text>;
}

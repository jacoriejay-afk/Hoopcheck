import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { CourtPress } from "./CourtPress";
import { useNativeAlertsBadge } from "../src/native/NativeAlertsBadge";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { messagingCopy } from "../../../lib/mobile-copy/messaging-copy";
import { useEntryTheme } from "../src/theme";

export function AlertBell({onOpen}:{onOpen?:()=>void}={}){
  const router=useRouter(),theme=useEntryTheme(),{language}=useNativeLanguage(),count=useNativeAlertsBadge();
  const alerts=nativeNavigationText(language,"Alerts");
  const label=count>99?"99+":new Intl.NumberFormat(language).format(count);
  return <CourtPress accessibilityRole="button" testID="orange-header-alerts" accessibilityLabel={count>0?`${alerts}, ${label} ${messagingCopy(language).unread}`:alerts}
    onPress={()=>{onOpen?.();router.navigate({pathname:"/notifications",params:{tab:"activity"}});}}
    style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}>
    <Ionicons accessible={false} name="notifications-outline" size={23} color="#FFFFFF"/>
    {count>0?<View testID="header-unread-alert-count" accessible={false} pointerEvents="none" style={{position:"absolute",top:1,end:0,minWidth:17,paddingHorizontal:3,borderRadius:9,alignItems:"center",backgroundColor:theme.button}}><Text style={{color:theme.onButton,fontWeight:"800",fontSize:10}}>{label}</Text></View>:null}
  </CourtPress>;
}

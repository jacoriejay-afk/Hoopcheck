import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { Text, View } from "react-native";
import {useEffect,useRef} from "react";
import Animated,{cancelAnimation,useAnimatedStyle,useSharedValue,withSequence,withTiming} from "react-native-reanimated";
import {useMotionSetting} from "../src/motion/Provider";
import { CourtPress } from "./CourtPress";
import { useNativeAlertsBadge } from "../src/native/NativeAlertsBadge";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { messagingCopy } from "../../../lib/mobile-copy/messaging-copy";
import { useEntryTheme } from "../src/theme";

export function AlertBell({onOpen,ink="#FFFFFF"}:{onOpen?:()=>void;ink?:string}={}){
  const router=useRouter(),pathname=usePathname(),theme=useEntryTheme(),{language}=useNativeLanguage(),count=useNativeAlertsBadge();
  const reduced=useMotionSetting(),previous=useRef(count),tilt=useSharedValue(0);
  useEffect(()=>{const before=previous.current;previous.current=count;cancelAnimation(tilt);tilt.set(0);if(!reduced&&before>0&&count>before)tilt.set(withSequence(withTiming(-12,{duration:80}),withTiming(12,{duration:100}),withTiming(0,{duration:110})));return()=>cancelAnimation(tilt);},[count,reduced,tilt]);
  const bellMotion=useAnimatedStyle(()=>({transform:[{rotateZ:tilt.get()+"deg"}]}));
  const alerts=nativeNavigationText(language,"Alerts");
  const number=new Intl.NumberFormat(language);
  const label=count>99?number.format(99)+"+":number.format(count);
  return <CourtPress accessibilityRole="button" testID="orange-header-alerts" accessibilityLabel={count>0?`${alerts}, ${number.format(count)} ${messagingCopy(language).unread}`:alerts}
    onPress={()=>{onOpen?.();if(pathname==="/notifications")router.setParams({tab:"activity"});else router.push({pathname:"/notifications",params:{tab:"activity"}});}}
    style={{width:44,height:44,alignItems:"center",justifyContent:"center"}}>
    <Animated.View pointerEvents="none" style={bellMotion}><Ionicons accessible={false} name="notifications-outline" size={23} color={ink}/></Animated.View>
    {count>0?<View testID="header-unread-alert-count" accessible={false} pointerEvents="none" style={{position:"absolute",top:1,end:0,minWidth:17,paddingHorizontal:3,borderRadius:9,alignItems:"center",backgroundColor:theme.button}}><Text accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{color:theme.onButton,fontWeight:"800",fontSize:10}}>{label}</Text></View>:null}
  </CourtPress>;
}

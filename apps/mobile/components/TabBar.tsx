import { chromeMaximumWidth } from "../src/native/secondaryChrome";
import { memo, useEffect, useState, type ComponentProps } from "react";
import { Keyboard, Platform, Pressable, Text, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { cubicBezier } from "react-native-reanimated";
import { useHaptics } from "../src/native/haptics";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { nativeDirection } from "../src/native/languageCopy";
import { useEntryTheme } from "../src/theme";
import { GlassSurface } from "./GlassSurface";
import { courtChrome } from "../src/native/courtChrome";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useHoopChatUnread } from "../src/native/useHoopChatUnread";
import { messagingCopy } from "../../../lib/mobile-copy/messaging-copy";
import { useNetwork } from "../src/native/network";
import { privateCaptureAllowed } from "../src/native/privateVideoCapture";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import { highlightRendererAvailable } from "../src/native/highlightExport";
import { useIsNativeChromeHidden } from "../src/native/nativeChromeVisibility";
import { hideMainDock, mainDockRoutes, mainDockSelection, type MainDockTab } from "../src/native/mainDock";

type DockIconName=ComponentProps<typeof Ionicons>["name"];
const destinations:{id:MainDockTab;label:string;icon:DockIconName;active:DockIconName}[]=[
  {id:"home",label:"Home",icon:"home-outline",active:"home"},
  {id:"explore",label:"Search & Explore",icon:"search-outline",active:"search"},
  {id:"camera",label:"HoopCam",icon:"camera-outline",active:"camera"},
  {id:"messages",label:"HoopChat",icon:"chatbubble-ellipses-outline",active:"chatbubble-ellipses"},
  {id:"profile",label:"Profile",icon:"person-outline",active:"person"},
];

const settleEase=cubicBezier(.23,1,.32,1);
function DockGlyph({ icon, active, current, reduced, quiet, ink }: {
  icon: DockIconName; active: DockIconName; current: boolean; reduced: boolean; quiet: string; ink: string;
}) {
  // The dock stays still; only the two glyph layers crossfade and settle.
  const transition=reduced?{}:{
    transitionProperty:["opacity","transform"] as const,transitionDuration:motion.tabGlyphSettle,transitionTimingFunction:settleEase,
  };
  return <View pointerEvents="none" accessible={false} style={{width:24,height:24}} importantForAccessibility="no-hide-descendants">
    <Animated.View style={{position:"absolute",opacity:current?0:1,...transition}}>
      <Ionicons accessible={false} name={icon} size={24} color={quiet}/>
    </Animated.View>
    <Animated.View style={{position:"absolute",opacity:current?1:0,transform:[{scale:current||reduced?1:motion.tabIconPress}],...transition}}>
      <Ionicons accessible={false} name={active} size={24} color={ink}/>
    </Animated.View>
  </View>;
}

export const TabBar=memo(function TabBar(){
  const path=usePathname(),router=useRouter(),theme=useEntryTheme(),insets=useSafeAreaInsets();
  const {language}=useNativeLanguage(),{account,loading}=useNativeAccount(),{offline}=useNetwork();
  const hidden=useIsNativeChromeHidden(),reduced=useMotionSetting(),haptic=useHaptics();
  const unread=useHoopChatUnread(loading?null:account?.user.id??null,offline);
  const [keyboard,setKeyboard]=useState(()=>Keyboard.isVisible?.()??false);
  useEffect(()=>{
    const show=Keyboard.addListener(Platform.OS==="ios"?"keyboardWillShow":"keyboardDidShow",()=>setKeyboard(true));
    const hide=Keyboard.addListener(Platform.OS==="ios"?"keyboardWillHide":"keyboardDidHide",()=>setKeyboard(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  if(hidden||keyboard||hideMainDock(path))return null;

  // A capture entry is never a dead-end. Existing flags, the verified account,
  // and a compatible native renderer must all be present before exposing it.
  const showCamera=!loading&&!offline&&privateCaptureAllowed("highlight",account?.user.accountType,Platform.OS,nativeCameraEnabled)&&highlightRendererAvailable();
  const selected=mainDockSelection(path);
  const localized=(label:string)=>nativeNavigationText(language,label);
  return <View testID="native-tab-bar" style={{backgroundColor:theme.background,paddingHorizontal:Math.max(12,insets.left,insets.right),paddingBottom: insets.bottom+7,paddingTop:4}}>
    <GlassSurface navigation branded fixedBackdrop court testID="court-bottom-chrome" style={{borderRadius:30,width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center"}}>
      <View testID="native-tab-bar-content" accessibilityRole="tablist" style={{flexDirection:"row",direction:nativeDirection(language),paddingVertical:4,paddingHorizontal:6}}>
        {destinations.filter(item=>item.id!=="camera"||showCamera).map(item=>{
          const current=selected===item.id;
          const label=localized(item.label);
          const number=new Intl.NumberFormat(language);
          const badge=item.id==="messages"&&unread>0?(unread>99?number.format(99)+"+":number.format(unread)):null;
          return <Pressable key={item.id} testID={`orange-dock-${item.id}`} accessibilityRole="tab" accessibilityLabel={badge?`${label}, ${number.format(unread)} ${messagingCopy(language).unread}`:label} accessibilityState={{selected:current}} aria-selected={current}
            onPress={()=>{
              if(path===mainDockRoutes[item.id])return;
              haptic("tab");
              if(item.id==="camera")router.navigate({pathname:mainDockRoutes.camera,params:{capture:"1"}});
              else router.navigate(mainDockRoutes[item.id]);
            }}
            style={({pressed})=>({flex:1,minWidth:0,minHeight:49,alignItems:"center",justifyContent:"center",borderRadius:24,backgroundColor:current?courtChrome.pressed:"transparent",opacity:pressed?.72:1})}>
            {({pressed})=><><Animated.View style={{width:36,height:36,borderRadius:18,backgroundColor:item.id==="camera"?theme.button:"transparent",alignItems:"center",justifyContent:"center",
              ...(!reduced?{transform:[{scale:pressed?motion.tabIconPress:1}],transitionProperty:"transform" as const,transitionDuration:motion.pressFeedback,transitionTimingFunction:settleEase}:{})}}>
              <DockGlyph icon={item.icon} active={item.active} current={current} reduced={reduced} ink={item.id==="camera"?theme.onButton:courtChrome.ink} quiet={item.id==="camera"?theme.onButton:courtChrome.quiet}/>
              {badge?<View testID="hoopchat-dock-unread" pointerEvents="none" accessible={false} style={{position:"absolute",top:-1,end:-4,minWidth:17,borderRadius:9,paddingHorizontal:3,backgroundColor:theme.button,alignItems:"center"}}>
                <Text accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{color:theme.onButton,fontWeight:"800",fontSize:10}}>{badge}</Text></View>:null}
            </Animated.View>
            {current?<View pointerEvents="none" accessible={false} style={{position:"absolute",bottom:1,width:14,height:2,borderRadius:2,backgroundColor:courtChrome.keyline}}/>:null}</>}
          </Pressable>;
        })}
      </View>
    </GlassSurface>
  </View>;
});

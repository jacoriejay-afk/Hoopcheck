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
import { Sheet } from "./Sheet";
import type { Href } from "expo-router";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useHoopChatUnread } from "../src/native/useHoopChatUnread";
import { messagingCopy } from "../../../lib/mobile-copy/messaging-copy";
import { useNetwork } from "../src/native/network";
import { privateCaptureAllowed } from "../src/native/privateVideoCapture";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import { highlightRendererAvailable } from "../src/native/highlightExport";
import { useIsNativeChromeHidden } from "../src/native/nativeChromeVisibility";
import { hideMainDock, visibleMainDock, mainDockRoutes, mainDockSelection, usesFloatingMainDock, mainDockBottomGap } from "../src/native/mainDock";

import { effectiveDockLayout } from "../src/native/main-dock-preference";
import { useMainDockPreference } from "../src/native/use-main-dock-preference";

type DockIconName=ComponentProps<typeof Ionicons>["name"];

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
  const {layout}=useMainDockPreference(!loading&&Platform.OS!=="web"?account?.user.id??null:null);
  const dockLayout=effectiveDockLayout(layout,!loading&&account?.features.canReadHoopFeed===true);
  const [keyboard,setKeyboard]=useState(()=>Keyboard.isVisible?.()??false);
  const [quick,setQuick]=useState<{owner:string;path:string;id:keyof typeof mainDockRoutes}|null>(null);
  const activeQuick=quick&&quick.owner===account?.user.id&&quick.path===path&&!offline&&!loading&&!hidden&&!keyboard?quick:null;
  useEffect(()=>{
    const show=Keyboard.addListener(Platform.OS==="ios"?"keyboardWillShow":"keyboardDidShow",()=>setKeyboard(true));
    const hide=Keyboard.addListener(Platform.OS==="ios"?"keyboardWillHide":"keyboardDidHide",()=>setKeyboard(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  useEffect(()=>{setQuick(null);},[path,account?.user.id,hidden,keyboard,offline,loading]);
  if(hidden||keyboard||hideMainDock(path))return null;

  // Keep the native camera slot discoverable without granting capture access.
  const showCamera=!loading&&!offline&&privateCaptureAllowed("highlight",account?.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account?.hasPaidMembership===true)&&highlightRendererAvailable();
  const cameraUpgrade=!loading&&!offline&&account?.tier==="free"&&account.hasPaidMembership===false&&privateCaptureAllowed("highlight",account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,true)&&highlightRendererAvailable();
  const asphaltHome=path==="/dashboard";
  const floating=usesFloatingMainDock(path,Platform.OS);
  const cameraFill=theme.mode==="orange"?theme.onButton:theme.button;
  const cameraInk=theme.mode==="orange"?theme.button:theme.onButton;
  const selected=mainDockSelection(path,dockLayout==="feed"||dockLayout==="chat-feed");
  const localized=(label:string)=>nativeNavigationText(language,label);
  const shortcuts:Record<keyof typeof mainDockRoutes,{label:string;href:Href}[]>={home:[{label:"HoopFeed",href:"/feed"},{label:"Notifications",href:"/notifications"}],explore:[{label:"Teams",href:"/teams"},{label:"Coaches",href:"/coaches"},{label:"Leagues",href:"/leagues"}],camera:[],feed:[{label:"Search & Explore",href:"/search"},{label:"Notifications",href:"/notifications"}],messages:[{label:"Notifications",href:"/notifications"},{label:"HoopChat",href:"/messages"}],profile:[{label:"Membership",href:"/membership"},{label:"Settings",href:"/settings"}]};
  return <View testID="native-tab-bar" pointerEvents="box-none" style={{
    ...(floating?{position:"absolute",bottom:0,left:0,right:0,zIndex:3}:{backgroundColor:theme.background}),
    paddingHorizontal:Math.max(12,insets.left,insets.right),paddingBottom: insets.bottom+mainDockBottomGap,paddingTop:4,
  }}>
    <GlassSurface navigation branded fixedBackdrop dockMaterial motionKey={selected??path} testID="court-bottom-chrome" style={{borderRadius:32,borderWidth:0,width:"100%",maxWidth:chromeMaximumWidth,alignSelf:"center"}}>
      <View testID="native-tab-bar-content" accessibilityRole="tablist" style={{flexDirection:"row",direction:nativeDirection(language),paddingVertical:4,paddingHorizontal:6}}>
        {visibleMainDock(dockLayout).filter(item=>item.id!=="camera"||Platform.OS!=="web").map(item=>{
          const cameraUnavailable=item.id==="camera"&&!showCamera;
          const current=selected===item.id;
          const label=localized(item.label);
          const number=new Intl.NumberFormat(language);
          const badge=item.id==="messages"&&unread>0?(unread>99?number.format(99)+"+":number.format(unread)):null;
          return <Pressable key={item.id} testID={`orange-dock-${item.id}`} accessibilityRole="tab" accessibilityLabel={badge?`${label}, ${number.format(unread)} ${messagingCopy(language).unread}`:label} accessibilityHint={cameraUnavailable&&cameraUpgrade?localized("Membership"):undefined} accessibilityState={{selected:current}} aria-selected={current}
            accessibilityActions={item.id!=="camera"&&account&&!offline&&!loading?[{name:"quickCourt",label:"Quick Court"}]:undefined}
            onAccessibilityAction={event=>{if(event.nativeEvent.actionName==="quickCourt"&&account&&!offline&&!loading&&item.id!=="camera")setQuick({owner:account.user.id,path,id:item.id});}}
            delayLongPress={420} onLongPress={item.id!=="camera"&&account&&!offline&&!loading?()=>{haptic("tab");setQuick({owner:account.user.id,path,id:item.id});}:undefined}
            onPress={()=>{
              if(cameraUnavailable&&cameraUpgrade){haptic("tab");router.push("/membership");return;}
              if(path===mainDockRoutes[item.id])return;
              haptic("tab");
              if(item.id==="camera")router.navigate({pathname:mainDockRoutes.camera,params:{capture:"1"}});
              else router.navigate(mainDockRoutes[item.id]);
            }}
            style={({pressed})=>({flex:1,minWidth:0,minHeight:54,alignItems:"center",justifyContent:"center",borderRadius:24,backgroundColor:current?(theme.dark?"rgba(255,255,255,0.13)":"rgba(0,0,0,0.09)"):"transparent",opacity:pressed?.72:1})}>
            {({pressed})=><><Animated.View style={{width:item.id==="camera"?(asphaltHome?44:52):36,height:item.id==="camera"?(asphaltHome?44:48):36,borderRadius:item.id==="camera"&&asphaltHome?22:18,borderWidth:item.id==="camera"&&asphaltHome&&!cameraUnavailable?1:0,borderColor:theme.mode==="orange"?theme.onButton:theme.button,backgroundColor:item.id==="camera"&&!cameraUnavailable?cameraFill:"transparent",alignItems:"center",justifyContent:"center",
              ...(!reduced?{transform:[{scale:pressed?motion.tabIconPress:1}],transitionProperty:"transform" as const,transitionDuration:motion.pressFeedback,transitionTimingFunction:settleEase}:{})}}>
              <DockGlyph icon={item.icon} active={item.active} current={current} reduced={reduced} ink={item.id==="camera"&&!cameraUnavailable?cameraInk:current?theme.accentText:theme.foreground} quiet={item.id==="camera"&&!cameraUnavailable?cameraInk:theme.foreground}/>
              {badge?<View testID="hoopchat-dock-unread" pointerEvents="none" accessible={false} style={{position:"absolute",top:-1,end:-4,minWidth:17,borderRadius:9,paddingHorizontal:3,backgroundColor:theme.button,alignItems:"center"}}>
                <Text accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{color:theme.onButton,fontWeight:"800",fontSize:10}}>{badge}</Text></View>:null}
            </Animated.View>
            {current?<View pointerEvents="none" accessible={false} style={{position:"absolute",bottom:1,width:14,height:2,borderRadius:2,backgroundColor:theme.mode==="orange"?theme.chrome.ink:theme.button}}/>:null}</>}
          </Pressable>;
        })}
      </View>
    </GlassSurface>
    {activeQuick?<Sheet open onClose={()=>setQuick(null)} title="Quick Court">{shortcuts[activeQuick.id].map(item=><Pressable key={item.label} accessibilityRole="link" onPress={()=>{setQuick(null);haptic("tab");router.navigate(item.href);}} style={{minHeight:48,justifyContent:"center",borderBottomWidth:1,borderColor:theme.border}}><Text style={{color:theme.foreground,fontSize:15,fontWeight:"700"}}>{localized(item.label)}</Text></Pressable>)}</Sheet>:null}
  </View>;
});

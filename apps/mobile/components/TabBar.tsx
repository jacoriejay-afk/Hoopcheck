import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { gameSchedulePublished } from "../../../lib/game-schedule/release";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { chromeMaximumWidth, iosChromeGutter } from "../src/native/secondaryChrome";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, Text, View, type PressableProps } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useHaptics } from "../src/native/haptics";
import {feedDockRetap} from "../src/native/feedTabRetap";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { nativeDirection } from "../src/native/languageCopy";
import { useEntryTheme } from "../src/theme";
import { GlassSurface } from "./GlassSurface";
import { Sheet, type SheetCloseHandle } from "./Sheet";
import type { Href } from "expo-router";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useMfaSession } from "../src/native/mfa";
import { hoopCamDockState } from "../src/native/hoopCamDockState";
import { nativeFeatureText } from "../src/native/featureCopy";
import { useHoopChatUnread } from "../src/native/useHoopChatUnread";
import { messagingCopy } from "../../../lib/mobile-copy/messaging-copy";
import { useNetwork } from "../src/native/network";
import { privateCaptureAllowed } from "../src/native/privateVideoCapture";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import { highlightRendererAvailable } from "../src/native/highlightExport";
import { useIsNativeChromeHidden } from "../src/native/nativeChromeVisibility";
import { hideMainDock, visibleMainDock, mainDockRoutes, mainDockSelection, usesFloatingMainDock, mainDockBottomGap } from "../src/native/mainDock";

import {dockCompact,resetDockScroll} from "../src/native/dockScroll";
import { effectiveDockLayout } from "../src/native/main-dock-preference";
import { useMainDockPreference } from "../src/native/use-main-dock-preference";

type DockIconName=ComponentProps<typeof Ionicons>["name"];

const settleEase="ease-out" as const;
function dockNavigationTime() {
  return typeof performance!=="undefined"&&typeof performance.now==="function"?performance.now():Date.now();
}
function DockGlyph({ icon, active, current, reduced, quiet, ink }: {
  icon: DockIconName; active: DockIconName; current: boolean; reduced: boolean; quiet: string; ink: string;
}) {
  // The dock stays still; only the two glyph layers crossfade and settle.
  if(reduced||icon===active)return <Ionicons accessible={false} name={current?active:icon} size={24} color={current?ink:quiet}/>;
  const transition={
    transitionProperty:["opacity","transform"] as ("opacity"|"transform")[],transitionDuration:`${motion.tabGlyphSettle}ms` as const,transitionTimingFunction:settleEase,
  };
  return <View pointerEvents="none" accessible={false} style={{width:24,height:24}} importantForAccessibility="no-hide-descendants">
    <Animated.View style={{position:"absolute",opacity:current?0:1,...transition}}>
      <Ionicons accessible={false} name={icon} size={24} color={quiet}/>
    </Animated.View>
    <Animated.View style={{position:"absolute",opacity:current?1:0,transform:[{scale:current?1:motion.tabIconPress}],...transition}}>
      <Ionicons accessible={false} name={active} size={24} color={ink}/>
    </Animated.View>
  </View>;
}

// Animate the glyph and selection capsule, never the tab's hitbox or glass layers.
function TipOffTabPress({ children, animate, onLongPress, ...props }: Omit<PressableProps,"children" | "onPressIn" | "onPressOut"> & { children: ReactNode; animate: boolean }) {
  const scale=useSharedValue(1);
  useEffect(()=>{
    if(!animate){cancelAnimation(scale);scale.set(1);}
    return ()=>cancelAnimation(scale);
  },[animate,scale]);
  const visual=useAnimatedStyle(()=>({transform:[{scale:scale.get()}]}));
  return <Pressable {...props}
    onPressIn={()=>{if(animate)scale.set(withTiming(motion.tabIconPress,{duration:motion.pressFeedback,easing:motion.easeOut}));}}
    onLongPress={onLongPress?event=>{if(animate)scale.set(withTiming(motion.dockHoldScale,{duration:motion.pressFeedback,easing:motion.easeOut}));onLongPress(event);}:undefined}
    onPressOut={()=>{if(animate)scale.set(withSpring(1,{...motion.spring,overshootClamping:true}));}}>
    <Animated.View pointerEvents="none" style={[{alignItems:"center",justifyContent:"center",gap:2},animate?visual:undefined]}>{children}</Animated.View>
  </Pressable>;
}

export const TabBar=memo(function TabBar(){
  const path=usePathname(),router=useRouter(),theme=useEntryTheme(),insets=useSafeAreaInsets();
  const {language}=useNativeLanguage(),{account,loading}=useNativeAccount(),{offline}=useNetwork();
  const security=useMfaSession();
  const number=useMemo(()=>new Intl.NumberFormat(language),[language]);
  const [lastCameraReadyOwner,setLastCameraReadyOwner]=useState<string|null>(null);
  const hidden=useIsNativeChromeHidden(),reduced=useMotionSetting(),haptic=useHaptics();
  const floating=usesFloatingMainDock(path,Platform.OS);
  const dockSize=useAnimatedStyle(()=>({width:(`${floating&&Platform.OS==="ios"&&!reduced?100-18*dockCompact.get():100}%`) as `${number}%`}));
  useEffect(()=>{resetDockScroll();return()=>resetDockScroll();},[path]);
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
  const quickClose = useRef<SheetCloseHandle>(null);
  const pendingDockNavigation = useRef<{path:string;target:string;time:number}|null>(null);
  useLayoutEffect(()=>{pendingDockNavigation.current=null;},[path]);
  function navigateDock(target:string, action:()=>void) {
    const now=dockNavigationTime();
    const pending=pendingDockNavigation.current;
    if(pending?.path===path&&pending.target===target&&now>=pending.time&&now-pending.time<750)return;
    pendingDockNavigation.current={path,target,time:now};
    try { haptic("tab"); action(); }
    catch(error){pendingDockNavigation.current=null;throw error;}
  }
  const quickContext = useRef(activeQuick);
  const pendingQuick = useRef<{sheet:NonNullable<typeof quick>;href:Href}|null>(null);
  useLayoutEffect(()=>{
    quickContext.current=activeQuick;
    if(pendingQuick.current?.sheet!==activeQuick)pendingQuick.current=null;
  },[activeQuick]);
  useEffect(()=>{setQuick(null);},[path,account?.user.id,hidden,keyboard,offline,loading]);
  function selectQuick(href:Href) {
    const sheet=quickContext.current;
    if(!sheet||sheet!==activeQuick||pendingQuick.current)return;
    pendingQuick.current={sheet,href};
    if(!quickClose.current?.requestClose())pendingQuick.current=null;
    else haptic("tab");
  }
  function finishQuickClose() {
    const pending=pendingQuick.current;
    pendingQuick.current=null;
    setQuick(null);
    if(!pending||pending.sheet!==quickContext.current||pending.sheet!==activeQuick||!shortcuts[pending.sheet.id].some(item=>item.href===pending.href))return;
    router.navigate(pending.href);
  }
  // Keep a verified owner's camera color through a transient recheck, not their permission.
  const cameraSupported=highlightRendererAvailable();
  const showCamera=!loading&&!offline&&security.phase==="ready"&&account?.user.id===security.owner&&privateCaptureAllowed("highlight",account?.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account?.hasPaidMembership===true)&&cameraSupported;
  const cameraStatus=hoopCamDockState({owner:security.owner,lastReadyOwner:lastCameraReadyOwner,securityPhase:security.phase,checking:loading,offline,ready:showCamera});
  useEffect(()=>{
    if(showCamera)setLastCameraReadyOwner(security.owner);
    else if(!cameraStatus.busy || lastCameraReadyOwner!==security.owner)setLastCameraReadyOwner(null);
  },[showCamera,cameraStatus.busy,lastCameraReadyOwner,security.owner]);
  if(hidden||keyboard||hideMainDock(path))return null;

  const cameraUpgrade=!cameraStatus.busy&&!offline&&security.phase==="ready"&&account?.user.id===security.owner&&account?.tier==="free"&&account.hasPaidMembership===false&&privateCaptureAllowed("highlight",account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,true)&&cameraSupported;
  const android=Platform.OS==="android";
  const split=!android;
  const cameraFill=theme.button;
  const cameraInk=theme.onButton;
  const selected=mainDockSelection(path,dockLayout==="feed"||dockLayout==="chat-feed");
  const localized=(label:string)=>nativeNavigationText(language,label);
  const socialShortcuts:{label:string;href:Href}[]=[{label:"HoopFeed",href:"/feed"},{label:"HoopGroups",href:"/hoopgroups"},...(nativeCuratedReelsEnabled&&account?.features.canReadHoopFeed?[{label:"Reels",href:"/reels" as const}]:[])];
  const shortcuts:Record<keyof typeof mainDockRoutes,{label:string;href:Href}[]>={
    home:[...socialShortcuts,...(gameSchedulePublished&&account?.features.canUseLiveGameHub?[{label:"Game Schedule",href:"/fan-live" as const}]:[]),{label:"Notifications",href:"/notifications"}],
    explore:[{label:"Teams",href:"/teams"},{label:"Coaches",href:"/coaches"},{label:"Leagues",href:"/leagues"},...(canBrowsePlayers(account?.user.accountType)?[{label:"Players",href:"/players" as const}]:[]),...socialShortcuts],
    camera:[],feed:[{label:"Search & Explore",href:"/search"},{label:"HoopGroups",href:"/hoopgroups"},...(nativeCuratedReelsEnabled&&account?.features.canReadHoopFeed?[{label:"Reels",href:"/reels" as const}]:[]),{label:"Notifications",href:"/notifications"}],
    messages:[{label:"Notifications",href:"/notifications"},{label:"HoopChat",href:"/messages"},{label:"HoopGroups",href:"/hoopgroups"}],
    profile:[{label:"Connections",href:"/connections"},{label:"Membership",href:"/membership"},{label:"Settings",href:"/settings"}],
  };
  const tabs=visibleMainDock(dockLayout).filter(item=>item.id!=="camera"||Platform.OS!=="web");
  function renderTab(item: typeof tabs[number]) {
          const cameraAccent=item.id==="camera"&&cameraStatus.accent;
          const cameraBusy=item.id==="camera"&&cameraStatus.busy;
          const current=selected===item.id;
          const label=localized(item.label);
          const badge=item.id==="messages"&&unread>0?(unread>99?number.format(99)+"+":number.format(unread)):null;
          return <TipOffTabPress animate={Platform.OS==="ios"&&!reduced} key={item.id} testID={`orange-dock-${item.id}`} accessibilityRole="tab" accessibilityLabel={badge?`${label}, ${number.format(unread)} ${messagingCopy(language).unread}`:label} accessibilityHint={cameraBusy?nativeFeatureText(language,"Checking account…"):item.id==="camera"&&cameraUpgrade?localized("Membership"):undefined} accessibilityState={{selected:current,busy:cameraBusy}} aria-selected={current}
            accessibilityActions={item.id!=="camera"&&account&&!offline&&!loading?[{name:"quickCourt",label:"Quick Court"}]:undefined}
            onAccessibilityAction={event=>{if(!pendingQuick.current&&event.nativeEvent.actionName==="quickCourt"&&account&&!offline&&!loading&&item.id!=="camera")setQuick({owner:account.user.id,path,id:item.id});}}
            delayLongPress={330} onLongPress={item.id!=="camera"&&account&&!offline&&!loading?()=>{if(pendingQuick.current)return;haptic("tab");setQuick({owner:account.user.id,path,id:item.id});}:undefined}
            onPress={()=>{
              if(item.id==="camera"&&cameraUpgrade){navigateDock("/membership",()=>router.push("/membership"));return;}
              if(path===mainDockRoutes[item.id]){
                if(item.id==="feed"&&Platform.OS!=="web"&&!loading&&account?.features.canReadHoopFeed===true&&security.phase==="ready"&&security.owner===account.user.id&&feedDockRetap.emit(account.user.id))haptic("tab");
                return;
              }
              if(item.id==="camera")navigateDock(mainDockRoutes.camera,()=>router.navigate({pathname:mainDockRoutes.camera,params:{capture:"1"}}));
              else navigateDock(mainDockRoutes[item.id],()=>router.navigate(mainDockRoutes[item.id]));
            }}
            android_ripple={android?{color:theme.glassBrandTint,borderless:false}:undefined}
            style={({pressed})=>({flex:1,minWidth:0,minHeight:54,paddingVertical:android?3:0,alignItems:"center",justifyContent:"center",borderRadius:24,overflow:android?"hidden":"visible",opacity:pressed&&!android ? (Platform.OS === "ios" ? .85 : .75) : 1})}>
            <View style={{width:item.id==="camera"?44:android?54:Platform.OS==="ios"?44:40,height:item.id==="camera"?44:android?30:38,borderRadius:item.id==="camera"&&android?14:22,
              backgroundColor:cameraAccent?cameraFill:current?theme.chrome.selected:"transparent",
              borderWidth:!android&&(current||cameraAccent)?StyleSheet.hairlineWidth:0,
              borderColor:cameraAccent?"rgba(255,255,255,.42)":theme.glassBorder,alignItems:"center",justifyContent:"center"}}>
              <DockGlyph icon={item.icon} active={item.active} current={current} reduced={reduced}
                ink={cameraAccent?cameraInk:current&&!android?theme.accentText:theme.foreground}
                quiet={cameraAccent?cameraInk:android?theme.muted:theme.foreground}/>
              {badge?<View testID="hoopchat-dock-unread" pointerEvents="none" accessible={false} style={{position:"absolute",top:-1,end:-4,minWidth:17,borderRadius:9,paddingHorizontal:3,backgroundColor:theme.button,alignItems:"center"}}>
                <Text accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{color:theme.onButton,fontWeight:"800",fontSize:10}}>{badge}</Text></View>:null}
            </View>
            {android ? <Text accessible={false} numberOfLines={2} maxFontSizeMultiplier={1.3}
              style={{color:current?theme.foreground:theme.muted,fontSize:10,fontWeight:current?"700":"500",textAlign:"center",paddingHorizontal:1}}>
              {item.id==="explore"&&language==="en"?"Explore":label}
            </Text>:null}
          </TipOffTabPress>;
  }
  return <View testID="native-tab-bar" pointerEvents="box-none" style={{
    ...(floating?{position:"absolute",bottom:0,left:0,right:0,zIndex:3}:{backgroundColor:Platform.OS==="ios"?"transparent":theme.background}),
    paddingHorizontal:android?Math.max(insets.left,insets.right):iosChromeGutter(insets.left,insets.right),paddingBottom: insets.bottom+mainDockBottomGap,paddingTop:android?0:4,
    ...(android?{backgroundColor:theme.chrome.gradient[0],borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:theme.border}:null),
  }}>
    {floating&&Platform.OS==="web"?<View testID="web-dock-backdrop" pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFillObject,{backgroundColor:theme.background,opacity:.82}]}/>:null}
    <Animated.View testID="native-tab-bar-content" pointerEvents="box-none" accessibilityRole="tablist" style={[{flexDirection:"row",direction:nativeDirection(language),gap:split?8:0,maxWidth:chromeMaximumWidth,alignSelf:"center"},dockSize]}>
      {split?<View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFillObject,{flexDirection:"row",direction:nativeDirection(language),gap:8}]}>
        <GlassSurface navigation branded fixedBackdrop clearChrome testID="court-bottom-chrome" edgeTracer="dock" style={{borderRadius:32,borderWidth:StyleSheet.hairlineWidth,flex:4}}>{null}</GlassSurface>
        <GlassSurface navigation branded fixedBackdrop clearChrome testID="tip-off-profile-glass" edgeTracer="dock" style={{borderRadius:32,borderWidth:StyleSheet.hairlineWidth,flex:1}}>{null}</GlassSurface>
      </View>:null}
      <View pointerEvents="box-none" style={{flex:split?4:1,flexDirection:"row",direction:nativeDirection(language),paddingVertical:4,paddingHorizontal:split?5:0}}>
        {tabs.filter(item=>!split||item.id!=="profile").map(renderTab)}
      </View>
      {split?<View pointerEvents="box-none" style={{flex:1,paddingVertical:4,paddingHorizontal:4}}>{tabs.filter(item=>item.id==="profile").map(renderTab)}</View>:null}
    </Animated.View>
    {activeQuick?<Sheet open closeHandle={quickClose} onClose={finishQuickClose} title="Quick Court">{shortcuts[activeQuick.id].map(item=><Pressable key={item.label} accessibilityRole="link" onPress={()=>selectQuick(item.href)} style={({pressed})=>({minHeight:48,justifyContent:"center",borderBottomWidth:1,borderColor:theme.border,opacity:pressed?.65:1})}><Text style={{color:theme.foreground,fontSize:15,fontWeight:"700"}}>{localized(item.label)}</Text></Pressable>)}</Sheet>:null}
  </View>;
});

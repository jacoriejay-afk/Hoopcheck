import { courtChrome } from "../src/native/courtChrome";
import { motion } from "../src/motion/config";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Keyboard, Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { usePathname, useRouter } from "expo-router";
import { ArenaIcon } from "./ArenaIcon";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHaptics } from "../src/native/haptics";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { useEntryTheme } from "../src/theme";
import { GlassSurface } from "./GlassSurface";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { cancelAnimation, cubicBezier, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useHoopChatUnread } from "../src/native/useHoopChatUnread";
import { messagingCopy } from "../../../lib/mobile-copy/messaging-copy";
import { useNetwork } from "../src/native/network";

const tabs = [
  { route: "/dashboard", label: "Home", icon: "home" },
  { route: "/feed", label: "HoopFeed", icon: "feed" },
  { route: "/search", label: "Search", icon: "search" },
  { route: "/notifications", label: "Alerts", icon: "alerts" },
  { route: "/account", label: "Account", icon: "account" },
] as const;
export const TabBar = memo(function TabBar() {
  const path = usePathname();
  const {language} = useNativeLanguage();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible?.() ?? false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const router = useRouter();
  const theme = useEntryTheme();
  const {account,loading:accountLoading} = useNativeAccount();
  const {offline} = useNetwork();
  const chatUnread=useHoopChatUnread(accountLoading?null:account?.user.id??null,offline);
  const unreadLabel=messagingCopy(language).unread;
  const canCreate = !accountLoading && !offline && Boolean(account?.features?.canReadHoopFeed && account?.features?.canWriteHoopFeed);
  const insets = useSafeAreaInsets();
  const haptic = useHaptics();
  const pending = useRef<{ route: string; startedAt: number } | null>(null);
  const [width, setWidth] = useState(0);
  const directory = /^\/(teams|players|coaches|leagues|womens)(\/|$)/.test(path);
  // Keep the owning destination highlighted on related screens without changing routes.
  const community = /^\/(reels|fan-feed|feed-welcome|hoopgroups)(\/|$)/.test(path) || /^\/team-hub\/groups(\/|$)/.test(path);
  const accountDestination = /^\/(settings|membership|connections|about)(\/|$)/.test(path);
  const orangeGroups = /^\/hoopgroups(?:\/[^/]+)?$/.test(path) || /^\/team-hub\/groups(?:\/[^/]+)?$/.test(path);
  const orangeDetail = /^\/(?:coaches|leagues|womens\/leagues)\/[^/]+$/.test(path);
  const orangeDirectory = orangeDetail || ["/players","/teams","/womens","/player-market"].includes(path) || (/^\/(players|teams|womens)\/[^/]+$/.test(path) && path !== "/womens/leagues");
  const socialDock = orangeGroups || orangeDirectory || ["/dashboard", "/settings", "/feed", "/search", "/messages", "/account", "/reels", "/notifications", "/membership", "/appearance", "/account/highlight-camera", "/account/reel-submissions"].includes(path);
  const socialRoutes = ["/feed","/search","/messages","/account"] as const;
  const socialIndex = path === "/feed" || path === "/reels" || orangeGroups ? 0 : path === "/search" || orangeDirectory ? 1 : path === "/messages" ? 2 : ["/account","/settings","/membership","/appearance","/account/reel-submissions","/account/highlight-camera"].includes(path) ? 3 : -1;
  const index = community ? 1 : /^\/messages(\/|$)/.test(path) ? 3 : path === "/fan-live" ? 0 : accountDestination ? 4 : directory ? 2 : tabs.findIndex(tab => path === tab.route || path.startsWith(tab.route + "/"));
  useEffect(() => { pending.current = null; }, [path]);
  const reduced = useMotionSetting();
  const indicatorX = useSharedValue(0);
  const previousLayout = useRef({width:0,index:-1});
  useEffect(() => {
    const previous = previousLayout.current;
    previousLayout.current = {width,index};
    cancelAnimation(indicatorX);
    const destination = Math.max(0,index) * width / tabs.length;
    if (reduced || previous.width !== width || previous.index < 0 || index < 0) indicatorX.set(destination);
    else indicatorX.set(withTiming(destination,{duration:220,easing:Easing.out(Easing.cubic)}));
    return () => cancelAnimation(indicatorX);
  }, [width,index,reduced,indicatorX]);
  const indicatorStyle = useAnimatedStyle(() => ({transform:[{translateX:indicatorX.get()}]}));
  const select = useCallback((route: (typeof tabs)[number]["route"] | "/messages") => {
    if (route === path) return;
    // Suppress double taps without permanently blocking a stalled destination.
    const now = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
    if (pending.current?.route === route) {
      const elapsed = now - pending.current.startedAt;
      if (elapsed >= 0 && elapsed < 750) return;
    }
    pending.current = { route, startedAt: now };
    try {
      haptic("tab");
      router.navigate(route);
    } catch (error) {
      pending.current = null;
      throw error;
    }
  }, [haptic, path, router]);
  const slide = useMemo(() => Gesture.Pan()
    .enabled(width > 0 && (socialDock || index >= 0))
    .activeOffsetX([-12, 12])
    .failOffsetY([-10, 10])
    .runOnJS(true)
    .onEnd(({ translationX }, success) => {
      if (!success || width <= 0) return;
      if (socialDock) {
        const delta = Math.round(translationX / (width / 5));
        if (!delta) return;
        const destination = Math.max(0, Math.min(socialRoutes.length - 1, socialIndex + delta));
        if (destination !== socialIndex) select(socialRoutes[destination]);
        return;
      }
      if (index < 0) return;
      const destination = Math.max(0, Math.min(tabs.length - 1, index + Math.round(translationX / (width / tabs.length))));
      if (destination !== index) select(tabs[destination].route);
    }), [width, index, select, socialDock, socialIndex]);
  if (keyboardVisible) return null;
  if (["/", "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/auth/callback", "/choose-username", "/pre-sign", "/link-unavailable", "/legal"].includes(path)) return null;
  if (socialDock) {
    const overlayDock = orangeDetail || ["/feed", "/search", "/reels"].includes(path) || (/^\/(players|teams|womens)\/[^/]+$/.test(path) && path !== "/womens/leagues");
    const dock = [
      {key:"feed",label:"Feed",icon:"home-outline",selected:path==="/feed"||path==="/reels"||orangeGroups,action:()=>select("/feed")},
      {key:"explore",label:"Explore",icon:"search-outline",selected:path==="/search"||orangeDirectory,action:()=>select("/search")},
      {key:"create",label:"Create",icon:"add",selected:false,action:()=>{if(path==="/feed")router.setParams({compose:"1"});else router.navigate({pathname:"/feed",params:{compose:"1"}});}},
      {key:"messages",label:"Messages",icon:"chatbubble-outline",selected:path==="/messages",action:()=>select("/messages")},
      {key:"you",label:"You",icon:"person-outline",selected:["/account","/settings","/membership","/appearance","/account/reel-submissions","/account/highlight-camera"].includes(path),action:()=>select("/account")},
    ] as const;
    return <View testID="native-tab-bar" style={{...(overlayDock?{position:"absolute" as const,left:0,right:0,bottom:0,zIndex:40}:{}),backgroundColor:overlayDock?"transparent":theme.dark?theme.background:"#FCF6EF",paddingHorizontal:Math.max(12,insets.left,insets.right),paddingBottom:insets.bottom+8,paddingTop:overlayDock?0:4}}>
      <GlassSurface navigation branded court testID="court-bottom-chrome" style={{borderRadius:32,width:"100%",maxWidth:638,alignSelf:"center"}}><View testID="native-tab-bar-content" onLayout={event=>setWidth(event.nativeEvent.layout.width)}><GestureDetector gesture={slide} touchAction="pan-y"><View accessibilityRole="tablist" style={{flexDirection:"row",paddingVertical:5,paddingHorizontal:4}}>
        {dock.map(item=>{const create=item.key==="create";const disabled=create&&!canCreate;const label=nativeNavigationText(language,item.label);const badge=item.key==="messages"&&chatUnread>0?(chatUnread>99?"99+":new Intl.NumberFormat(language).format(chatUnread)):null;return <Pressable key={item.key} testID={`orange-dock-${item.key}`} accessibilityRole={create?"button":"tab"} accessibilityLabel={badge?`${label}, ${badge} ${unreadLabel}`:label} accessibilityState={{selected:item.selected,disabled}} aria-selected={create?undefined:item.selected} disabled={disabled} onPress={()=>{if(disabled)return;if(create)haptic("tab");item.action();}} style={({pressed})=>({flex:1,minWidth:0,minHeight:58,alignItems:"center",justifyContent:"center",gap:2,opacity:disabled?.45:pressed?.7:1,paddingVertical:3,paddingHorizontal:1,borderRadius:26,backgroundColor:item.selected?courtChrome.pressed:"transparent"})}>
          {({pressed})=><Animated.View style={{width:38,height:38,borderRadius:19,backgroundColor:create?"#F54B0B":"transparent",alignItems:"center",justifyContent:"center",...(!reduced?{transform:[{scale:pressed?motion.tabIconPress:1}],transitionProperty:"transform" as const,transitionDuration:motion.pressFeedback,transitionTimingFunction:cubicBezier(.23,1,.32,1)}:{})}}><Ionicons name={item.icon} size={create?29:25} color={create||item.selected?courtChrome.ink:courtChrome.quiet}/>{badge?<View testID="hoopchat-dock-unread" pointerEvents="none" accessible={false} style={{position:"absolute",top:0,end:-7,minWidth:17,borderRadius:9,paddingHorizontal:3,backgroundColor:theme.button,alignItems:"center"}}><Text style={{color:theme.onButton,fontWeight:"800",fontSize:10}}>{badge}</Text></View>:null}</Animated.View>}
        </Pressable>;})}
      </View></GestureDetector></View></GlassSurface>
    </View>;
  }
  const activeWidth = width > 0 ? width / tabs.length : 0;
  // At compact phone widths keep the full brand label on one line at default text scale.
  // Larger accessibility text may still wrap; never disable font scaling or truncate.
  const compactLabels = activeWidth > 0 && activeWidth < 66;
  // Directory lists keep navigation in flow so rows never scroll behind glass.
  // Only screens with explicit scroll clearance use the overlay. Form/chat routes
  // retain in-flow navigation until their input surfaces are migrated.
  const floating = ["/feed", "/fan-feed", "/reels", "/search"].includes(path) || (path !== "/womens/leagues" && /^\/(players|teams|leagues|womens)\/[^/]+$/.test(path)) || /^\/womens\/leagues\/[^/]+$/.test(path);
  return <View testID="native-tab-bar" style={{
      ...(floating ? { position: "absolute" as const, left: 0, right: 0, bottom: 0, zIndex: 40 } : {}),
      paddingHorizontal: Math.max(path === "/feed" ? 12 : 10, insets.left, insets.right),
      paddingBottom: insets.bottom + (path === "/feed" ? 8 : 0), paddingTop: 2,
      backgroundColor: floating ? "transparent" : theme.background,
    }}>
    <GlassSurface navigation branded={path !== "/feed"} motionKey={index} style={{borderRadius:path === "/feed" ? 32 : 24}}><View testID="native-tab-bar-content" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {path !== "/feed" && index >= 0 && activeWidth > 0 ? <Animated.View pointerEvents="none" style={[{
      position: "absolute", left: activeWidth * .30, bottom: 2, height: theme.courtside.navigation.indicatorHeight,
      width: activeWidth * .40, borderRadius: 2,
      backgroundColor: theme.accent, zIndex: 1,
    },indicatorStyle]} /> : null}
    <GestureDetector gesture={slide} touchAction="pan-y"><View accessibilityRole="tablist" style={{ flexDirection: "row", paddingVertical: theme.courtside.navigation.tabPadding }}>
      {tabs.map((tab, i) => {
        const selected = index === i;
        const label = nativeNavigationText(language,tab.label);
        return <Pressable key={tab.route} testID={`tab-${tab.label.toLowerCase()}`}
          accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={label}
          onPress={() => select(tab.route)}
          style={({ pressed }) => ({
            flex: 1, minWidth: 0, minHeight: theme.courtside.navigation.tabHeight,
            paddingVertical: 3, alignItems: "center", justifyContent: "center",
            gap: theme.courtside.navigation.tabGap, opacity: pressed ? .72 : 1,
            borderRadius: path === "/feed" ? 26 : 18, overflow: "hidden",
          })}>
            {selected && path === "/feed" ? <View pointerEvents="none" style={{position:"absolute",top:2,bottom:2,left:3,right:3,borderRadius:24,backgroundColor:theme.dark?"rgba(255,90,31,.22)":"rgba(245,75,11,.10)"}}/> : selected ? <LinearGradient pointerEvents="none" colors={theme.dark?["rgba(255,106,0,.28)","rgba(255,106,0,.03)"]:["rgba(255,106,0,.17)","rgba(255,106,0,.02)"]} style={{position:"absolute",top:3,bottom:3,left:3,right:3,borderRadius:18}}/> : null}
            <View style={{width:42,maxWidth:"90%",minHeight:theme.courtside.navigation.iconSize+5,borderRadius:theme.radius.control,backgroundColor:"transparent",alignItems:"center",justifyContent:"center"}}>{tab.icon === "home" ? <Ionicons name={selected ? "home" : "home-outline"} size={theme.courtside.navigation.iconSize - 2} color={selected ? theme.accent : theme.muted} /> : tab.icon === "search" ? <Ionicons name={selected ? "search" : "search-outline"} size={theme.courtside.navigation.iconSize - 2} color={selected ? theme.accent : theme.muted} /> : <ArenaIcon name={tab.icon} size={theme.courtside.navigation.iconSize} active={selected} color={selected ? theme.accent : theme.muted}/>}</View>
            <Text testID={`tab-label-${tab.label.toLowerCase()}`} style={{
              fontFamily: theme.type.ui.fontFamily, ...theme.type.navigationLabel, textAlign: "center", maxWidth: "100%", flexShrink: 1,
              fontSize: compactLabels ? 10 : theme.type.navigationLabel.fontSize,
              letterSpacing: compactLabels ? 0 : theme.type.navigationLabel.letterSpacing,
              fontWeight: selected ? (compactLabels ? "600" : "700") : "500",
              color: selected ? theme.accentText : theme.muted,
            }}>{label}</Text>
        </Pressable>;
      })}
    </View></GestureDetector>
    </View></GlassSurface>
  </View>;
});
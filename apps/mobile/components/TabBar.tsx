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
import Animated, { cancelAnimation, cubicBezier, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { courtChrome } from "../src/native/courtChrome";
import { motion } from "../src/motion/config";
import { useMotionSetting } from "../src/motion/Provider";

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
  const insets = useSafeAreaInsets();
  const haptic = useHaptics();
  const pending = useRef<{ route: string; startedAt: number } | null>(null);
  const [width, setWidth] = useState(0);
  const directory = /^\/(teams|players|coaches|leagues|womens)(\/|$)/.test(path);
  // Keep the owning destination highlighted on related screens without changing routes.
  const community = /^\/(reels|fan-feed|feed-welcome|hoopgroups)(\/|$)/.test(path) || /^\/team-hub\/groups(\/|$)/.test(path);
  const account = /^\/(settings|membership|connections|about)(\/|$)/.test(path);
  const index = community ? 1 : /^\/messages(\/|$)/.test(path) ? 3 : path === "/fan-live" ? 0 : account ? 4 : directory ? 2 : tabs.findIndex(tab => path === tab.route || path.startsWith(tab.route + "/"));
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
    else indicatorX.set(withTiming(destination,{duration:motion.tabSettle,easing:motion.easeOut}));
    return () => cancelAnimation(indicatorX);
  }, [width,index,reduced,indicatorX]);
  const indicatorStyle = useAnimatedStyle(() => ({transform:[{translateX:indicatorX.get()}]}));
  const select = useCallback((route: (typeof tabs)[number]["route"]) => {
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
    .enabled(width > 0 && index >= 0)
    .activeOffsetX([-12, 12])
    .failOffsetY([-10, 10])
    .runOnJS(true)
    .onEnd(({ translationX }, success) => {
      if (!success || index < 0 || width <= 0) return;
      const destination = Math.max(0, Math.min(tabs.length - 1, index + Math.round(translationX / (width / tabs.length))));
      if (destination !== index) select(tabs[destination].route);
    }), [width, index, select]);
  if (keyboardVisible) return null;
  if (["/", "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/auth/callback", "/choose-username", "/pre-sign", "/link-unavailable", "/legal"].includes(path)) return null;
  const activeWidth = width > 0 ? width / tabs.length : 0;
  // At compact phone widths keep the full brand label on one line at default text scale.
  // Larger accessibility text may still wrap; never disable font scaling or truncate.
  const compactLabels = activeWidth > 0 && activeWidth < 66;
  // Directory lists keep navigation in flow so rows never scroll behind glass.
  // Only screens with explicit scroll clearance use the overlay. Form/chat routes
  // retain in-flow navigation until their input surfaces are migrated.
  const floating = ["/fan-feed", "/reels", "/search"].includes(path) || (path !== "/womens/leagues" && /^\/(players|teams|leagues|womens)\/[^/]+$/.test(path)) || /^\/womens\/leagues\/[^/]+$/.test(path);
  return <View testID="native-tab-bar" style={{
      ...(floating ? { position: "absolute" as const, left: 0, right: 0, bottom: 0, zIndex: 40 } : {}),
      paddingHorizontal: Math.max(13, insets.left, insets.right),
      paddingBottom: insets.bottom, paddingTop: 2,
      backgroundColor: floating ? "transparent" : theme.background,
    }}>
    <GlassSurface navigation branded court testID="court-bottom-chrome" style={{width:"100%",maxWidth:638,alignSelf:"center"}}><View testID="native-tab-bar-content" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {index >= 0 && activeWidth > 0 ? <Animated.View testID="tab-active-glass" pointerEvents="none" accessible={false} style={[{
      position:"absolute", left:3, top:5, bottom:5, width:Math.max(0,activeWidth-6), borderRadius:16,
    },indicatorStyle]}>
      <LinearGradient colors={courtChrome.focus}
        style={{position:"absolute",top:0,bottom:0,left:0,right:0,borderRadius:16}}/>
      <View style={{position:"absolute",alignSelf:"center",bottom:1,width:"36%",height:theme.courtside.navigation.indicatorHeight,borderRadius:2,backgroundColor:courtChrome.keyline,transform:[{skewX:"-17deg"}]}}/>
    </Animated.View> : null}
    <GestureDetector gesture={slide} touchAction="pan-y"><View accessibilityRole="tablist" style={{ flexDirection: "row", paddingVertical: theme.courtside.navigation.tabPadding }}>
      {tabs.map((tab, i) => {
        const selected = index === i;
        const label = nativeNavigationText(language,tab.label);
        return <Pressable key={tab.route} testID={`tab-${tab.label.toLowerCase()}`}
          accessibilityRole="tab" accessibilityState={{ selected }} aria-selected={selected} accessibilityLabel={label}
          onPress={() => select(tab.route)}
          style={({ pressed }) => ({
            flex: 1, minWidth: 0, minHeight: theme.courtside.navigation.tabHeight,
            paddingVertical: 3, alignItems: "center", justifyContent: "center",
            gap: theme.courtside.navigation.tabGap, opacity: pressed ? .72 : 1,
            borderRadius: 18, overflow: "hidden",
          })}>
          {({ pressed }) => <>
            <Animated.View style={{width:42,maxWidth:"90%",minHeight:theme.courtside.navigation.iconSize+5,borderRadius:theme.radius.control,backgroundColor:"transparent",alignItems:"center",justifyContent:"center",...(!reduced ? {transform:[{scale:pressed?motion.tabIconPress:1}],transitionProperty:"transform" as const,transitionDuration:motion.pressFeedback,transitionTimingFunction:cubicBezier(.23,1,.32,1)} : {})}}>{tab.icon === "home" ? <Ionicons name={selected ? "home" : "home-outline"} size={theme.courtside.navigation.iconSize - 2} color={selected ? courtChrome.ink : courtChrome.quiet} /> : tab.icon === "search" ? <Ionicons name={selected ? "search" : "search-outline"} size={theme.courtside.navigation.iconSize - 2} color={selected ? courtChrome.ink : courtChrome.quiet} /> : <ArenaIcon name={tab.icon} size={theme.courtside.navigation.iconSize} active={selected} color={selected ? courtChrome.ink : courtChrome.quiet}/>}</Animated.View>
            <Text testID={`tab-label-${tab.label.toLowerCase()}`} style={{
              fontFamily: theme.type.ui.fontFamily, ...theme.type.navigationLabel, textAlign: "center", maxWidth: "100%", flexShrink: 1,
              fontSize: compactLabels ? 10 : theme.type.navigationLabel.fontSize,
              letterSpacing: compactLabels ? 0 : theme.type.navigationLabel.letterSpacing,
              fontWeight: selected ? (compactLabels ? "600" : "700") : "500",
              color: selected ? courtChrome.ink : courtChrome.quiet,
            }}>{label}</Text>
          </>}
        </Pressable>;
      })}
    </View></GestureDetector>
    </View></GlassSurface>
  </View>;
});
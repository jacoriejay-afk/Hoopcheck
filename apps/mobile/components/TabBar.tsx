import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Keyboard, Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHaptics } from "../src/native/haptics";
import { useEntryTheme } from "../src/theme";

const tabs = [
  { route: "/dashboard", label: "Home", icon: "home-outline", active: "home" },
  { route: "/feed", label: "HoopFeed", icon: "basketball-outline", active: "basketball" },
  { route: "/search", label: "Search", icon: "compass-outline", active: "compass" },
  { route: "/notifications", label: "Alerts", icon: "notifications-outline", active: "notifications" },
  { route: "/account", label: "Account", icon: "person-circle-outline", active: "person-circle" },
] as const;
export const TabBar = memo(function TabBar() {
  const path = usePathname();
  // Start opaque until the accessibility preference is known.
  const [reduceTransparency, setReduceTransparency] = useState(true);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let active = true;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(value => { if (active) setReduceTransparency(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceTransparencyChanged", setReduceTransparency);
    return () => { active = false; subscription.remove(); };
  }, []);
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
  const pending = useRef<string | null>(null);
  const [width, setWidth] = useState(0);
  const directory = /^\/(teams|players|coaches|leagues|womens)(\/|$)/.test(path);
  // Keep the owning destination highlighted on related screens without changing routes.
  const community = /^\/(reels|fan-feed|feed-welcome|hoopgroups)(\/|$)/.test(path) || /^\/team-hub\/groups(\/|$)/.test(path);
  const account = /^\/(settings|membership|connections|about)(\/|$)/.test(path);
  const index = community ? 1 : /^\/messages(\/|$)/.test(path) ? 3 : path === "/fan-live" ? 0 : account ? 4 : directory ? 2 : tabs.findIndex(tab => path === tab.route || path.startsWith(tab.route + "/"));
  useEffect(() => { pending.current = null; }, [path]);
  const select = useCallback((route: (typeof tabs)[number]["route"]) => {
    if (route === path || pending.current === route) return;
    pending.current = route;
    haptic("tab");
    router.navigate(route);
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
  const translucent = Platform.OS === "ios" && !reduceTransparency;
  const nativeGlass = translucent && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  const activeWidth = width > 0 ? width / tabs.length : 0;
  // Only screens with explicit scroll clearance use the overlay. Form/chat routes
  // retain in-flow navigation until their input surfaces are migrated.
  const floating = ["/dashboard", "/fan-feed", "/reels", "/search", "/teams", "/coaches", "/leagues", "/womens"].includes(path) || (path !== "/womens/leagues" && /^\/(players|teams|leagues|womens)\/[^/]+$/.test(path)) || /^\/womens\/leagues\/[^/]+$/.test(path);
  return <View testID="native-tab-bar" onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{
      ...(floating ? { position: "absolute" as const, left: 0, right: 0, bottom: 0, zIndex: 40 } : {}),
      marginHorizontal: 16 + Math.max(insets.left, insets.right),
      marginBottom: Math.max(9, insets.bottom), borderRadius: 22,
      borderCurve: "continuous", overflow: "hidden",
      backgroundColor: nativeGlass ? "transparent" : translucent ? theme.glassFill : theme.surface,
      borderWidth: nativeGlass ? 0 : StyleSheet.hairlineWidth, borderColor: theme.dark ? "rgba(255,255,255,.18)" : "rgba(30,42,70,.14)",
      shadowColor: "#000", shadowOffset: { width: 0, height: 7 },
      shadowOpacity: nativeGlass ? 0 : theme.dark ? .20 : .09, shadowRadius: 10, elevation: 8,
    }}>
    {nativeGlass ? <GlassView pointerEvents="none" accessible={false} glassEffectStyle="regular" style={[StyleSheet.absoluteFill, { borderRadius: 22 }]} /> :
      translucent ? <BlurView pointerEvents="none" accessible={false} intensity={55}
        tint={theme.dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
    {index >= 0 && activeWidth > 0 ? <View pointerEvents="none" style={{
      position: "absolute", left: index * activeWidth + activeWidth * .30, top: 0, height: 2,
      width: activeWidth * .40, borderRadius: 2,
      backgroundColor: theme.accent,
    }} /> : null}
    <GestureDetector gesture={slide} touchAction="pan-y"><View accessibilityRole="tablist" style={{ flexDirection: "row", paddingVertical: 4 }}>
      {tabs.map((tab, i) => {
        const selected = index === i;
        const label = tab.label;
        return <Pressable key={tab.route} testID={`tab-${tab.label.toLowerCase()}`}
          accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={label}
          onPress={() => select(tab.route)}
          style={({ pressed }) => ({
            flex: 1, minWidth: 0, minHeight: 50,
            paddingVertical: 3, alignItems: "center", justifyContent: "center",
            gap: 3, opacity: pressed ? .82 : 1,
          })}>
            <View style={{width:42,maxWidth:"90%",height:29,borderRadius:10,backgroundColor:selected? "#FF5A1F":"transparent",alignItems:"center",justifyContent:"center"}}><Ionicons name={selected ? tab.active : tab.icon} size={theme.courtside.navigation.iconSize}
              color={selected ? "#171717" : theme.muted} /></View>
            <Text numberOfLines={1} style={{
              fontFamily: theme.type.ui.fontFamily, fontSize: 11,
              letterSpacing: .1, fontWeight: selected ? "700" : "500",
              color: selected ? theme.accent : theme.muted,
            }}>{label}</Text>
        </Pressable>;
      })}
    </View></GestureDetector>
  </View>;
});
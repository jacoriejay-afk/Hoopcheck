import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Keyboard, Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { usePathname, useRouter } from "expo-router";
import { ArenaIcon } from "./ArenaIcon";
import { Ionicons } from "@expo/vector-icons";
import { glassMaterial } from "../src/native/glassPreference";
import { observeReducedTransparency } from "../src/native/reducedTransparency";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHaptics } from "../src/native/haptics";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { useEntryTheme } from "../src/theme";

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
  // Start opaque until the accessibility preference is known.
  const [reduceTransparency, setReduceTransparency] = useState(true);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    return observeReducedTransparency(
      () => AccessibilityInfo.isReduceTransparencyEnabled(),
      listener => AccessibilityInfo.addEventListener("reduceTransparencyChanged", listener),
      setReduceTransparency,
    );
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
  const pending = useRef<{ route: string; startedAt: number } | null>(null);
  const [width, setWidth] = useState(0);
  const directory = /^\/(teams|players|coaches|leagues|womens)(\/|$)/.test(path);
  // Keep the owning destination highlighted on related screens without changing routes.
  const community = /^\/(reels|fan-feed|feed-welcome|hoopgroups)(\/|$)/.test(path) || /^\/team-hub\/groups(\/|$)/.test(path);
  const account = /^\/(settings|membership|connections|about)(\/|$)/.test(path);
  const index = community ? 1 : /^\/messages(\/|$)/.test(path) ? 3 : path === "/fan-live" ? 0 : account ? 4 : directory ? 2 : tabs.findIndex(tab => path === tab.route || path.startsWith(tab.route + "/"));
  useEffect(() => { pending.current = null; }, [path]);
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
  const policy = glassMaterial(theme.glass.material, Platform.OS !== "ios" || reduceTransparency);
  const translucent = !policy.opaque;
  const nativeGlass = translucent && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  const activeWidth = width > 0 ? width / tabs.length : 0;
  // At compact phone widths keep the full brand label on one line at default text scale.
  // Larger accessibility text may still wrap; never disable font scaling or truncate.
  const compactLabels = activeWidth > 0 && activeWidth < 66;
  // Directory lists keep navigation in flow so rows never scroll behind glass.
  // Only screens with explicit scroll clearance use the overlay. Form/chat routes
  // retain in-flow navigation until their input surfaces are migrated.
  const floating = ["/dashboard", "/fan-feed", "/reels", "/search"].includes(path) || (path !== "/womens/leagues" && /^\/(players|teams|leagues|womens)\/[^/]+$/.test(path)) || /^\/womens\/leagues\/[^/]+$/.test(path);
  return <View testID="native-tab-bar" onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{
      ...(floating ? { position: "absolute" as const, left: 0, right: 0, bottom: 0, zIndex: 40 } : {}),
      marginHorizontal: theme.courtside.navigation.horizontalInset + Math.max(insets.left, insets.right),
      marginBottom: Math.max(theme.courtside.navigation.safeBottom, insets.bottom), borderRadius: theme.glass.navigationRadius,
      borderCurve: "continuous", overflow: "hidden",
      backgroundColor: nativeGlass ? "transparent" : translucent ? theme.glassFill : theme.surface,
      borderWidth: nativeGlass ? 0 : StyleSheet.hairlineWidth, borderColor: translucent ? theme.glassBorder : theme.border,
      ...theme.navigationShadow, shadowOpacity: nativeGlass ? 0 : theme.navigationShadow.shadowOpacity,
    }}>
    {nativeGlass ? <GlassView pointerEvents="none" accessible={false} glassEffectStyle={policy.style} tintColor={policy.brandTint ? theme.glassBrandTint : undefined} colorScheme={theme.dark ? "dark" : "light"} style={[StyleSheet.absoluteFill, { borderRadius: theme.glass.navigationRadius }]} /> :
      translucent ? <BlurView pointerEvents="none" accessible={false} intensity={theme.glass.blurIntensity}
        tint={theme.dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
    {translucent && !nativeGlass && policy.brandTint ? <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.glassBrandTint }]} /> : null}
    {index >= 0 && activeWidth > 0 ? <View pointerEvents="none" style={{
      position: "absolute", left: index * activeWidth + activeWidth * .30, top: 0, height: theme.courtside.navigation.indicatorHeight,
      width: activeWidth * .40, borderRadius: 2,
      backgroundColor: theme.accent,
    }} /> : null}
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
          })}>
            <View style={{width:42,maxWidth:"90%",minHeight:theme.courtside.navigation.iconSize+5,borderRadius:theme.radius.control,backgroundColor:selected?theme.accentSurface:"transparent",alignItems:"center",justifyContent:"center"}}>{tab.icon === "home" ? <Ionicons name={selected ? "home" : "home-outline"} size={theme.courtside.navigation.iconSize - 2} color={selected ? theme.accent : theme.muted} /> : tab.icon === "search" ? <Ionicons name={selected ? "search" : "search-outline"} size={theme.courtside.navigation.iconSize - 2} color={selected ? theme.accent : theme.muted} /> : <ArenaIcon name={tab.icon} size={theme.courtside.navigation.iconSize} active={selected} color={selected ? theme.accent : theme.muted}/>}</View>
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
  </View>;
});
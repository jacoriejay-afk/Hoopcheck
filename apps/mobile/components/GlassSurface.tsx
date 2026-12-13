import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEntryTheme } from "../src/theme";
import { observeReducedTransparency } from "../src/native/reducedTransparency";

/**
 * Translucent iOS-style glass surface with an opaque high-contrast fallback.
 * Uses iOS 26 UIGlassEffect on compatible devices, with Expo Blur and solid
 * alternatives. Never blur a long scrolling list item by default.
 */
export function GlassSurface({
  children, style, intensity, solid = false, native = true, navigation = false, branded = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  solid?: boolean;
  native?: boolean;
  navigation?: boolean;
  /** Restrained orange reflection on glass chrome, never on accessibility fallback. */
  branded?: boolean;
}) {
  const theme = useEntryTheme();
  // The safe initial state is opaque until the OS accessibility setting loads.
  const [reduceTransparency, setReduceTransparency] = useState(true);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    return observeReducedTransparency(
      () => AccessibilityInfo.isReduceTransparencyEnabled(),
      listener => AccessibilityInfo.addEventListener("reduceTransparencyChanged", listener),
      setReduceTransparency,
    );
  }, []);
  // Content surfaces remain solid; glass is reserved for navigation and its controls.
  // One platform rule for glass (shared with TabBar): native GlassView is iOS-only;
  // every other platform gets the BlurView translucent fallback below. Reduce
  // Transparency forces the opaque fallback on iOS, where that setting is observed.
  const opaque = solid || !navigation || (Platform.OS === "ios" && reduceTransparency);
  // Guard both compiler and runtime API capability: older iOS 26 betas can crash.
  const nativeGlass = native && !opaque && Platform.OS === "ios"
    && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  return <View style={[{
    borderRadius: navigation ? theme.glass.navigationRadius : theme.radius.card, borderCurve: "continuous", overflow: "hidden",
    backgroundColor: opaque ? theme.surface : navigation ? "transparent" : theme.glassFill,
    borderWidth: theme.glass.borderWidth, borderColor: opaque ? theme.border : theme.glassBorder,
  }, style]}>
    {nativeGlass ? <GlassView pointerEvents="none" accessible={false}
      glassEffectStyle={navigation ? "clear" : "regular"} tintColor={navigation ? undefined : theme.glassTint}
      style={[StyleSheet.absoluteFill, { borderRadius: theme.glass.navigationRadius }]} /> :
      !opaque ? <BlurView pointerEvents="none" accessible={false}
        intensity={intensity ?? theme.glass.blurIntensity} tint={theme.dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
    {branded && !opaque ? <LinearGradient pointerEvents="none" accessible={false} colors={theme.dark?["rgba(255,255,255,.12)","rgba(10,10,10,.20)","rgba(255,90,31,.16)"]:["rgba(255,255,255,.40)","rgba(255,255,255,.14)","rgba(255,90,31,.07)"]} locations={[0,.55,1]} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/> : null}
    {children}
  </View>;
}

import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEntryTheme } from "../src/theme";
import { glassMaterial } from "../src/native/glassPreference";
import { observeReducedTransparency } from "../src/native/reducedTransparency";

/**
 * Translucent iOS-style glass surface with an opaque high-contrast fallback.
 * Uses iOS 26 UIGlassEffect on compatible devices, with Expo Blur and solid
 * alternatives. Never blur a long scrolling list item by default.
 */
export function GlassSurface({
  children, style, intensity, solid = false, native = true, navigation = false, darkChrome = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  darkChrome?: boolean;
  solid?: boolean;
  native?: boolean;
  navigation?: boolean;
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
  const material = theme.glass.material;
  // Only a few navigation surfaces render an effect; content lists stay solid.
  const policy = glassMaterial(material, Platform.OS !== "ios" || reduceTransparency, navigation && !solid);
  const opaque = policy.opaque;
  const dark = darkChrome || theme.dark;
  const shape = StyleSheet.flatten(style)?.borderRadius ?? (navigation ? theme.glass.navigationRadius : theme.radius.card);
  const fill = darkChrome ? "#09090B" : theme.surface;
  const tint = policy.brandTint ? theme.glassBrandTint : undefined;
  const nativeGlass = native && !opaque && Platform.OS === "ios"
    && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  return <View style={[{
    borderRadius: navigation ? theme.glass.navigationRadius : theme.radius.card, borderCurve: "continuous", overflow: "hidden",
    backgroundColor: opaque ? fill : "transparent",
    borderWidth: theme.glass.borderWidth, borderColor: opaque ? theme.border : theme.glassBorder,
  }, style]}>
    {nativeGlass ? <GlassView pointerEvents="none" accessible={false}
      glassEffectStyle={material === "tinted" ? "regular" : "clear"} tintColor={tint} colorScheme={dark ? "dark" : "light"}
      style={[StyleSheet.absoluteFill, { borderRadius: shape }]} /> :
      !opaque ? <BlurView pointerEvents="none" accessible={false}
        intensity={intensity ?? theme.glass.blurIntensity} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
    {!opaque && !nativeGlass && tint ? <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
    {children}
  </View>;
}

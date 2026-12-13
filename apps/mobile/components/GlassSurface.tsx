import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEntryTheme } from "../src/theme";
import { observeReducedTransparency } from "../src/native/reducedTransparency";

/**
 * Translucent iOS-style glass surface with an opaque high-contrast fallback.
 * Uses iOS 26 UIGlassEffect on compatible devices, with Expo Blur and solid
 * alternatives. Never blur a long scrolling list item by default.
 */
export function GlassSurface({
  children, style, intensity, solid = false, native = true, navigation = false, branded = false, motionKey,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  solid?: boolean;
  native?: boolean;
  navigation?: boolean;
  /** Restrained orange reflection on glass chrome, never on accessibility fallback. */
  branded?: boolean;
  /** Opt-in single reflection when a stable navigation destination changes. */
  motionKey?: string | number;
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
  const reduced = useMotionSetting();
  const reflection = useSharedValue(1);
  const animateReflection = branded && !opaque && !reduced && motionKey !== undefined;
  useEffect(() => {
    cancelAnimation(reflection);
    reflection.set(animateReflection ? 0 : 1);
    if (animateReflection) reflection.set(withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(reflection);
  }, [animateReflection, motionKey, reflection]);
  const reflectionStyle = useAnimatedStyle(() => ({ opacity: Math.sin(Math.PI * reflection.get()) * .24, transform: [{ translateX: (reflection.get() - .5) * 180 }, { skewX: "-24deg" }] }));
  return <View style={[{
    borderRadius: navigation ? theme.glass.navigationRadius : theme.radius.card, borderCurve: "continuous", overflow: "hidden",
    backgroundColor: opaque ? theme.surface : branded ? (theme.dark ? "rgba(20,20,20,.32)" : "rgba(255,255,255,.24)") : "transparent",
    borderWidth: theme.glass.borderWidth, borderColor: opaque ? theme.border : branded ? (theme.dark ? "rgba(255,255,255,.36)" : "rgba(255,255,255,.96)") : theme.glassBorder,
  }, style]}>
    {nativeGlass ? <GlassView pointerEvents="none" accessible={false}
      glassEffectStyle={branded ? "regular" : "clear"} tintColor={branded ? (theme.dark ? "rgba(22,20,19,.18)" : "rgba(255,255,255,.18)") : undefined}
      style={[StyleSheet.absoluteFill, { borderRadius: theme.glass.navigationRadius }]} /> :
      !opaque ? <BlurView pointerEvents="none" accessible={false}
        intensity={intensity ?? (branded ? 72 : theme.glass.blurIntensity)} tint={theme.dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
    {branded && !opaque ? <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <LinearGradient colors={theme.dark ? ["rgba(255,255,255,.24)","rgba(255,255,255,.06)","rgba(12,12,12,.18)","rgba(255,90,31,.20)"] : ["rgba(255,255,255,.86)","rgba(255,255,255,.32)","rgba(255,255,255,.12)","rgba(255,90,31,.10)"]} locations={[0,.19,.64,1]} start={{x:.12,y:0}} end={{x:.9,y:1}} style={StyleSheet.absoluteFill}/>
      <LinearGradient colors={["transparent",theme.dark?"rgba(255,144,82,.50)":"rgba(255,106,0,.24)","transparent"]} locations={[0,.55,1]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",bottom:0,left:0,right:0,height:1.5}}/>
      <LinearGradient colors={["transparent",theme.dark?"rgba(255,255,255,.70)":"#FFFFFF","transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",top:0,left:0,right:0,height:1}}/>
    </View> : null}
    {animateReflection ? <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[{position:"absolute",top:0,bottom:0,left:"28%",width:"44%"},reflectionStyle]}><LinearGradient colors={["transparent","#FFFFFF","transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={StyleSheet.absoluteFill}/></Animated.View> : null}
    {children}
  </View>;
}

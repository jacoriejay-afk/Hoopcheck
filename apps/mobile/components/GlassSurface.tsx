import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEntryTheme } from "../src/theme";
import { courtChrome, courtChromeOpacity } from "../src/native/courtChrome";
import { glassMaterial } from "../src/native/glassPreference";
import { observeReducedTransparency } from "../src/native/reducedTransparency";

/**
 * Translucent iOS-style glass surface with an opaque high-contrast fallback.
 * Uses iOS 26 UIGlassEffect on compatible devices, with Expo Blur and solid
 * alternatives. Never blur a long scrolling list item by default.
 */
export function GlassSurface({
  children, style, intensity, solid = false, native = true, navigation = false, fixedBackdrop = false, branded = false, darkChrome = false, motionKey, court = false, translucentContent = false, testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  darkChrome?: boolean;
  solid?: boolean;
  native?: boolean;
  navigation?: boolean;
  /** Live blur/compositing is reserved for persistent chrome outside scroll and media. */
  fixedBackdrop?: boolean;
  /** Restrained orange reflection on glass chrome, never on accessibility fallback. */
  branded?: boolean;
  /** Opt-in single reflection when a stable navigation destination changes. */
  motionKey?: string | number;
  court?: boolean;
  /** Opt-in for a single hero with its own contrast-safe scrim, never live blur. */
  translucentContent?: boolean;
  testID?: string;
}) {
  const theme = useEntryTheme();
  const material = theme.glass.material;
  const chromeCanSample = navigation && fixedBackdrop && !translucentContent && !solid && material !== "solid";
  const contentCanBlend = translucentContent && !solid && material !== "solid";
  // The safe initial state is opaque until the OS accessibility setting loads.
  const [reduceTransparency, setReduceTransparency] = useState(true);
  useEffect(() => {
    setReduceTransparency(true);
    if (!chromeCanSample && !contentCanBlend) return;
    if (contentCanBlend && Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const preference = window.matchMedia("(prefers-reduced-transparency: reduce)");
      const sync = () => setReduceTransparency(preference.matches);
      sync();
      preference.addEventListener?.("change", sync);
      return () => preference.removeEventListener?.("change", sync);
    }
    if (contentCanBlend && Platform.OS === "android") {
      setReduceTransparency(false); // A tinted scrim, not a live blur, on Android.
      return;
    }
    if (Platform.OS !== "ios") return;
    return observeReducedTransparency(
      () => AccessibilityInfo.isReduceTransparencyEnabled(),
      listener => AccessibilityInfo.addEventListener("reduceTransparencyChanged", listener),
      setReduceTransparency,
    );
  }, [chromeCanSample, contentCanBlend]);
  // Contained heroes reveal only their own designed backdrop; never sample neighboring content.
  const policy = contentCanBlend
    ? glassMaterial(material, reduceTransparency)
    : glassMaterial(material, Platform.OS !== "ios" || reduceTransparency, chromeCanSample);
  const opaque = policy.opaque;
  const dark = darkChrome || theme.dark;
  const shape = StyleSheet.flatten(style)?.borderRadius ?? (navigation ? theme.glass.navigationRadius : theme.radius.card);
  const courtColors = dark ? courtChrome.dark : courtChrome.light;
  const fill = court ? courtColors[0] : darkChrome ? "#09090B" : theme.surface;
  const strength = courtChromeOpacity(opaque, material);
  const wash = (hex: string) => `rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${strength})`;
  const tint = policy.brandTint ? theme.glassBrandTint : undefined;
  const liveBackdrop = chromeCanSample && !opaque && Platform.OS === "ios";
  const nativeGlass = native && liveBackdrop
    && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  return <View testID={testID} style={[{
    borderRadius: navigation ? theme.glass.navigationRadius : theme.radius.card, borderCurve: "continuous", overflow: "hidden",
    backgroundColor: opaque ? fill : "transparent",
    borderWidth: theme.glass.borderWidth, borderColor: opaque ? theme.border : branded && material === "system" ? (dark ? "rgba(255,255,255,.36)" : "rgba(255,255,255,.96)") : theme.glassBorder,
  }, court ? {borderColor:courtChrome.border} : null, style]}>
    {nativeGlass ? <GlassView pointerEvents="none" accessible={false}
      glassEffectStyle={material === "tinted" || (branded && material === "system") ? "regular" : "clear"} tintColor={tint} colorScheme={dark ? "dark" : "light"}
      style={[StyleSheet.absoluteFill, { borderRadius: shape }]} /> :
      liveBackdrop ? <BlurView pointerEvents="none" accessible={false}
        intensity={intensity ?? theme.glass.blurIntensity} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
    {!opaque && !nativeGlass && tint ? <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
    {branded && !opaque && material === "system" ? <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <LinearGradient colors={theme.dark ? ["rgba(255,255,255,.24)","rgba(255,255,255,.06)","rgba(12,12,12,.18)","rgba(255,90,31,.20)"] : ["rgba(255,255,255,.86)","rgba(255,255,255,.32)","rgba(255,255,255,.12)","rgba(255,90,31,.10)"]} locations={[0,.19,.64,1]} start={{x:.12,y:0}} end={{x:.9,y:1}} style={StyleSheet.absoluteFill}/>
      <LinearGradient colors={["transparent",theme.dark?"rgba(255,144,82,.50)":"rgba(255,106,0,.24)","transparent"]} locations={[0,.55,1]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",bottom:0,left:0,right:0,height:1.5}}/>
      <LinearGradient colors={["transparent",theme.dark?"rgba(255,255,255,.70)":"#FFFFFF","transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",top:0,left:0,right:0,height:1}}/>
    </View> : null}
    {court ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[wash(courtColors[0]),wash(courtColors[1])]} start={{x:0,y:.15}} end={{x:1,y:.85}} style={StyleSheet.absoluteFill}/>
      <LinearGradient colors={["transparent","rgba(255,211,178,.60)","transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",top:0,left:0,right:0,height:1}}/>
    </View> : null}
    {liveBackdrop && branded && material === "system" && motionKey !== undefined && !court ? <ChromeReflection motionKey={motionKey} /> : null}
    {children}
  </View>;
}


/** Never allocate a shared value or a UI-runtime animation for list/card glass. */
function ChromeReflection({ motionKey }: { motionKey: string | number }) {
  const reduced = useMotionSetting();
  return reduced ? null : <ChromeReflectionMotion motionKey={motionKey} />;
}

function ChromeReflectionMotion({ motionKey }: { motionKey: string | number }) {
  const reflection = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(reflection);
    reflection.set(0);
    reflection.set(withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(reflection);
  }, [motionKey, reflection]);
  const reflectionStyle = useAnimatedStyle(() => {
    const progress = reflection.get();
    return { opacity: Math.sin(Math.PI * progress) * .24, transform: [{ translateX: (progress - .5) * 180 }, { skewX: "-24deg" }] };
  });
  return <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[{position:"absolute",top:0,bottom:0,left:"28%",width:"44%"},reflectionStyle]}>
    <LinearGradient colors={["transparent","#FFFFFF","transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={StyleSheet.absoluteFill}/>
  </Animated.View>;
}

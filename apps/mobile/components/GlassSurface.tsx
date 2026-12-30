import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEntryTheme } from "../src/theme";
import { chromeReflectionColors, courtChromeOpacity, legacyClearChromeFloor } from "../src/native/courtChrome";
import { glassMaterial } from "../src/native/glassPreference";
import { TipOffChromeTracer } from "./TipOffChromeMotion";
import type { TipOffEdge } from "../src/motion/tipOffEdge";
import { observeReducedTransparency } from "../src/native/reducedTransparency";

// The Home header and split dock share one system read and event subscription.
const transparencyListeners = new Set<() => void>();
let reduceIOSTransparency = true;
let stopObservingTransparency: (() => void) | undefined;

function subscribeToIOSTransparency(listener: () => void) {
  transparencyListeners.add(listener);
  stopObservingTransparency ??= observeReducedTransparency(
    () => AccessibilityInfo.isReduceTransparencyEnabled(),
    onChange => AccessibilityInfo.addEventListener("reduceTransparencyChanged", onChange),
    value => {
      if (value === reduceIOSTransparency) return;
      reduceIOSTransparency = value;
      transparencyListeners.forEach(notify => notify());
    },
  );
  return () => {
    transparencyListeners.delete(listener);
    if (transparencyListeners.size) return;
    stopObservingTransparency?.();
    stopObservingTransparency = undefined;
    reduceIOSTransparency = true;
  };
}

const noTransparencySubscription = () => () => {};
const readIOSTransparency = () => reduceIOSTransparency;
const opaqueTransparency = () => true;

/**
 * Translucent iOS-style glass surface with an opaque high-contrast fallback.
 * Uses iOS 26 UIGlassEffect on compatible devices, with Expo Blur and solid
 * alternatives. Never blur a long scrolling list item by default.
 */
export function GlassSurface({
  children, style, intensity, solid = false, native = true, navigation = false, fixedBackdrop = false, branded = false, darkChrome = false, motionKey, court = false, translucentContent = false, clearChrome = false, edgeTracer, testID,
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
  /** Persistent chrome that intentionally stays transparent, without a heavy court wash. */
  clearChrome?: boolean;
  /** The focused top bar or main dock only; never put moving lights on cards. */
  edgeTracer?: TipOffEdge | false;
  testID?: string;
}) {
  const theme = useEntryTheme();
  const material = theme.glass.material;
  const chromeCanSample = navigation && fixedBackdrop && !translucentContent && !solid && material !== "solid";
  const contentCanBlend = navigation && translucentContent && !solid && material !== "solid";
  const webChrome = clearChrome && chromeCanSample && Platform.OS === "web";
  // The safe initial state is opaque until the OS accessibility setting loads.
  const [reduceOtherTransparency, setReduceOtherTransparency] = useState(true);
  const observeIOS = Platform.OS === "ios" && (chromeCanSample || contentCanBlend);
  const iosTransparency = useSyncExternalStore(
    observeIOS ? subscribeToIOSTransparency : noTransparencySubscription,
    observeIOS ? readIOSTransparency : opaqueTransparency,
    opaqueTransparency,
  );
  const reduceTransparency = Platform.OS === "ios" ? iosTransparency : reduceOtherTransparency;
  useEffect(() => {
    if (Platform.OS === "ios") return;
    setReduceOtherTransparency(true);
    if (!chromeCanSample && !contentCanBlend) return;
    if ((contentCanBlend || webChrome) && Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const preference = window.matchMedia("(prefers-reduced-transparency: reduce)");
      const sync = () => setReduceOtherTransparency(preference.matches || (webChrome &&
        !(window.CSS?.supports("backdrop-filter", "blur(8px)") || window.CSS?.supports("-webkit-backdrop-filter", "blur(8px)"))));
      sync();
      preference.addEventListener?.("change", sync);
      return () => preference.removeEventListener?.("change", sync);
    }
    if (contentCanBlend && Platform.OS === "android") {
      setReduceOtherTransparency(false); // A tinted scrim, not a live blur, on Android.
    }
  }, [chromeCanSample, contentCanBlend, webChrome]);
  // Contained heroes reveal only their own designed backdrop; never sample neighboring content.
  const policy = contentCanBlend || webChrome
    ? glassMaterial(material, reduceTransparency)
    : glassMaterial(material, Platform.OS !== "ios" || reduceTransparency, chromeCanSample);
  const opaque = policy.opaque;
  const dark = darkChrome || theme.dark;
  const shape = StyleSheet.flatten(style)?.borderRadius ?? (navigation ? theme.glass.navigationRadius : theme.radius.card);
  const courtColors = theme.chrome.gradient;
  const fill = court || clearChrome ? courtColors[0] : darkChrome ? "#09090B" : theme.surface;
  // Orange paint and light limestone need a stronger floor for reliable ink contrast.
  const strength = !theme.dark
    ? Math.max(.90, courtChromeOpacity(opaque, material))
    : courtChromeOpacity(opaque, material);
  const wash = (hex: string) => `rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${strength})`;
  // The neutral scrim protects ink; an orange rim, not an orange face, carries the brand.
  const tint = policy.brandTint && !court && !clearChrome ? theme.glassBrandTint : undefined;
  const chromeLayers = branded && navigation && !solid && material !== "solid"
    && (Platform.OS !== "ios" || !reduceTransparency) && (fixedBackdrop || translucentContent);
  const reflection = chromeReflectionColors(dark, material);
  const nativeGlassStyle = policy.style;
  const liveBackdrop = chromeCanSample && !opaque && Platform.OS === "ios";
  const nativeGlass = native && liveBackdrop
    && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  return <View testID={testID} style={[{
    borderRadius: navigation ? theme.glass.navigationRadius : theme.radius.card, borderCurve: "continuous", overflow: clearChrome && nativeGlass ? "visible" : "hidden",
    backgroundColor: opaque ? fill : "transparent",
    borderWidth: clearChrome && liveBackdrop ? StyleSheet.hairlineWidth : theme.glass.borderWidth, borderColor: opaque ? theme.border : theme.glassBorder,
  }, court ? {borderColor:theme.chrome.border} : null, style]}>
    {nativeGlass ? <GlassView pointerEvents="none" accessible={false}
      glassEffectStyle={nativeGlassStyle} tintColor={tint} colorScheme={dark ? "dark" : "light"}
      style={[StyleSheet.absoluteFill, { borderRadius: shape, borderCurve: "continuous" }]} /> :
      liveBackdrop ? <BlurView pointerEvents="none" accessible={false}
        intensity={intensity ?? theme.glass.blurIntensity} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
    {clearChrome && liveBackdrop && !nativeGlass ? <View testID="legacy-ios-clear-chrome-floor" pointerEvents="none" accessible={false}
      importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFillObject,{backgroundColor:legacyClearChromeFloor(courtColors[0],theme.dark)}]} /> : null}
    {webChrome && !opaque ? <View testID="web-clear-chrome-backdrop" pointerEvents="none" accessible={false}
      style={[StyleSheet.absoluteFill, {
        backgroundColor: dark ? "rgba(23,24,28,.32)" : "rgba(250,247,242,.38)",
        backdropFilter: "blur(8px) saturate(1.2)",
        WebkitBackdropFilter: "blur(8px) saturate(1.2)",
      } as ViewStyle]} /> : null}
    {!opaque && !nativeGlass && tint ? <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
    {court && !clearChrome && (!opaque || chromeLayers) ? <LinearGradient pointerEvents="none" accessible={false}
      colors={[wash(courtColors[0]), wash(courtColors[1])]} start={{x:0,y:.15}} end={{x:1,y:.85}} style={StyleSheet.absoluteFill}/> : null}
    {chromeLayers && !clearChrome ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[reflection.crown,"transparent","transparent",reflection.base]} locations={[0,.28,.74,1]} style={StyleSheet.absoluteFill}/>
      <LinearGradient colors={["transparent",reflection.sheen,"transparent"]} locations={[0,.42,1]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",top:0,left:0,right:0,height:1}}/>
      <LinearGradient colors={["transparent",reflection.orange,"transparent"]} locations={[0,.63,1]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",bottom:0,left:0,right:0,height:1}}/>
    </View> : null}
    {clearChrome && chromeLayers && !opaque ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill,{borderRadius:shape,overflow:"hidden"}]}>
      <LinearGradient colors={["transparent",theme.finish.highlight,"transparent"]} locations={[0,.38,1]}
        start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",top:0,left:6,right:6,height:StyleSheet.hairlineWidth}}/>
      <LinearGradient colors={["transparent",theme.finish.rim,"transparent"]} locations={[0,.65,1]}
        start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",bottom:0,left:6,right:6,height:StyleSheet.hairlineWidth}}/>
    </View> : null}
    {Platform.OS === "ios" && navigation && fixedBackdrop && branded && clearChrome && edgeTracer ? <TipOffChromeTracer edge={edgeTracer} radius={shape} dark={dark} /> : null}
    {liveBackdrop && branded && edgeTracer === undefined && motionKey !== undefined ? <ChromeReflection motionKey={motionKey} edgeOnly={clearChrome} /> : null}
    {children}
  </View>;
}


/** Never allocate a shared value or a UI-runtime animation for list/card glass. */
function ChromeReflection({ motionKey, edgeOnly }: { motionKey: string | number; edgeOnly: boolean }) {
  const reduced = useMotionSetting();
  return reduced ? null : <ChromeReflectionMotion motionKey={motionKey} edgeOnly={edgeOnly} />;
}

function ChromeReflectionMotion({ motionKey, edgeOnly }: { motionKey: string | number; edgeOnly: boolean }) {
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
  return <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[{position:"absolute",bottom:0,left:"28%",width:"44%",...(edgeOnly?{height:1}:{top:0})},reflectionStyle]}>
    <LinearGradient colors={["transparent","#FF5A1F","transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={StyleSheet.absoluteFill}/>
  </Animated.View>;
}

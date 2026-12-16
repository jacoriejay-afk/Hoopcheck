import { useMotionSetting } from "../src/motion/Provider";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { AppState, Text, View, type ViewStyle } from "react-native";
import { BrandMark } from "./BrandLockup";
import Animated, { cancelAnimation, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import { motion } from "../src/motion/config";
import { useEntryTheme } from "../src/theme";

export function Reveal({ children, index = 0 }: { children: ReactNode; index?: number }) {
  const reduced = useMotionSetting();
  return <Animated.View entering={reduced ? undefined : FadeIn.duration(motion.fade).easing(motion.easeOut).withInitialValues({opacity:.84,transform:[{translateY:5}]}).delay(Math.min(index, motion.maxStagger) * motion.stagger)}>{children}</Animated.View>;
}

const Shimmer = createContext<SharedValue<number> | null>(null);
function Bone({ style }: { style: ViewStyle }) {
  const theme = useEntryTheme();
  const progress = useContext(Shimmer);
  const [width, setWidth] = useState(0);
  const shine = useAnimatedStyle(() => ({ transform: [{ translateX: (progress?.get() ?? 0) * (width + motion.shimmerWidth) - motion.shimmerWidth }] }));
  return <View onLayout={progress ? event => setWidth(event.nativeEvent.layout.width) : undefined} style={[{ backgroundColor: theme.border, borderRadius: theme.loading.skeletonRadius, overflow: "hidden" }, style]}>
    {progress ? <Animated.View pointerEvents="none" style={[{ position: "absolute", width: motion.shimmerWidth, top: 0, bottom: 0 }, shine]}><LinearGradient colors={["transparent", theme.surface, "transparent"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, opacity: 0.5 }} /></Animated.View> : null}
  </View>;
}

// Reserved footprint exists immediately; shimmer starts only after the delay.
export function Skeleton({
  profile = false, review = false, compact = false, branded = false, rows, label = "Loading content",
}: { profile?: boolean; review?: boolean; compact?: boolean; branded?: boolean; rows?: number; label?: string }) {
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const [visible, setVisible] = useState(false);
  const shimmer = !reduced && !compact;
  const [foreground, setForeground] = useState(() => AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => listener.remove();
  }, []);
  const progress = useSharedValue(0);
  useEffect(() => { const timer = setTimeout(() => setVisible(true), motion.skeletonDelay); return () => clearTimeout(timer); }, []);
  useEffect(() => {
    if (visible && shimmer && foreground) progress.set(withRepeat(withTiming(1, { duration: motion.shimmer }), -1, false));
    else { cancelAnimation(progress); progress.set(0); }
    return () => cancelAnimation(progress);
  }, [visible, shimmer, foreground, progress]);
  return <View accessibilityLabel={label} accessibilityRole="progressbar" accessibilityState={{ busy: true }} accessible accessibilityLiveRegion="polite" style={{ padding: profile || compact ? 0 : theme.spacing.lg }}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: visible || reduced ? 1 : 0 }}><Shimmer.Provider value={shimmer ? progress : null}>
      {branded && <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: 42, marginBottom: theme.spacing.md, flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}>
        {visible && <BrandMark size={34} animated={foreground && shimmer} />}
        <Text style={{ color: theme.muted, ...theme.type.metadata }}>Loading HoopCheck…</Text>
      </View>}
      {profile && <View style={{ gap: theme.spacing.md, marginBottom: theme.spacing.xl }}><Bone style={{ width: 66, height: 66 }} /><Bone style={{ width: "70%", height: 32 }} /><Bone style={{ width: "45%", height: 18 }} /></View>}
      {Array.from({ length: rows ?? (review ? 1 : profile ? 2 : 5) }, (_, index) => <View key={index} style={{ flexDirection: "row", gap: theme.spacing.md, padding: compact ? theme.spacing.sm : theme.spacing.lg, marginBottom: compact ? theme.spacing.xs : theme.spacing.sm, minHeight: compact ? 52 : review ? 120 : 100, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.card }}>
        {!profile && !review && <Bone style={{ width: 44, height: 44 }} />}
        <View style={{ flex: 1, gap: compact ? theme.spacing.xs : theme.spacing.sm }}><Bone style={{ height: compact ? 13 : 18, width: "72%" }} /><Bone style={{ height: compact ? 11 : 14, width: "90%" }} />{!compact && <Bone style={{ height: 14, width: "40%" }} />}</View>
      </View>)}
    </Shimmer.Provider></View>
  </View>;
}

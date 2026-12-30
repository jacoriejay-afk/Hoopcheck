import { useEffect } from "react";
import { Platform, View } from "react-native";
import { AppText as Text } from "./AppText";
import Animated, { cancelAnimation, Easing, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { useEntryTheme } from "../src/theme";
import { motion } from "../src/motion/config";
import { useAppForeground } from "../src/native/useActiveScreen";
import { BrandMark } from "./BrandLockup";
import { BrandLogo } from "./BrandLogo";

const wordmarkReveal = FadeInDown.duration(motion.entryTransition).withInitialValues({opacity:.35,transform:[{translateY:4}]});

/** Native counterpart of components/HoopLoading.tsx: orbit, official wordmark
 * and indeterminate track. No fake percentage or minimum loading delay. */
export function HoopCheckLoading({ label = "Loading HoopCheck…", compact = false }: { label?: string; compact?: boolean }) {
  const t = useEntryTheme();
  const reduced = useMotionSetting();
  const foreground = useAppForeground();
  const phase = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(phase);
    phase.set(0);
    if (!reduced && foreground) phase.set(withRepeat(withTiming(1, { duration: motion.loadingOrbit, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(phase);
  }, [reduced, foreground, phase]);
  const outer = useAnimatedStyle(() => ({ transform: [{ rotate: `${phase.get() * 360}deg` }] }));
  

  const track = useAnimatedStyle(() => ({ transform: [{ translateX: reduced || !foreground ? (t.loading.trackWidth - t.loading.trackThumb) / 2 : -t.loading.trackThumb + phase.get() * (t.loading.trackWidth + t.loading.trackThumb) }] }));
  const size = compact ? t.loading.compactOrbit : t.loading.orbit;
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityState={{ busy: true }} style={{ minHeight: compact ? t.loading.compactHeight : t.loading.height, flexDirection: compact ? "row" : "column", alignItems: "center", justifyContent: "center", gap: t.spacing.sm, width:"100%", maxWidth:640, alignSelf:"center", padding: compact ? t.spacing.sm : t.spacing.lg }}>
    <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[{ position: "absolute", width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: t.border, borderTopColor: t.accent }, outer]} />
      <BrandMark size={compact ? 17 : 23} />
    </View>
    <View style={{ flexShrink: 1, maxWidth: "100%", alignItems: compact ? "flex-start" : "center", gap: t.spacing.xs }}>
      {!compact ? <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
        {Platform.OS==="ios"&&!reduced&&foreground?<Animated.View entering={wordmarkReveal}><BrandLogo /></Animated.View>:<BrandLogo />}
      </View> : null}
      <Text style={{ ...t.type.metadata, fontWeight: "600", color: t.muted, textAlign: compact ? "left" : "center" }}>{label}</Text>
      {!compact ? <View accessible={false} pointerEvents="none" style={{ width: t.loading.trackWidth, height: t.loading.trackHeight, borderRadius: t.loading.trackHeight, overflow: "hidden", backgroundColor: t.border }}>
        <Animated.View style={[{ width: t.loading.trackThumb, height: t.loading.trackHeight, borderRadius: t.loading.trackHeight, backgroundColor: t.accent }, track]} />
      </View> : null}
    </View>
  </View>;
}

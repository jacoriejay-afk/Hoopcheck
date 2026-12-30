import { useEffect, useRef, type ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useActiveScreen } from "../src/native/useActiveScreen";

/** A single light pass across the decorative court when Home first becomes active.
 * The artwork stays in place, and the effect never participates in hit testing.
 */
export function CourtIdentityMotion({ children }: { children: ReactNode }) {
  const reduced = useMotionSetting();
  const active = useActiveScreen();
  const played = useRef(false);
  const progress = useSharedValue(1);
  useEffect(() => {
    if (reduced || !active || Platform.OS === "web") {
      cancelAnimation(progress);
      progress.set(1);
      return;
    }
    if (played.current) return;
    played.current = true;
    progress.set(0);
    progress.set(withTiming(1, { duration: 620, easing: motion.easeOut }));
    return () => { cancelAnimation(progress); progress.set(1); };
  }, [active, reduced, progress]);
  const shine = useAnimatedStyle(() => {
    const value = progress.get();
    return {
      opacity: Math.sin(Math.PI * value) * 0.38,
      transform: [{ translateX: -90 + 210 * value }, { rotate: "-18deg" }],
    };
  });
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={{ flex: 1, alignSelf: "stretch", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
    {children}
    {!reduced && Platform.OS !== "web" ? <Animated.View pointerEvents="none"
      style={[{ position: "absolute", top: -20, bottom: -20, left: 0, width: 34 }, shine]}>
      <LinearGradient colors={["transparent", "#FFB078", "transparent"]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </Animated.View> : null}
  </View>;
}

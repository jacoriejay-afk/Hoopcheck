import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useEntryTheme } from "../src/theme";

/** A directional arrow responds to touch without moving the link's target. */
export function DirectionalAction({ label, onPress, rtl }: { label: string; onPress: () => void; rtl: boolean }) {
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const displacement = useSharedValue(0);
  useEffect(() => {
    if (reduced) { cancelAnimation(displacement); displacement.set(0); }
    return () => cancelAnimation(displacement);
  }, [reduced, displacement]);
  const arrow = useAnimatedStyle(() => ({ transform: [{ translateX: displacement.get() }] }));
  return <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress}
    onPressIn={() => { if (!reduced) displacement.set(withTiming(rtl ? -4 : 4, { duration: motion.pressFeedback, easing: motion.easeOut })); }}
    onPressOut={() => { if (!reduced) displacement.set(withSpring(0, motion.spring)); }}
    style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 5 }}>
    <View style={{ flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", gap: 5 }}>
      <Text style={{ color: theme.accentText, fontSize: 13, fontWeight: "700" }}>{label}</Text>
      <Animated.View accessible={false} importantForAccessibility="no-hide-descendants" style={arrow}>
        <Ionicons name={rtl ? "arrow-back" : "arrow-forward"} size={15} color={theme.accentText} />
      </Animated.View>
    </View>
  </Pressable>;
}

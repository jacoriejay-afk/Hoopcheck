import { useEffect } from "react";
import { Pressable, type PressableProps } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useHaptics } from "../src/native/haptics";

/** Presentation only. The parent retains the existing bookmark authorization,
 * state, pending guard and confirmed response handling. */
export function FeedSaveAction({ disabled, onPress, children, ...props }: Omit<PressableProps, "children" | "onPressIn" | "onPressOut"> & { children: React.ReactNode }) {
  const reduced = useMotionSetting();
  const haptic = useHaptics();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (reduced || disabled) { cancelAnimation(scale); scale.set(1); }
    return () => cancelAnimation(scale);
  }, [reduced, disabled, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Pressable {...props} disabled={disabled}
    onPressIn={() => { if (!disabled && !reduced) scale.set(withTiming(.94, { duration: motion.pressFeedback })); }}
    onPressOut={() => { if (!reduced) scale.set(withSpring(1, motion.spring)); else scale.set(1); }}
    onPress={event => { if (!disabled && onPress) { haptic("save"); onPress(event); } }}>
    <Animated.View style={animated}>{children}</Animated.View>
  </Pressable>;
}

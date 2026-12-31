import { useEffect } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";

/** Keep the touch target stationary while the card responds to a press. */
export function CommunityCardPress({ children, cardStyle, disabled, onPressIn, onPressOut, ...props }: Omit<PressableProps, "children"> & {
  children: React.ReactNode;
  cardStyle: StyleProp<ViewStyle>;
}) {
  const reduced = useMotionSetting();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (reduced || disabled) {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      scale.set(1);
      opacity.set(1);
    }
    return () => { cancelAnimation(scale); cancelAnimation(opacity); };
  }, [reduced, disabled, scale, opacity]);
  const visual = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }));
  return <Pressable {...props} disabled={disabled}
    onPressIn={event => {
      if (!disabled) {
        scale.set(reduced ? 1 : withTiming(0.985, { duration: motion.pressFeedback, easing: motion.easeOut }));
        opacity.set(reduced ? 0.8 : withTiming(0.9, { duration: motion.pressFeedback }));
      }
      onPressIn?.(event);
    }}
    onPressOut={event => {
      scale.set(reduced ? 1 : withSpring(1, motion.spring));
      opacity.set(reduced ? 1 : withTiming(1, { duration: motion.shortFade }));
      onPressOut?.(event);
    }}>
    <Animated.View style={[cardStyle, visual]}>{children}</Animated.View>
  </Pressable>;
}

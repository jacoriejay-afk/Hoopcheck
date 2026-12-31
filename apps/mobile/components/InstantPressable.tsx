import { useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, type PressableProps, type PressableStateCallbackType, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useHaptics, type Feedback } from "../src/native/haptics";

type Props = Omit<PressableProps, "children" | "onPressIn" | "onPressOut" | "onPress"> & {
  children: ReactNode | ((state: PressableStateCallbackType) => ReactNode);
  /** Press-in scale on the UI thread. Pass 1 for opacity-only feedback. */
  scale?: number;
  /** Optional opacity floor while pressed (1 = no dip). */
  pressedOpacity?: number;
  /** Haptic fired on press, through the shared preference-gated helper. Omit for visual-only feedback. */
  hapticKind?: Feedback;
  wrapperStyle?: ViewStyle;
  /** Optional touch highlight drawn over the visual content. */
  feedbackColor?: string;
  feedbackRadius?: number;
  onPressIn?: PressableProps["onPressIn"];
  onPressOut?: PressableProps["onPressOut"];
  onPress?: PressableProps["onPress"];
};

/**
 * Instant press feedback: the scale/opacity animation is driven by shared
 * values set directly in onPressIn/onPressOut, so the first visible response
 * starts on the UI thread at finger-down instead of waiting for a JS-thread
 * press-state re-render (the raw `style={({pressed}) => ...}` pattern).
 * Spring release uses the shared motion spring, which honours the system
 * Reduce Motion setting; reduced motion also skips the transform entirely.
 */
export function InstantPressable({
  children, scale = 0.96, pressedOpacity = 1, hapticKind, wrapperStyle, feedbackColor, feedbackRadius = 12,
  disabled, onPressIn, onPressOut, onPress, ...props
}: Props) {
  const reduced = useMotionSetting();
  const haptic = useHaptics();
  const pressScale = useSharedValue(1);
  const pressOpacity = useSharedValue(1);
  const highlight = useSharedValue(0);
  useEffect(() => {
    if (reduced || disabled) {
      cancelAnimation(pressScale); cancelAnimation(pressOpacity);
      cancelAnimation(highlight);
      pressScale.set(1); pressOpacity.set(1); highlight.set(0);
    }
    return () => { cancelAnimation(pressScale); cancelAnimation(pressOpacity); cancelAnimation(highlight); };
  }, [reduced, disabled, pressScale, pressOpacity, highlight]);
  const animated = useAnimatedStyle(() => ({
    opacity: pressOpacity.get(),
    transform: [{ scale: pressScale.get() }],
  }));
  const highlightStyle = useAnimatedStyle(() => ({
    opacity: highlight.get() * 0.12,
    transform: [{ scale: reduced ? 1 : 0.96 + highlight.get() * 0.04 }],
  }));
  const overlay = feedbackColor ? <Animated.View accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" pointerEvents="none"
    style={[StyleSheet.absoluteFillObject, { backgroundColor: feedbackColor, borderRadius: feedbackRadius }, highlightStyle]} /> : null;
  return <Pressable {...props} disabled={disabled}
    onPressIn={event => {
      if (!disabled) {
        if (feedbackColor) highlight.set(reduced ? 1 : withTiming(1, { duration: motion.pressFeedback, easing: motion.easeOut }));
        if (!reduced && scale !== 1) pressScale.set(withTiming(scale, { duration: motion.pressFeedback, easing: motion.easeOut }));
        if (pressedOpacity !== 1) pressOpacity.set(reduced ? pressedOpacity : withTiming(pressedOpacity, { duration: motion.pressFeedback, easing: motion.easeOut }));
      }
      onPressIn?.(event);
    }}
    onPressOut={event => {
      if (feedbackColor) highlight.set(reduced ? 0 : withTiming(0, { duration: motion.shortFade, easing: motion.easeOut }));
      if (!reduced && !disabled) {
        if (scale !== 1) pressScale.set(withSpring(1, motion.spring));
        if (pressedOpacity !== 1) pressOpacity.set(withSpring(1, motion.spring));
      } else { pressScale.set(1); pressOpacity.set(1); }
      onPressOut?.(event);
    }}
    onPress={onPress ? event => {
      if (disabled) return;
      if (hapticKind) haptic(hapticKind);
      onPress(event);
    } : undefined}
  >
    {typeof children === "function"
      ? state => <Animated.View style={[wrapperStyle, animated]}>{children(state)}{overlay}</Animated.View>
      : <Animated.View style={[wrapperStyle, animated]}>{children}{overlay}</Animated.View>}
  </Pressable>;
}

import { useEffect, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, type PressableProps, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { motion } from "../src/motion/config";
import { useMotionSetting } from "../src/motion/Provider";
import { useHaptics } from "../src/native/haptics";
import { useEntryTheme } from "../src/theme";

const fade = {
  transitionProperty: "opacity",
  transitionDuration: `${motion.pressFeedback}ms`,
  transitionTimingFunction: "ease-out",
} as const;
const release = { ...motion.spring, overshootClamping: true };
const press = { duration: motion.pressFeedback, easing: motion.easeOut };

// The press target owns its external dimensions and placement. Padding, borders,
// shadows and row layout belong to the visual surface, not the touch target.
const placementKeys = new Set<string>([
  "alignSelf", "aspectRatio", "display", "flex", "flexBasis", "flexGrow", "flexShrink",
  "width", "minWidth", "maxWidth", "height", "minHeight", "maxHeight",
  "position", "top", "right", "bottom", "left", "start", "end",
  "inset", "insetBlock", "insetBlockEnd", "insetBlockStart", "insetInline", "insetInlineEnd", "insetInlineStart",
  "margin", "marginHorizontal", "marginVertical", "marginTop", "marginRight", "marginBottom", "marginLeft", "marginStart", "marginEnd",
  "marginBlock", "marginBlockEnd", "marginBlockStart", "marginInline", "marginInlineEnd", "marginInlineStart", "zIndex",
]);
function splitCardStyle(style: ViewStyle | undefined) {
  const placement: Record<string, unknown> = {};
  const visual: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style ?? {})) (placementKeys.has(key) ? placement : visual)[key] = value;
  return { placement: placement as ViewStyle, visual: visual as ViewStyle };
}

type Props = Omit<PressableProps, "children"> & {
  children: ReactNode;
  feedbackRadius?: number;
};

/** A stationary hitbox, subtle 0.98 visual press, and a spring back to rest. */
export function CourtCardPress({ children, feedbackRadius = 0, onPress, onPressIn, onPressOut, disabled, style, ...props }: Props) {
  const reduceMotion = useMotionSetting();
  const haptic = useHaptics();
  const theme = useEntryTheme();
  const scale = useSharedValue(1);
  const canScale = Platform.OS !== "web" && !reduceMotion && !disabled;
  const animatedVisual = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  useEffect(() => {
    if (!canScale) { cancelAnimation(scale); scale.set(1); }
    return ()=>cancelAnimation(scale);
  }, [canScale, scale]);
  const repeat = (pressed: boolean) => {
    if (canScale) scale.set(pressed ? withTiming(.98, press) : withSpring(1, release));
  };
  return <Pressable
    {...props}
    disabled={disabled}
    style={Platform.OS === "web" ? style : state => splitCardStyle(StyleSheet.flatten(typeof style === "function" ? style(state) : style)).placement}
    onPressIn={event => { repeat(true); onPressIn?.(event); }}
    onPressOut={event => { repeat(false); onPressOut?.(event); }}
    onPress={onPress ? event => {
      if (disabled) return;
      if (Platform.OS !== "web") haptic("tab");
      onPress(event);
    } : undefined}
  >
    {state => {
      const { pressed } = state;
      const flat = StyleSheet.flatten(typeof style === "function" ? style(state) : style);
      const contents = <>
        {children}
        <Animated.View
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            {
              borderRadius: feedbackRadius || flat?.borderRadius || 0,
              ...(Platform.OS==="ios" ? { borderCurve:flat?.borderCurve??"continuous" } : null),
              backgroundColor: theme.accentText,
              opacity: pressed && !disabled ? (Platform.OS === "ios" && !reduceMotion ? .10 : .14) : 0,
            },
            !reduceMotion ? fade : undefined,
          ]}
        />
      </>;
      // Expo Web already manages role, focus, semantics and existing card styles.
      if (Platform.OS === "web") return contents;
      return <Animated.View style={[{flexGrow:1}, splitCardStyle(flat).visual, canScale ? animatedVisual : undefined]}>{contents}</Animated.View>;
    }}
  </Pressable>;
}

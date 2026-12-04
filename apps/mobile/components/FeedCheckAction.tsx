import { useEffect, useRef } from "react";
import { Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { useEntryTheme } from "../src/theme";
import { useHaptics } from "../src/native/haptics";

/** Visual feedback only: the parent owns the verified Check API and membership gates. */
export function FeedCheckAction({ checked, count, pulseKey, disabled, busy, onPress }: {
  checked: boolean | undefined;
  count: number | undefined;
  /** Increments only after the current viewer's successful server-acknowledged Check. */
  pulseKey: number;
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const haptic = useHaptics();
  const lastPulse = useRef(pulseKey);
  const scale = useSharedValue(1);
  const pressScale = useSharedValue(1);
  useEffect(() => {
    if (reduced || disabled || busy) { cancelAnimation(pressScale); pressScale.set(1); }
    return () => cancelAnimation(pressScale);
  }, [reduced, disabled, busy, pressScale]);
  useEffect(() => {
    const previous = lastPulse.current;
    lastPulse.current = pulseKey;
    cancelAnimation(scale);
    // Only an explicit, server-confirmed Check from this viewer can advance the key.
    // Initial loads, polling, account switches, unchecked transitions and Reduce Motion stay still.
    if (reduced || checked !== true || pulseKey <= previous) {
      scale.set(1);
    } else {
      scale.set(withSequence(withTiming(1.12, { duration: motion.pressFeedback }), withSpring(1, motion.spring)));
    }
    return () => cancelAnimation(scale);
  }, [checked, pulseKey, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() * pressScale.get() }] }));
  const selected = checked === true;
  const available = checked !== undefined && count !== undefined;
  return <Pressable accessibilityRole="button"
    accessibilityLabel={available ? `${selected ? "Remove Check" : "Check post"}, ${count} Checks` : "Checks unavailable"}
    accessibilityState={{ selected, disabled: disabled || !available || busy, busy }}
    disabled={disabled || !available || busy}
    onPressIn={() => { if (!disabled && available && !busy && !reduced) pressScale.set(withTiming(.94, { duration: motion.pressFeedback })); }}
    onPressOut={() => { if (!reduced) pressScale.set(withSpring(1, motion.spring)); else pressScale.set(1); }}
    onPress={() => { if (!disabled && available && !busy) { haptic("check"); onPress(); } }}
    style={({ pressed }) => ({
      flexDirection: "row", alignItems: "center", gap: theme.spacing.xs, minHeight: theme.touch.standard,
      paddingHorizontal: theme.spacing.sm, borderRadius: theme.radius.pill,
      backgroundColor: "transparent",
      borderWidth: 0, borderColor: "transparent",
      opacity: pressed ? .76 : disabled ? .6 : 1,
    })}>
    <Animated.View pointerEvents="none" style={animated}>
      <Ionicons name={selected ? "arrow-up-circle" : "arrow-up-circle-outline"}
        color={selected ? theme.accent : theme.muted} size={18} />
    </Animated.View>
    <Text style={{ color: selected ? theme.accent : theme.foreground, fontSize: 13,
      fontWeight: "700", ...theme.type.numbers }}>
      {!available ? "Checks unavailable" : `${selected ? "Checked" : "Check"} · ${count}`}
    </Text>
  </Pressable>;
}

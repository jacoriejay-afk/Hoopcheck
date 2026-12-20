import { countLabel } from "../src/native/countCopy.ts";
import { useEffect, useRef } from "react";
import { Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import {shouldConfirmFeedCheck} from "../src/motion/checkFeedback";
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
  const countLift = useSharedValue(0);
  useEffect(() => {
    if (reduced || disabled || busy) { cancelAnimation(pressScale); pressScale.set(1); }
    return () => cancelAnimation(pressScale);
  }, [reduced, disabled, busy, pressScale]);
  useEffect(() => {
    const previous = lastPulse.current;
    lastPulse.current = pulseKey;
    cancelAnimation(scale);
    cancelAnimation(countLift);
    // Only an explicit, server-confirmed Check from this viewer can advance the key.
    // Initial loads, polling, account switches, unchecked transitions and Reduce Motion stay still.
    if (shouldConfirmFeedCheck(previous,pulseKey,checked,count,reduced)) {
      scale.set(withSequence(withTiming(1.12,{...motion.timing,duration:motion.pressFeedback}),withSpring(1,motion.spring)));
      // Animate the confirmed label's position, not an invented count.
      countLift.set(withSequence(withTiming(-3,{...motion.timing,duration:motion.pressFeedback}),withSpring(0,motion.spring)));
    } else {
      scale.set(1);
      countLift.set(0);
    }
    return () => { cancelAnimation(scale); cancelAnimation(countLift); };
  }, [checked, count, pulseKey, reduced, scale, countLift]);
  const animated = useAnimatedStyle(() => ({ transform: [{translateY:-Math.max(0,scale.get()-1)*45},{ scale: scale.get() * pressScale.get() }] }));
  const animatedCount=useAnimatedStyle(()=>({transform:[{translateY:countLift.get()}]}));
  const burst=useAnimatedStyle(()=>{const progress=Math.max(0,Math.min(1,(scale.get()-1)/.12));return {opacity:progress*.75,transform:[{scale:1+progress*.55}]};});
  const selected = checked === true;
  const available = checked !== undefined && count !== undefined;
  return <Pressable accessibilityRole="button"
    accessibilityLabel={available ? `${selected ? "Remove Check" : "Check post"}, ${count} ${countLabel(count, "Check", "Checks")}` : "Checks unavailable"}
    accessibilityState={{ selected, disabled: disabled || !available || busy, busy }}
    disabled={disabled || !available || busy}
    onPressIn={() => { if (!disabled && available && !busy && !reduced) pressScale.set(withTiming(.94, {...motion.timing,duration:motion.pressFeedback})); }}
    onPressOut={() => { if (!reduced) pressScale.set(withSpring(1, motion.spring)); else pressScale.set(1); }}
    onPress={() => {
      if (disabled || !available || busy) return;
      // Light press acknowledgment, not a success signal. Counts and the
      // celebration still wait for the authenticated server response.
      if (!reduced) haptic("check");
      onPress();
    }}
    style={({ pressed }) => ({
      flexDirection: "row", alignItems: "center", gap: theme.spacing.xs, minHeight: theme.touch.standard,
      paddingHorizontal: theme.spacing.sm, borderRadius: theme.radius.pill,
      backgroundColor: selected ? theme.accentSurface : "transparent",
      borderWidth: 0, borderColor: "transparent",
      opacity: pressed ? .76 : disabled ? .6 : 1,
    })}>
    <Animated.View pointerEvents="none" style={animated}>
      <Animated.View pointerEvents="none" accessible={false} style={[{position:"absolute",top:0,left:0,width:22,height:22,borderWidth:1.5,borderRadius:11,borderColor:theme.accent},burst]}/>
      <Ionicons name={selected ? "arrow-up-circle" : "arrow-up-circle-outline"}
        color={selected ? theme.accent : theme.muted} size={22} />
    </Animated.View>
    <Animated.View pointerEvents="none" style={animatedCount}><Text style={{ color: selected ? theme.accent : theme.foreground, fontSize: 13,
      fontWeight: "700", ...theme.type.numbers }}>
      {!available ? "Checks unavailable" : `${selected ? "Checked" : "Check"} · ${count}`}
    </Text></Animated.View>
  </Pressable>;
}

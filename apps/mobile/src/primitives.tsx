import { Children, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type PressableProps, type TextInputProps, type ViewProps } from "react-native";
import Animated from "react-native-reanimated";
import { useMotionSetting } from "./motion/Provider";
import { motion } from "./motion/config";
import { useHaptics } from "./native/haptics";
import { BrandHeading } from "../components/BrandHeading";
import { useEditorialType } from "./editorialType";
import { useEntryTheme } from "./theme";

export function GlassCard({ style, children, ...props }: ViewProps) {
  const t = useEntryTheme();
  // Keep the legacy wrapper API so all its existing content and callbacks survive.
  // It now groups content with whitespace rather than a frame (including nested uses).
  const frame = [{ paddingVertical: t.spacing.md, minWidth: 0, maxWidth: "100%" as const }, style];
  return <View {...props} style={frame}>
    {children}
  </View>;
}
export function Button({ children, secondary = false, style, accessibilityState, disabled, onPress, ...props }: PressableProps & { secondary?: boolean }) {
  const t = useEntryTheme();
  const type=useEditorialType();
  const reduced=useMotionSetting();
  // Disabled means disabled to the touch system and assistive technology, regardless of which existing prop the caller used.
  const inactive=Boolean(disabled||accessibilityState?.disabled);
  const animatedLabel=Platform.OS==="ios"&&!reduced&&!inactive;
  const labelStyle = (value:string) => ({ color: secondary ? t.foreground : t.onButton, ...type("action",value), textAlign: "center" as const, flexShrink: 1 });
  const content = (value: ReactNode, pressed:boolean) => {
    const parts = Children.toArray(value);
    // JSX such as "Rotate photo {index + 1}" produces an array, even when
    // the entire label is text. Native Pressable cannot contain raw strings.
    if (parts.every(part => typeof part === "string" || typeof part === "number")) {
      // Only a text-only label settles. No animated hitbox, wrapper, worklet or changed mixed-child layout.
      return animatedLabel?<Animated.Text style={[labelStyle(parts.join("")),{
        transform:[{scale:pressed?motion.tabIconPress:1}],transitionProperty:"transform" as const,
        transitionDuration:`${pressed?motion.pressFeedback:motion.tabGlyphSettle}ms` as const,transitionTimingFunction:"ease-out" as const,
      }]}>{value}</Animated.Text>:<Text style={labelStyle(parts.join(""))}>{value}</Text>;
    }
    return parts.map((part, index) => typeof part === "string" || typeof part === "number" ? <Text key={index} style={labelStyle(String(part))}>{part}</Text> : part);
  };
  return <Pressable accessibilityRole="button" {...props} disabled={inactive} onPress={inactive?undefined:onPress} accessibilityState={{ ...accessibilityState, disabled: inactive }} style={state => [{ minHeight: t.touch.prominent, minWidth: 0, maxWidth: "100%", paddingVertical: t.spacing.sm, paddingHorizontal: t.spacing.md, borderCurve: "continuous", borderRadius: t.radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: state.pressed && !inactive ? t.accent : secondary ? t.border : "rgba(255,255,255,.30)", backgroundColor: secondary ? (state.pressed && !inactive ? t.accentSurface : t.surface) : t.button, alignItems: "center", justifyContent: "center", opacity: inactive ? .60 : state.pressed ? .85 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => content(typeof children === "function" ? children(state) : children,state.pressed)}
  </Pressable>;
}
export function Input({ style, onFocus, onBlur, ...props }: TextInputProps) {
  const t = useEntryTheme();
  const [focused, setFocused] = useState(false);
  const editable = props.editable !== false;
  const type=useEditorialType();
  return <TextInput keyboardAppearance={t.dark ? "dark" : "light"} placeholderTextColor={t.muted} selectionColor={t.accent} {...props}
    onFocus={event => { setFocused(true); onFocus?.(event); }}
    onBlur={event => { setFocused(false); onBlur?.(event); }}
    style={[{ minHeight: t.touch.prominent, minWidth: 0, maxWidth: "100%", paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderCurve: "continuous", borderRadius: t.radius.card, borderWidth: 1, borderColor: focused && editable ? t.accent : t.border, color: t.foreground, backgroundColor: t.input, ...type("body",props.value||props.defaultValue||props.placeholder||"") }, style]} />;
}
export function Chip({ children }: { children: string }) {
  const t = useEntryTheme();
  const type=useEditorialType();
  return <View style={{ borderStartWidth: StyleSheet.hairlineWidth, borderColor: t.accent, borderRadius: 0, backgroundColor: "transparent", paddingStart: t.spacing.sm, paddingEnd: t.spacing.xs, paddingVertical: 4, maxWidth: "100%", flexShrink: 1 }}><Text style={{ ...type("label",children), color: t.onChip, flexShrink: 1 }}>{children}</Text></View>;
}
export function SectionHeader({ children }: { children: string }) {
  return <BrandHeading accessibilityRole="header" size="section">{children}</BrandHeading>;
}

/** A full-row target with the same tactile feedback in every discovery list. */
export function PressableCard({ children, style, accessibilityState, disabled, onPress, ...props }: PressableProps) {
  const t = useEntryTheme();
  const haptic=useHaptics(),inactive=Boolean(disabled||accessibilityState?.disabled);
  return <Pressable accessibilityRole="button" {...props} disabled={inactive} onPress={inactive||!onPress?undefined:event=>{haptic("tab");return onPress(event);}} accessibilityState={{ ...accessibilityState, disabled: inactive }} style={state => [{ minHeight: t.touch.standard, opacity: inactive ? .60 : state.pressed ? .85 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => <GlassCard style={{ paddingVertical: t.spacing.md, gap: t.spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border, ...(state.pressed&&!inactive?{backgroundColor:t.accentSurface,borderRadius:t.radius.control,borderCurve:"continuous"}:null) }}>{typeof children === "function" ? children(state) : children}</GlassCard>}
  </Pressable>;
}

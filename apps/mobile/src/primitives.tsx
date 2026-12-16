import { Children, useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View, type PressableProps, type TextInputProps, type ViewProps } from "react-native";
import { useEditorialType } from "./editorialType";
import { useEntryTheme } from "./theme";

export function GlassCard({ style, children, ...props }: ViewProps) {
  const t = useEntryTheme();
  // Content retains an opaque reading surface; app-wide glass styles live on chrome.
  const frame = [{ borderRadius: t.radius.card, borderCurve: "continuous" as const, borderWidth: 1, borderColor: t.border, overflow: "hidden" as const, padding: t.spacing.md, minWidth: 0, maxWidth: "100%" as const, backgroundColor: t.surface }, style];
  return <View {...props} style={frame}>
    {children}
  </View>;
}
export function Button({ children, secondary = false, style, accessibilityState, ...props }: PressableProps & { secondary?: boolean }) {
  const t = useEntryTheme();
  const type=useEditorialType();
  const labelStyle = (value:string) => ({ color: secondary ? t.foreground : t.onButton, ...type("action",value), textAlign: "center" as const, flexShrink: 1 });
  const content = (value: ReactNode) => {
    const parts = Children.toArray(value);
    // JSX such as "Rotate photo {index + 1}" produces an array, even when
    // the entire label is text. Native Pressable cannot contain raw strings.
    if (parts.every(part => typeof part === "string" || typeof part === "number")) return <Text style={labelStyle(parts.join(""))}>{value}</Text>;
    return parts.map((part, index) => typeof part === "string" || typeof part === "number" ? <Text key={index} style={labelStyle(String(part))}>{part}</Text> : part);
  };
  return <Pressable accessibilityRole="button" {...props} accessibilityState={{ ...accessibilityState, disabled: Boolean(props.disabled ?? accessibilityState?.disabled) }} style={state => [{ minHeight: t.touch.prominent, minWidth: 0, maxWidth: "100%", paddingVertical: t.spacing.sm, paddingHorizontal: t.spacing.md, borderRadius: t.radius.control, borderCurve: "continuous", borderWidth: 1, borderColor: secondary ? (state.pressed && !props.disabled ? t.accent : t.border) : t.button, backgroundColor: secondary ? (state.pressed && !props.disabled ? t.accentSurface : t.surface) : t.button, alignItems: "center", justifyContent: "center", opacity: props.disabled ? .60 : state.pressed ? .85 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => content(typeof children === "function" ? children(state) : children)}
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
    style={[{ minHeight: t.touch.prominent, minWidth: 0, maxWidth: "100%", paddingHorizontal: t.spacing.md, borderWidth: 1, borderColor: focused && editable ? t.accent : t.border, borderRadius: t.radius.control, borderCurve: "continuous", color: t.foreground, backgroundColor: t.input, ...type("body",props.value||props.defaultValue||props.placeholder||"") }, style]} />;
}
export function Chip({ children }: { children: string }) {
  const t = useEntryTheme();
  const type=useEditorialType();
  return <View style={{ backgroundColor: t.chip, maxWidth: "100%", flexShrink: 1, borderRadius: t.radius.pill, paddingHorizontal: t.spacing.sm, paddingVertical: 5 }}><Text style={{ ...type("label",children), color: t.onChip, flexShrink: 1 }}>{children}</Text></View>;
}
export function SectionHeader({ children }: { children: string }) {
  const t = useEntryTheme();
  const type=useEditorialType();
  return <Text accessibilityRole="header" style={{ ...type("section",children), color: t.foreground }}>{children}</Text>;
}

/** A full-row target with the same tactile feedback in every discovery list. */
export function PressableCard({ children, style, accessibilityState, ...props }: PressableProps) {
  const t = useEntryTheme();
  return <Pressable accessibilityRole="button" {...props} accessibilityState={{ ...accessibilityState, disabled: Boolean(props.disabled ?? accessibilityState?.disabled) }} style={state => [{ minHeight: t.touch.standard, opacity: props.disabled ? .60 : state.pressed ? .85 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => <GlassCard style={{ padding: t.spacing.md, gap: t.spacing.sm }}>{typeof children === "function" ? children(state) : children}</GlassCard>}
  </Pressable>;
}

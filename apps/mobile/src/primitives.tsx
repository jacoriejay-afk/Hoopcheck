import { Children, useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View, type PressableProps, type TextInputProps, type ViewProps } from "react-native";
import { useEntryTheme } from "./theme";

export function GlassCard({ style, children, ...props }: ViewProps) {
  const t = useEntryTheme();
  // GlassCard renders the theme's translucent glass fill (glassFill) so the
  // name matches the treatment; the solid surface remains the fallback if a
  // theme ever omits the fill. Backdrop blur stays reserved for navigation
  // chrome (see GlassSurface) — this is translucency, not a BlurView.
  const frame = [{ borderRadius: t.radius.card, borderCurve: "continuous" as const, borderWidth: 1, borderColor: t.border, overflow: "hidden" as const, padding: t.spacing.md, minWidth: 0, backgroundColor: t.glassFill ?? t.surface }, style];
  return <View {...props} style={frame}>
    {children}
  </View>;
}
export function Button({ children, secondary = false, style, accessibilityState, ...props }: PressableProps & { secondary?: boolean }) {
  const t = useEntryTheme();
  const labelStyle = { color: secondary ? t.foreground : t.onButton, ...t.type.button, textAlign: "center" as const, flexShrink: 1, fontFamily: t.type.ui.fontFamily };
  const content = (value: ReactNode) => {
    const parts = Children.toArray(value);
    // JSX such as "Rotate photo {index + 1}" produces an array, even when
    // the entire label is text. Native Pressable cannot contain raw strings.
    if (parts.every(part => typeof part === "string" || typeof part === "number")) return <Text style={labelStyle}>{value}</Text>;
    return parts.map((part, index) => typeof part === "string" || typeof part === "number" ? <Text key={index} style={labelStyle}>{part}</Text> : part);
  };
  return <Pressable accessibilityRole="button" {...props} accessibilityState={{ ...accessibilityState, disabled: Boolean(props.disabled ?? accessibilityState?.disabled) }} style={state => [{ minHeight: t.touch.prominent, paddingVertical: t.spacing.sm, paddingHorizontal: t.spacing.md, borderRadius: t.radius.control, borderCurve: "continuous", borderWidth: 1, borderColor: secondary ? (state.pressed && !props.disabled ? t.accent : t.border) : t.button, backgroundColor: secondary ? (state.pressed && !props.disabled ? t.accentSurface : t.surface) : t.button, alignItems: "center", justifyContent: "center", opacity: props.disabled ? .60 : state.pressed ? .85 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => content(typeof children === "function" ? children(state) : children)}
  </Pressable>;
}
export function Input({ style, onFocus, onBlur, ...props }: TextInputProps) {
  const t = useEntryTheme();
  const [focused, setFocused] = useState(false);
  const editable = props.editable !== false;
  return <TextInput keyboardAppearance={t.dark ? "dark" : "light"} placeholderTextColor={t.muted} selectionColor={t.accent} {...props}
    onFocus={event => { setFocused(true); onFocus?.(event); }}
    onBlur={event => { setFocused(false); onBlur?.(event); }}
    style={[{ minHeight: t.touch.prominent, paddingHorizontal: t.spacing.lg, borderWidth: 1, borderColor: focused && editable ? t.accent : t.border, borderRadius: t.radius.control, borderCurve: "continuous", color: t.foreground, backgroundColor: t.input, ...t.type.body, fontFamily: t.type.ui.fontFamily }, style]} />;
}
export function Chip({ children }: { children: string }) {
  const t = useEntryTheme();
  return <View style={{ backgroundColor: t.chip, borderRadius: t.radius.pill, paddingHorizontal: t.spacing.sm, paddingVertical: 5 }}><Text style={{ ...t.type.caption, fontFamily: t.type.ui.fontFamily, color: t.onChip }}>{children}</Text></View>;
}
export function SectionHeader({ children }: { children: string }) {
  const t = useEntryTheme();
  return <Text accessibilityRole="header" style={{ fontFamily: t.type.ui.fontFamily, ...t.type.section, color: t.foreground }}>{children}</Text>;
}

/** A full-row target with the same tactile feedback in every discovery list. */
export function PressableCard({ children, style, accessibilityState, ...props }: PressableProps) {
  const t = useEntryTheme();
  return <Pressable accessibilityRole="button" {...props} accessibilityState={{ ...accessibilityState, disabled: Boolean(props.disabled ?? accessibilityState?.disabled) }} style={state => [{ minHeight: t.touch.standard, opacity: props.disabled ? .60 : state.pressed ? .85 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => <GlassCard style={{ padding: t.spacing.md, gap: t.spacing.sm }}>{typeof children === "function" ? children(state) : children}</GlassCard>}
  </Pressable>;
}

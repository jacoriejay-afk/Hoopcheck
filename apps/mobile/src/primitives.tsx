import { Children, type ReactNode } from "react";
import { Pressable, Text, TextInput, View, type PressableProps, type TextInputProps, type ViewProps } from "react-native";
import { useEntryTheme } from "./theme";

export function GlassCard({ style, children, ...props }: ViewProps) {
  const t = useEntryTheme();
  const frame = [{ borderRadius: t.courtside.card.radius, borderCurve: "continuous" as const, borderWidth: 0, borderBottomWidth: 1, borderColor: t.border, overflow: "hidden" as const, padding: t.spacing.lg, backgroundColor: t.surface }, style];
  return <View {...props} style={frame}>
    {children}
  </View>;
}
export function Button({ children, secondary = false, style, ...props }: PressableProps & { secondary?: boolean }) {
  const t = useEntryTheme();
  const labelStyle = { color: secondary ? t.foreground : t.onButton, fontSize: 15, lineHeight: 20, letterSpacing: -.1, textAlign: "center" as const, flexShrink: 1, fontFamily: t.type.ui.fontFamily, fontWeight: "700" as const };
  const content = (value: ReactNode) => {
    const parts = Children.toArray(value);
    // JSX such as "Rotate photo {index + 1}" produces an array, even when
    // the entire label is text. Native Pressable cannot contain raw strings.
    if (parts.every(part => typeof part === "string" || typeof part === "number")) return <Text style={labelStyle}>{value}</Text>;
    return parts.map((part, index) => typeof part === "string" || typeof part === "number" ? <Text key={index} style={labelStyle}>{part}</Text> : part);
  };
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(props.disabled) }} {...props} style={state => [{ minHeight: 48, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: secondary ? t.border : "#E64C14", borderTopColor: secondary ? t.border : "#FF9D6D", borderBottomWidth: 2, borderBottomColor: secondary ? t.border : "#B73C0F", backgroundColor: secondary ? (state.pressed ? t.accentSurface : t.surface) : (state.pressed ? "#F06A32" : t.button), alignItems: "center", justifyContent: "center", opacity: props.disabled ? .60 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => content(typeof children === "function" ? children(state) : children)}
  </Pressable>;
}
export function Input({ style, ...props }: TextInputProps) {
  const t = useEntryTheme();
  return <TextInput keyboardAppearance={t.dark ? "dark" : "light"} placeholderTextColor={t.muted} selectionColor={t.accent} {...props} style={[{ minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderColor: t.border, borderRadius: 14, color: t.foreground, backgroundColor: t.input, ...t.type.body }, style]} />;
}
export function Chip({ children }: { children: string }) {
  const t = useEntryTheme();
  return <View style={{ backgroundColor: t.chip, borderRadius: t.radius.pill, paddingHorizontal: t.spacing.sm, paddingVertical: 5 }}><Text style={{ ...t.type.caption, color: t.onChip }}>{children}</Text></View>;
}
export function SectionHeader({ children }: { children: string }) {
  const t = useEntryTheme();
  return <Text accessibilityRole="header" style={{ fontFamily: t.type.ui.fontFamily, fontWeight: "700", fontSize: 21, lineHeight: 27, letterSpacing: -.55, color: t.foreground }}>{children}</Text>;
}

/** A full-row target with the same tactile feedback in every discovery list. */
export function PressableCard({ children, style, ...props }: PressableProps) {
  const t = useEntryTheme();
  return <Pressable accessibilityRole="button" {...props} style={state => [{ minHeight: 44, opacity: state.pressed ? .80 : 1 }, typeof style === "function" ? style(state) : style]}>
    {state => <GlassCard style={{ padding: t.spacing.md, gap: t.spacing.sm }}>{typeof children === "function" ? children(state) : children}</GlassCard>}
  </Pressable>;
}

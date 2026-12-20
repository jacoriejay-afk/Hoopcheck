import { Children, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type PressableProps, type TextInputProps, type ViewProps } from "react-native";
import { BrandHeading } from "../components/BrandHeading";
import { useEditorialType } from "./editorialType";
import { useEntryTheme } from "./theme";
import { tipOffControlColors } from "./native/tipOffPalette";

export function GlassCard({ style, children, ...props }: ViewProps) {
  const t = useEntryTheme();
  // Keep the legacy wrapper API so all its existing content and callbacks survive.
  // It now groups content with whitespace rather than a frame (including nested uses).
  const frame = [{ paddingVertical: t.spacing.md, minWidth: 0, maxWidth: "100%" as const }, style];
  return <View {...props} style={frame}>
    {children}
  </View>;
}
export function Button({ children, secondary = false, style, accessibilityState, ...props }: PressableProps & { secondary?: boolean }) {
  const t = useEntryTheme();
  const type=useEditorialType();
  const disabled = Boolean(props.disabled ?? accessibilityState?.disabled);
  const colors = (pressed: boolean) => tipOffControlColors(t, secondary, disabled, pressed);
  const labelStyle = (value:string, ink: string) => ({ color: ink, ...type("action",value), textAlign: "center" as const, flexShrink: 1 });
  const content = (value: ReactNode, ink: string) => {
    const parts = Children.toArray(value);
    // JSX such as "Rotate photo {index + 1}" produces an array, even when
    // the entire label is text. Native Pressable cannot contain raw strings.
    if (parts.every(part => typeof part === "string" || typeof part === "number")) return <Text style={labelStyle(parts.join(""), ink)}>{value}</Text>;
    return parts.map((part, index) => typeof part === "string" || typeof part === "number" ? <Text key={index} style={labelStyle(String(part), ink)}>{part}</Text> : part);
  };
  return <Pressable accessibilityRole="button" {...props} accessibilityState={{ ...accessibilityState, disabled }} style={state => {
    const palette = colors(state.pressed);
    return [{ minHeight: t.touch.prominent, minWidth: 0, maxWidth: "100%", paddingVertical: t.spacing.sm, paddingHorizontal: t.spacing.md, borderCurve: "continuous", borderRadius: t.radius.control, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.background, alignItems: "center", justifyContent: "center" }, typeof style === "function" ? style(state) : style];
  }}>
    {state => content(typeof children === "function" ? children(state) : children, colors(state.pressed).ink)}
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
    style={[{ minHeight: t.touch.prominent, minWidth: 0, maxWidth: "100%", paddingHorizontal: t.spacing.sm, borderRadius: 10, borderBottomWidth: focused && editable ? 2 : 1, borderColor: focused && editable ? t.accent : t.border, color: t.foreground, backgroundColor: t.surface, ...type("body",props.value||props.defaultValue||props.placeholder||"") }, style]} />;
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
export function PressableCard({ children, style, accessibilityState, ...props }: PressableProps) {
  const t = useEntryTheme();
  return <Pressable accessibilityRole="button" {...props} accessibilityState={{ ...accessibilityState, disabled: Boolean(props.disabled ?? accessibilityState?.disabled) }} style={state => [{ minHeight: t.touch.standard, backgroundColor: props.disabled ? t.elevatedSurface : state.pressed ? t.accentSurface : undefined }, typeof style === "function" ? style(state) : style]}>
    {state => <GlassCard style={{ paddingVertical: t.spacing.md, gap: t.spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border }}>{typeof children === "function" ? children(state) : children}</GlassCard>}
  </Pressable>;
}

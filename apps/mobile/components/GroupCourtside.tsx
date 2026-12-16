import { BrandHeading } from "./BrandHeading";
import { useEditorialType } from "../src/editorialType";
import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useEntryTheme } from "../src/theme";
import { groupMastheadPalette } from "../src/native/groupMastheadPalette";

export function GroupMasthead({ eyebrow, title, description, emblem, variant }: {
  eyebrow: string; title: string; description?: string; emblem?: ReactNode; variant?: "fanCourt";
}) {
  const type=useEditorialType();
  const fanCourt = variant === "fanCourt";
  const { dark } = useEntryTheme();
  const palette = groupMastheadPalette(dark, fanCourt);
  return <View style={{ borderRadius: fanCourt ? 16 : 18, borderCurve: "continuous", overflow: "hidden", borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface }}>
    <LinearGradient colors={palette.gradient} start={{ x: 0, y: .65 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", end: -40, top: -54, width: 172, height: 172, borderRadius: 86, borderWidth: 1, borderColor: palette.courtLine, alignItems: "center", justifyContent: "center" }}>
      <View style={{ height: 106, width: 106, borderRadius: 53, borderWidth: 1, borderColor: palette.courtLine }} />
    </View>
    {fanCourt ? <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", end: -25, top: 18, width: 106, height: 132, borderRadius: 14, borderWidth: 1, borderColor: palette.courtLine, transform: [{ rotate: "-10deg" }] }} /> : null}
    <View style={{ paddingHorizontal: fanCourt ? 20 : 16, paddingVertical: fanCourt ? 26 : 16, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ minWidth: 0, flex: 1, gap: 6 }}>
        <Text style={{...type("label",eyebrow),letterSpacing:1.05,color:palette.label}}>{eyebrow}</Text>
        <BrandHeading accessibilityRole="header" accessibilityLabel={title} size="page" tone={palette.title}>{title}</BrandHeading>
        {description ? <Text style={{ ...type("body",description),color:palette.detail }}>{description}</Text> : null}
      </View>
      <View style={{ minHeight: 48, minWidth: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: palette.emblem, borderWidth: 1, borderColor: palette.courtLine }}>
        {emblem ?? <Ionicons accessible={false} name="basketball-outline" size={25} color={palette.label} />}
      </View>
    </View>
    {fanCourt ? <View accessible={false} style={{ height: 3, backgroundColor: "#FF5A1F" }} /> : null}
  </View>;
}

export function GroupSwitchLink({ label, detail, onPress }: { label: string; detail: string; onPress: () => void }) {
  const theme = useEntryTheme();
  const type=useEditorialType();
  return <Pressable accessibilityRole="link" accessibilityLabel={label} accessibilityHint={detail} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 54, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 10, opacity: pressed ? .7 : 1 })}>
    <Ionicons accessible={false} name="people-outline" size={20} color={theme.accentText} />
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Text style={{ color:theme.foreground,...type("action",label) }}>{label}</Text>
      <Text style={{ color:theme.muted,...type("label",detail) }}>{detail}</Text>
    </View>
    <Text accessible={false} style={{ color: theme.accentText, fontSize: 18 }}>›</Text>
  </Pressable>;
}

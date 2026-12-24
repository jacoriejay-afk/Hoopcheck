import { BrandHeading } from "./BrandHeading";
import { useEditorialType } from "../src/editorialType";
import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { useHaptics } from "../src/native/haptics";

export function GroupMasthead({ eyebrow, title, description, emblem, variant }: {
  eyebrow: string; title: string; description?: string; emblem?: ReactNode; variant?: "fanCourt";
}) {
  const type=useEditorialType();
  const fanCourt = variant === "fanCourt";
  const theme = useEntryTheme();
  const {language}=useNativeLanguage(),direction=nativeDirection(language);
  return <View style={{ direction,overflow:"hidden", borderBottomWidth:StyleSheet.hairlineWidth, borderBottomColor:theme.border }}>
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", end: -40, top: -54, width: 172, height: 172, borderRadius: 86, borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center" }}>
      <View style={{ height: 106, width: 106, borderRadius: 53, borderWidth: 1, borderColor: theme.border }} />
    </View>
    {fanCourt ? <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", end: -25, top: 18, width: 106, height: 132, borderRadius: 14, borderWidth: 1, borderColor: theme.border, transform: [{ rotate: "-10deg" }] }} /> : null}
    <View style={{ paddingHorizontal: fanCourt ? 20 : 16, paddingVertical: fanCourt ? 26 : 16, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ minWidth: 0, flex: 1, gap: 6 }}>
        <Text style={{...type("label",eyebrow),letterSpacing:1.05,color:theme.accentText}}>{eyebrow}</Text>
        <BrandHeading accessibilityRole="header" accessibilityLabel={title} size="hero" tone={theme.foreground}>{title}</BrandHeading>
        {description ? <Text style={{ ...type("body",description),color:theme.muted }}>{description}</Text> : null}
      </View>
      <View style={{ minHeight: 48, minWidth: 48, alignItems: "center", justifyContent: "center" }}>
        {emblem ?? <Ionicons accessible={false} name="basketball-outline" size={25} color={theme.accentText} />}
      </View>
    </View>
    {fanCourt ? <View accessible={false} style={{ height: 3, backgroundColor: "#FF5A1F" }} /> : null}
  </View>;
}

export function GroupSwitchLink({ label, detail, onPress }: { label: string; detail: string; onPress: () => void }) {
  const theme = useEntryTheme();
  const type=useEditorialType();
  const {language}=useNativeLanguage(),direction=nativeDirection(language),haptic=useHaptics();
  return <Pressable accessibilityRole="link" accessibilityLabel={label} accessibilityHint={detail} onPress={()=>{haptic("tab");onPress();}}
    style={({ pressed }) => ({ minHeight: 54, paddingVertical: 7, paddingHorizontal:theme.spacing.sm, borderRadius:theme.radius.control, flexDirection: "row", direction, alignItems: "center", gap: 10, opacity: pressed ? .85 : 1, backgroundColor:pressed?theme.accentSurface:"transparent" })}>
    <Ionicons accessible={false} name="people-outline" size={20} color={theme.accentText} />
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Text style={{ color:theme.foreground,...type("action",label) }}>{label}</Text>
      <Text style={{ color:theme.muted,...type("label",detail) }}>{detail}</Text>
    </View>
    <Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} color={theme.accentText} size={18}/>
  </Pressable>;
}

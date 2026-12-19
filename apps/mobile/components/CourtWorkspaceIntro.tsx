import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import { useEntryTheme } from "../src/theme";
import { BrandHeading } from "./BrandHeading";

/** A static, contrast-safe surface inside scroll content, not a live blur. */
export function CourtWorkspaceIntro({ icon, title, description }: {
  icon: "bookmark-outline" | "shield-checkmark-outline"; title: string; description: string;
}) {
  const theme = useEntryTheme();
  return <View style={{ overflow:"hidden", borderRadius:theme.radius.card, borderStartWidth:3, borderStartColor:theme.button, backgroundColor:theme.surface, padding:14, gap:8 }}>
    <LinearGradient pointerEvents="none" colors={[theme.surface,theme.accentSurface]} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/>
    <View style={{ flexDirection:"row", gap:9, alignItems:"center" }}>
      <Ionicons accessible={false} name={icon} size={24} color={theme.accentText} />
      <BrandHeading accessibilityRole="header" tone={theme.foreground} style={{ flex:1, minWidth:0 }}>{title}</BrandHeading>
    </View>
    <Text style={{ ...theme.type.body, color:theme.muted }}>{description}</Text>
  </View>;
}

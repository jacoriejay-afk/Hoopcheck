import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { GlassSurface } from "./GlassSurface";
import { useEntryTheme } from "../src/theme";

/** A single compact, accessible navigation strip. No previous-page label. */
export const NativePageHeader = memo(function NativePageHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  const theme = useEntryTheme();
  const insets = useSafeAreaInsets();
  const navigation = theme.courtside.navigation;
  return <View testID="native-page-header" style={{ paddingTop: insets.top + theme.spacing.xs, paddingBottom: theme.spacing.xs,
    paddingLeft: Math.max(theme.spacing.sm, insets.left), paddingRight: Math.max(theme.spacing.sm, insets.right), backgroundColor: theme.background }}>
    <GlassSurface navigation style={{ minHeight: theme.touch.prominent, borderRadius: navigation.radius,
      flexDirection: "row", alignItems: "center", paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs, gap: theme.spacing.xs }}>
      {onBack ? <View style={{ width: navigation.touchTarget }}> <Pressable accessibilityRole="button" accessibilityLabel="Back"
        onPress={onBack} style={({ pressed }) => ({ width: navigation.touchTarget, height: navigation.touchTarget, alignItems: "center", justifyContent: "center", opacity: pressed ? .65 : 1 })}>
        <Ionicons name="chevron-back" size={navigation.iconSize} color={theme.accent} />
      </Pressable></View> : null}
      <Text accessibilityRole="header" accessibilityLabel={title}
        style={{ flex: 1, minWidth: 0, textAlign: onBack ? "left" : "center", color: theme.foreground, ...theme.type.navigationTitle, fontSize: title.length > 18 ? 18 : 21, lineHeight: title.length > 18 ? 24 : 27 }}>{title.toUpperCase()}</Text>
    </GlassSurface>
  </View>;
});

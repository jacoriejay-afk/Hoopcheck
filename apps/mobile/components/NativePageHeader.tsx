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
    paddingLeft: Math.max(10, insets.left), paddingRight: Math.max(10, insets.right), backgroundColor: theme.background }}>
    <GlassSurface navigation intensity={55} style={{ minHeight: 48, borderRadius: navigation.radius, borderWidth: 0,
      flexDirection: "row", alignItems: "center", paddingHorizontal: 5 }}>
      <View style={{ width: 44 }}>{onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Back"
        onPress={onBack} style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? .65 : 1 })}>
        <Ionicons name="chevron-back" size={navigation.iconSize} color={theme.accent} />
      </Pressable> : null}</View>
      <Text accessibilityRole="header" accessibilityLabel={title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
        style={{ flex: 1, textAlign: "center", color: theme.foreground, fontFamily: "HoopCheckDisplay",
          fontSize: 21, lineHeight: 28 }}>{title.toUpperCase()}</Text>
      <View style={{ width: 44 }} />
    </GlassSurface>
  </View>;
});

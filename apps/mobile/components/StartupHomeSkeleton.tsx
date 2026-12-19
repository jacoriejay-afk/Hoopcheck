import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useEntryTheme } from "../src/theme";

// Literal local references keep the owner-approved artwork in the build.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const brightMark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const darkInkMark = require("../assets/hoopcheck-mark-light.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const wordmark = require("../assets/launch-wordmark.png");

/** Home geometry only. Never hydrates a name, a private cache, or any gates. */
export function StartupHomeSkeleton({ decorative = false, branded = false }: { decorative?: boolean; branded?: boolean }) {
  const theme = useEntryTheme();
  const insets = useSafeAreaInsets();
  const surface = theme.surface;
  const line = theme.border;
  return <View testID="startup-home-skeleton" style={[StyleSheet.absoluteFillObject, {
    backgroundColor: theme.background, paddingTop: insets.top + 4,
    paddingLeft: Math.max(insets.left, 12), paddingRight: Math.max(insets.right, 12),
    paddingBottom: insets.bottom + 12, gap: 14, overflow: "hidden",
  }]} pointerEvents="none" accessible={!decorative} accessibilityRole="progressbar"
    accessibilityState={{busy: true}} accessibilityLabel={decorative ? undefined : "Loading HoopCheck"}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? "no-hide-descendants" : "yes"}>
    <StatusBar style={theme.dark ? "light" : "dark"} />
    <View style={{minHeight: 56, borderRadius: 28, paddingHorizontal: 14, flexDirection: "row",
      alignItems: "center", gap: 8, backgroundColor: surface}}>
      {branded ? <View testID="startup-official-lockup" style={{flex: 1, minWidth: 0, alignItems: "center", flexDirection: "row", gap: 6}}>
        <Image accessible={false} source={theme.dark ? brightMark : darkInkMark} contentFit="contain" cachePolicy="memory-disk" transition={0}
          style={{width: 32, height: 32}} />
        <Image accessible={false} source={wordmark} contentFit="contain" cachePolicy="memory-disk" transition={0}
          style={{width: 112, maxWidth: "70%", height: 28, flexShrink: 1, tintColor: theme.foreground}} />
      </View> : <View style={{flex: 1}}><View style={{width: "76%", maxWidth: 150, height: 16, borderRadius: 6, backgroundColor: line}} /></View>}
      {[0, 1, 2].map(slot => <View key={slot} style={{width: 28, height: 28, borderRadius: 14, backgroundColor: line}} />)}
    </View>
    <View style={{marginHorizontal: 6, minHeight: 102, borderRadius: 16, backgroundColor: surface,
      padding: 16, gap: 10, justifyContent: "center"}}>
      <View style={{height: 10, width: "30%", borderRadius: 5, backgroundColor: line}} />
      <View style={{height: 25, width: "57%", borderRadius: 8, backgroundColor: line}} />
    </View>
    <View style={{flexDirection: "row", gap: 8, marginHorizontal: 6}}>
      {[0, 1].map(slot => <View key={slot} style={{flex: 1, minHeight: 54, borderRadius: 16, backgroundColor: surface}} />)}
    </View>
    <View style={{marginHorizontal: 6, minHeight: 94, borderRadius: 16, backgroundColor: surface}} />
  </View>;
}

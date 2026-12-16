import { Image, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";

// Match the native Expo launch screen in app.json. A static local image keeps
// the splash consistent on restore and under Reduce Motion, with no timer.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro resolves the bundled asset.
const openingMark = require("../assets/hoopcheck-mark.png");

export function AppOpening({ ready, label = "Preparing HoopCheck…", decorative = false }: { ready: boolean; label?: string; decorative?: boolean }) {
  if (ready) return null;
  return <View testID="brand-app-opening" accessible={!decorative} accessibilityLabel={decorative ? undefined : label}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? "no-hide-descendants" : "yes"} style={styles.opening}>
    <StatusBar style="light" />
    <Image source={openingMark} resizeMode="contain" fadeDuration={0} accessible={false} style={styles.mark} />
  </View>;
}

const styles = StyleSheet.create({
  opening: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    backgroundColor: "#040404",
    alignItems: "center",
    justifyContent: "center",
  },
  mark: { width: 120, height: 120 },
});

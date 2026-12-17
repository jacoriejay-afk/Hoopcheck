import { Image, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";

// Match the native Expo launch screen in app.json. The monochrome mark is
// derived from the owner's bundled hoopcheck-mark.png; no remote artwork or timer.
// The existing root owns the reduced-motion-aware exit transition.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro resolves the bundled asset.
const openingMark = require("../assets/hoopcheck-mark-splash.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled official wordmark.
const openingWordmark = require("../assets/launch-wordmark.png");

export function AppOpening({ ready, label = "Preparing HoopCheck…", decorative = false }: { ready: boolean; label?: string; decorative?: boolean }) {
  if (ready) return null;
  return <View testID="brand-app-opening" accessible={!decorative} accessibilityLabel={decorative ? undefined : label}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? "no-hide-descendants" : "yes"} style={styles.opening}>
    <StatusBar style="light" />
    <Image source={openingMark} resizeMode="contain" fadeDuration={0} accessible={false} style={styles.mark} />
    <Image testID="brand-opening-wordmark" source={openingWordmark} resizeMode="contain" fadeDuration={0} accessible={false} style={styles.wordmark} />
  </View>;
}

const styles = StyleSheet.create({
  opening: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    backgroundColor: "#F54B0B",
    alignItems: "center",
    justifyContent: "center",
  },
  mark: { width: 120, height: 120 },
  wordmark: { position: "absolute", top: "50%", marginTop: 68, width: 180, height: 46, tintColor: "#FFFFFF" },
});

import { useEffect, useState } from "react";
import { Image, StyleSheet, View, AppState, Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { requireOptionalNativeModule } from "expo";
import { isOpeningIcon, openingPalettes, type OpeningIcon } from "../src/native/openingPalette";

// Reuse the original local artwork; no remote assets, playback or fixed wait.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const openingMark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const openingWordmark = require("../assets/launch-wordmark.png");
const icons = Platform.OS === "ios" ? requireOptionalNativeModule<{ current: () => Promise<string> }>("HoopcheckIcons") : null;
let lastConfirmed: OpeningIcon = "Classic";
let revision = 0;

export function AppOpening({ ready, label = "Preparing HoopCheck…", decorative = false }: { ready: boolean; label?: string; decorative?: boolean }) {
  const [selected, setSelected] = useState<OpeningIcon>(() => lastConfirmed);
  useEffect(() => {
    if (ready || !icons) return;
    let active = true;
    let request = 0;
    const sync = async () => {
      const local = ++request;
      const global = ++revision;
      try {
        const current = await icons.current();
        if (!active || local !== request || !isOpeningIcon(current)) return;
        if (global === revision) lastConfirmed = current;
        setSelected(current);
      } catch { /* Keep the last confirmed edition; launch never waits for the icon. */ }
    };
    setSelected(lastConfirmed);
    void sync();
    const listener = AppState.addEventListener("change", state => { if (state === "active") void sync(); });
    return () => { active = false; listener.remove(); };
  }, [ready]);

  if (ready) return null;
  const palette = openingPalettes[selected];
  return <View testID="brand-app-opening" accessible={!decorative} accessibilityLabel={decorative ? undefined : label}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? "no-hide-descendants" : "yes"} style={[styles.opening, { backgroundColor: palette.background }]}>
    <StatusBar style={palette.light ? "dark" : "light"} />
    <Image source={openingMark} resizeMode="contain" fadeDuration={0} accessible={false} style={[styles.mark, selected === "Classic" ? undefined : { tintColor: palette.ink }]} />
    <Image testID="brand-opening-wordmark" source={openingWordmark} resizeMode="contain" fadeDuration={0} accessible={false} style={[styles.wordmark, { tintColor: palette.ink }]} />
  </View>;
}

const styles = StyleSheet.create({
  opening: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    alignItems: "center",
    justifyContent: "center",
  },
  mark: { width: 120, height: 120 },
  wordmark: { position: "absolute", top: "50%", marginTop: 68, width: 180, height: 46 },
});

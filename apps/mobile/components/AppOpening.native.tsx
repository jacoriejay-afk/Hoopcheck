import { useEffect, useState } from "react";
import { Image, StyleSheet, View, AppState, Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { requireOptionalNativeModule } from "expo";
import Animated, { Easing, Keyframe } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { isOpeningIcon, openingEffects, openingPalettes, type OpeningIcon } from "../src/native/openingPalette";

// Reuse the original local artwork; no remote assets, playback or fixed wait.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const openingMark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const openingWordmark = require("../assets/launch-wordmark.png");
const icons = Platform.OS === "ios" ? requireOptionalNativeModule<{ current: () => Promise<string> }>("HoopcheckIcons") : null;
let lastConfirmed: OpeningIcon = "Classic";
let revision = 0;

const logoReveal = new Keyframe({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  45: { opacity: 1, transform: [{ scale: 1.045 }], easing: Easing.out(Easing.cubic) },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.out(Easing.cubic) },
}).duration(360);
const wordmarkReveal = new Keyframe({
  0: { opacity: 0.35, transform: [{ translateY: 5 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.out(Easing.cubic) },
}).duration(260);
const editionReveals = Object.fromEntries(Object.entries(openingEffects).map(([name, effect]) => [name, new Keyframe({
  0: { opacity: 0, transform: [{ scale: effect.scale }, { rotate: `${effect.rotation}deg` }] },
  45: { opacity: 0.28, transform: [{ scale: 1 }, { rotate: `${effect.rotation + 6}deg` }], easing: Easing.out(Easing.cubic) },
  100: { opacity: 0.12, transform: [{ scale: 1.08 }, { rotate: `${effect.rotation + 6}deg` }], easing: Easing.out(Easing.cubic) },
}).duration(420)]));

export function AppOpening({ ready, label = "Preparing HoopCheck…", decorative = false }: { ready: boolean; label?: string; decorative?: boolean }) {
  const reduced = useMotionSetting();
  const [selected, setSelected] = useState<OpeningIcon>(() => lastConfirmed);
  useEffect(() => {
    if (ready || decorative || !icons) return;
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
  }, [ready, decorative]);

  if (ready) return null;
  // The OS launch screen is always Classic black. Keep that background and ink
  // through authentication; alternate app icons influence only the decorative accent.
  const palette = openingPalettes.Classic;
  const effect = openingEffects[selected];
  return <View testID="brand-app-opening" accessible={!decorative} accessibilityLabel={decorative ? undefined : label}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? "no-hide-descendants" : "yes"} style={[styles.opening, { backgroundColor: palette.background }]}>
    <StatusBar style={palette.light ? "dark" : "light"} />
    {!reduced && !decorative ? <Animated.View key={selected} testID="brand-opening-effect" pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      entering={editionReveals[selected]} style={[styles.effect, { borderColor: effect.accent }, effect.shape === "ring" ? styles.ring : effect.shape === "court" ? styles.court : styles.slash]} /> : null}
    <Animated.View entering={reduced || decorative ? undefined : logoReveal}>
      <Image source={openingMark} resizeMode="contain" fadeDuration={0} accessible={false} style={[styles.mark, undefined]} />
    </Animated.View>
    <Animated.View entering={reduced || decorative ? undefined : wordmarkReveal} style={styles.wordmarkPosition}>
      <Image testID="brand-opening-wordmark" source={openingWordmark} resizeMode="contain" fadeDuration={0} accessible={false} style={[styles.wordmark, { tintColor: palette.ink }]} />
    </Animated.View>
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
  effect: { position: "absolute", width: 180, height: 180, borderWidth: 1, opacity: 0.12 },
  ring: { borderRadius: 90 },
  court: { borderRadius: 4 },
  slash: { width: 202, height: 66, borderLeftWidth: 0, borderRightWidth: 0, borderWidth: 2 },
  wordmarkPosition: { position: "absolute", top: "50%", marginTop: 68 },
  wordmark: { width: 180, height: 46 },
});

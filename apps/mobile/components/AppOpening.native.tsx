import { useCallback, useEffect, useState } from "react";
import { AppState, Image, StyleSheet, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer } from "expo-video";
import Animated, { FadeInDown, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";


// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro supplies the bundled poster asset ID to Image.
const poster = require("../assets/launch-globe.webp");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro supplies the bundled clip asset ID to expo-video.
const clip = require("../assets/launch-globe.mp4");
// Raster export of public/hoopcheck-logo.svg with the original alpha and white ink.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro resolves the bundled native image.
const wordmark = require("../assets/launch-wordmark.png");
const brandReveal = FadeInDown.duration(420).easing(motion.easeOut).reduceMotion(ReduceMotion.System);
const color = "#000000";
const openingExit = FadeOut.duration(motion.fade).easing(motion.easeOut).reduceMotion(ReduceMotion.System);
let hasPlayedColdOpen = false;

function GlobeVideo({ onFailure }: { onFailure: () => void }) {
  const player = useVideoPlayer(clip, video => {
    video.muted = true;
    video.audioMixingMode = "mixWithOthers";
    video.play();
  });
  const [frame, setFrame] = useState(false);
  useEffect(() => {
    const status = player.addListener("statusChange", event => {
      if (event.status === "error") onFailure();
    });
    if (player.status === "error") onFailure();
    return () => status.remove();
  }, [player, onFailure]);
  return <VideoView
    player={player}
    nativeControls={false}
    surfaceType="textureView"
    contentFit="contain"
    onFirstFrameRender={() => setFrame(true)}
    style={[StyleSheet.absoluteFill, { opacity: frame ? 1 : 0 }]}
  />;
}

export function AppOpening({ ready, disabled = false }: { ready: boolean; disabled?: boolean }) {
  const reduced = useMotionSetting();
  const [finished, setFinished] = useState(() => hasPlayedColdOpen || ready);

  useEffect(() => {
    hasPlayedColdOpen = true;
    if (ready || disabled || reduced) setFinished(true);
  }, [ready, disabled, reduced]);

  useEffect(() => {
    if (finished || ready || disabled || reduced) return;
    if (AppState.currentState === "inactive" || AppState.currentState === "background") {
      setFinished(true);
      return;
    }
    const deadline = setTimeout(() => setFinished(true), 3000);
    const state = AppState.addEventListener("change", next => {
      if (next !== "active") setFinished(true);
    });
    return () => {
      clearTimeout(deadline);
      state.remove();
    };
  }, [disabled, finished, ready, reduced]);

  if (finished || ready || disabled || reduced) return null;
  return <OpeningArtwork />;
}

function OpeningArtwork() {
  const { width, height } = useWindowDimensions();
  const [posterSettled, setPosterSettled] = useState(false);
  const [decode, setDecode] = useState(false);
  const handleVideoFailure = useCallback(() => setDecode(false), []);

  useEffect(() => {
    if (!posterSettled) return;
    // Keep poster decode and the first navigation commit ahead of the optional player.
    let active = true;
    const start = () => {
      if (active && AppState.currentState !== "inactive" && AppState.currentState !== "background") setDecode(true);
    };
    const hasIdleCallback = typeof requestIdleCallback === "function";
    const handle = hasIdleCallback ? requestIdleCallback(start, { timeout: 200 }) : requestAnimationFrame(start);
    return () => {
      active = false;
      if (hasIdleCallback) cancelIdleCallback(handle);
      else cancelAnimationFrame(handle);
    };
  }, [posterSettled]);

  const size = Math.min(width, height * 0.68, 460);
  return <Animated.View
    testID="brand-cold-open"
    pointerEvents="none"
    accessible={false}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    exiting={openingExit}
    style={styles.opening}
  >
    <StatusBar style="light" />
    <View style={{ width: size, height: size, marginBottom: -size * 0.025 }}>
      <Image alt="" source={poster} resizeMethod="resize" onLoadEnd={() => setPosterSettled(true)}
        style={[StyleSheet.absoluteFill, { width: size, height: size }]} />
      {decode ? <GlobeVideo onFailure={handleVideoFailure} /> : null}
    </View>
    <Animated.View entering={brandReveal}>
      <Image alt="" source={wordmark} resizeMode="contain" style={{ width: Math.min(width * 0.63, 260), aspectRatio: 1510 / 410, height: undefined }} />
    </Animated.View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  opening: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    backgroundColor: color,
    alignItems: "center",
    justifyContent: "center",
  },
});

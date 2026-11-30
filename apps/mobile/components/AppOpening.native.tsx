import { useEffect, useState } from "react";
import { AppState, Image, StyleSheet, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer } from "expo-video";
import Animated, { FadeOut, ReduceMotion } from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { BrandLockup } from "./BrandLockup";

const poster = require("../assets/launch-globe.webp");
const clip = require("../assets/launch-globe.mp4");
const color = "#040404";
const openingExit = FadeOut.duration(motion.fade).easing(motion.easeOut).reduceMotion(ReduceMotion.System);
let hasPlayedColdOpen = false;

function GlobeVideo() {
  const player = useVideoPlayer(clip, video => {
    video.muted = true;
    video.audioMixingMode = "mixWithOthers";
    video.play();
  });
  const [frame, setFrame] = useState(false);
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
  const { width, height } = useWindowDimensions();
  const [finished, setFinished] = useState(() => hasPlayedColdOpen || ready);
  const [decode, setDecode] = useState(false);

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
    // Give the poster and navigation their first layout before allocating a decoder.
    const frame = requestAnimationFrame(() => setDecode(true));
    const deadline = setTimeout(() => setFinished(true), 3000);
    const state = AppState.addEventListener("change", next => {
      if (next !== "active") setFinished(true);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
      state.remove();
    };
  }, [disabled, finished, ready, reduced]);

  if (finished || ready || disabled || reduced) return null;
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
      <Image source={poster} style={[StyleSheet.absoluteFill, { width: size, height: size }]} />
      {decode ? <GlobeVideo /> : null}
    </View>
    <BrandLockup size={Math.min(49, width / 7)} ink="#FFFFFF" />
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

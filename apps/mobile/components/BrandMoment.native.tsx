import LottieView from "lottie-react-native";
import { StyleSheet, View } from "react-native";
import { useMotionSetting } from "../src/motion/Provider";
import { BrandMomentMark, type BrandMomentProps } from "./BrandMomentMark";

import empty from "../assets/brand-moments/empty.json";
import confirmed from "../assets/brand-moments/confirmed.json";

export function BrandMoment({ kind, size = 44, play = true }: BrandMomentProps) {
  const reduced = useMotionSetting();

  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size }}>
    {play && !reduced ? <LottieView key={kind} source={kind === "confirmed" ? confirmed : empty}
      autoPlay loop={false} style={StyleSheet.absoluteFill} /> : null}
    <BrandMomentMark size={size} />
  </View>;
}

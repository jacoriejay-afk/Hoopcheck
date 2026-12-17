import { Image, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { BrandLogo } from "./BrandLogo";
import { useMotionSetting } from "../src/motion/Provider";

// Match the native launch artwork. The wordmark is revealed without holding
// readiness, making the native-to-React handoff a single visual experience.
export function AppOpening({ ready, label = "Opening HoopCheck", decorative = false }: { ready: boolean; label?: string; decorative?: boolean }) {
  const reduced = useMotionSetting();
  if (ready) return null;
  return <View testID="app-opening" accessible={!decorative} accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityState={{busy:true}} accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? "no-hide-descendants" : "auto"}
    style={[StyleSheet.absoluteFillObject,{backgroundColor:"#040404",alignItems:"center",justifyContent:"center"}]}>
    <Image source={require("../assets/hoopcheck-mark.png")} resizeMode="contain" style={{width:120,height:120}} accessible={false}/>
    <Animated.View entering={reduced ? undefined : FadeInUp.duration(320)} style={{position:"absolute",top:"50%",marginTop:76,alignItems:"center"}}>
      <Animated.View entering={reduced ? undefined : FadeIn.duration(300)}><BrandLogo bright fit /></Animated.View>
    </Animated.View>
  </View>;
}

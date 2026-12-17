import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useEntryTheme } from "../src/theme";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro resolves the bundle's literal image assets. */
const textures = {
  standard: require("../assets/appearance/bundle/asphalt-img.jpg"),
  light: require("../assets/appearance/bundle/asphalt-light.jpg"),
  darker: require("../assets/appearance/bundle/asphalt-darker.jpg"),
  alternate: require("../assets/appearance/bundle/asphalt-alternate.jpg"),
};
/* eslint-enable @typescript-eslint/no-require-imports */
export function asphaltTexture(mode: keyof typeof textures) { return textures[mode]; }
const fill = { ...StyleSheet.absoluteFillObject, width: "100%" as const, height: "100%" as const };

/** The bundle's surfaces remain behind content and outside the accessibility tree. */
export function AsphaltBackdrop({ court = false }: { court?: boolean }) {
  const { bundleMode, bundle } = useEntryTheme();
  const light = bundleMode === "light";
  const darker = bundleMode === "darker";
  const alternate = bundleMode === "alternate";
  const white = light ? "rgba(36,34,29,.28)" : "rgba(255,255,255,.34)";
  const ring = alternate ? "rgba(23,19,16,.55)" : light ? "rgba(74,66,52,.24)" : "rgba(255,90,31,.5)";
  const arcOpacity = (court ? 1 : .48) * (darker ? .52 : 1);
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
    <Image source={asphaltTexture(bundleMode)} accessible={false} fadeDuration={0} resizeMode="cover" style={[fill,{opacity:Number(bundle["--teximg-op"]??0)}]}/>
    <Svg accessible={false} width="100%" height="100%" viewBox="0 0 400 780" preserveAspectRatio="xMidYMid slice" style={[StyleSheet.absoluteFill,{opacity:arcOpacity}]}>
      <Circle cx={455} cy={330} r={300} stroke={white} strokeWidth={11} strokeDasharray="300 34 90 20 420 40 150 24" fill="none"/>
      <Circle cx={455} cy={330} r={252} stroke={ring} strokeWidth={7} strokeDasharray="210 30 480 26 120 18" fill="none"/>
      <Circle cx={455} cy={330} r={205} stroke={light?"rgba(36,34,29,.15)":"rgba(255,255,255,.17)"} strokeWidth={4} strokeDasharray="160 22 300 30" fill="none"/>
      <Circle cx={-70} cy={712} r={150} stroke={white} strokeWidth={8} strokeDasharray="200 26 140 20" fill="none"/>
    </Svg>
  </View>;
}

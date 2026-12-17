import { Image, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useEntryTheme } from "../src/theme";
import { asphaltHomeSurface } from "../src/native/asphaltHome";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- local texture sampled from the supplied blacktop reference.
const grain = require("../assets/appearance/asphalt-grain.jpg");

const outerPaint = "M269 -18 C215 113 220 218 298 308 C351 369 415 401 451 393 M-18 671 C85 687 157 814 309 803";
const orangePaint = "M415 314 C366 420 268 507 272 662 C274 727 321 781 421 817";

/** One stationary court under translucent Home cards, never a layer above content. */
export function AsphaltBackdrop({ court = false }: { court?: boolean }) {
  const { mode, accentText, button } = useEntryTheme();
  const material = asphaltHomeSurface(mode);
  const paintOpacity = court ? material.courtOpacity : material.courtOpacity * .45;
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
    <Image source={grain} accessible={false} fadeDuration={0} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%", opacity: material.grainOpacity * (court ? 1 : .6) }]} />
    <Svg accessible={false} width="100%" height="100%" viewBox="0 0 394 840" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
      <Path d={outerPaint} fill="none" stroke={material.court} strokeWidth={8} opacity={paintOpacity * .34}/>
      <Path d={outerPaint} fill="none" stroke={material.court} strokeWidth={6.4} strokeDasharray="16 1.2 2 1.8 7 2.3 1 1.4" opacity={paintOpacity}/>
      <Path d={outerPaint} fill="none" stroke={material.court} strokeWidth={9} strokeDasharray="1 5 2 9 4 13" opacity={paintOpacity * .54}/>
      <Path d={orangePaint} fill="none" stroke={mode === "light" ? accentText : button} strokeWidth={7.5} opacity={paintOpacity * .33}/>
      <Path d={orangePaint} fill="none" stroke={mode === "light" ? accentText : button} strokeWidth={6} strokeDasharray="9 2 1 1.7 3 1.5 13 2" opacity={paintOpacity}/>
      <Path d="M35 146l19-6m-11 10 16-4m211 307 25-7m-18 13 11-3m-242 247 22 4m-13 9 18 4" fill="none" stroke={material.court} strokeWidth={1.6} opacity={paintOpacity * .46}/>
    </Svg>
  </View>;
}

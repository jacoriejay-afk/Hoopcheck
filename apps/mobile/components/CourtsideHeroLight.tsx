import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path, Circle } from "react-native-svg";

import { useEntryTheme } from "../src/theme";

/** Decorative, bounded court artwork using the active appearance surface.
 * No network fetch, repeating animation, blur or data interpretation. */
export function CourtsideHeroLight() {
  const theme = useEntryTheme();
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <LinearGradient colors={[theme.elevatedSurface,theme.surface,theme.accentSurface]} locations={[0,.52,1]} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/>
    <Svg width={148} height={148} viewBox="0 0 148 148" style={{position:"absolute",right:-25,top:-20,opacity:.18}}>
      <Circle cx="74" cy="74" r="70" stroke={theme.accentText} strokeWidth="2" fill="none"/>
      <Path d="M74 4 C29 35 29 113 74 144 M74 4 C119 35 119 113 74 144 M4 74 Q74 45 144 74 M10 38 Q74 111 138 38" stroke={theme.accentText} strokeWidth="2" fill="none"/>
    </Svg>
    <LinearGradient colors={["transparent",theme.border,"transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={{position:"absolute",top:0,left:0,right:0,height:1}}/>
  </View>;
}

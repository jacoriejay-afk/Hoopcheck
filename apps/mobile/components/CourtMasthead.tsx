import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path } from "react-native-svg";
import { useEntryTheme } from "../src/theme";

/** Orange Glass: court geometry over the brand orange, never a generic gradient card. */
export function CourtMasthead({ children }: { children: ReactNode }) {
  const theme = useEntryTheme();
  return <View testID="court-masthead" style={{ paddingHorizontal: 12, borderRadius: 12, overflow: "hidden", backgroundColor: "#A82C06" }}>
    <LinearGradient pointerEvents="none" colors={theme.dark ? ["#8F2408", "#B63308"] : ["#A82C06", "#BE3709"]}
      start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill} />
    <View accessible={false} pointerEvents="none" style={{position:"absolute",end:-30,top:-58,opacity:.23}}>
      <Svg width={235} height={172} viewBox="0 0 235 172">
        <Circle cx={153} cy={85} r={65} fill="none" stroke="#F9BA93" strokeWidth={1.3}/>
        <Circle cx={153} cy={85} r={25} fill="none" stroke="#F9BA93" strokeWidth={1.3}/>
        <Path d="M4 85H235M153 0V172M25 0V172M35 45h46v80H35" fill="none" stroke="#F9BA93" strokeWidth={1.3}/>
      </Svg>
    </View>
    {children}
    <View accessible={false} pointerEvents="none" style={{position:"absolute",start:0,top:0,bottom:0,width:3,backgroundColor:"#FF5A1F"}}/>
  </View>;
}

export const courtMastheadInk = "#FFFFFF";

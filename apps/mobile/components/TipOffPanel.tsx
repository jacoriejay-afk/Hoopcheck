import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useEntryTheme } from "../src/theme";

/**
 * The identity surface is a static, opaque finish, not another glass compositor.
 * Reserve it for one important masthead per destination; never use it on list rows
 * or native camera/video surfaces.
 */
export function TipOffPanel({ children, style, testID, identityEdge = false }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; identityEdge?: boolean;
}) {
  const t = useEntryTheme();
  return <View testID={testID} style={[{
    overflow: "hidden", borderCurve: "continuous", borderRadius: t.radius.hero,
    backgroundColor: t.surface, borderWidth: identityEdge ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.finish.outline, padding: t.spacing.lg, gap: t.spacing.sm,
  }, style, identityEdge && { borderTopWidth: 2, borderTopColor: t.accent }]}>
    <LinearGradient pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      colors={[t.finish.heroStart,t.finish.heroEnd]} start={{x:1,y:0}} end={{x:.15,y:1}} style={StyleSheet.absoluteFill}/>
    <View accessible={false} pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={{position:"absolute",top:0,start:0,end:0,height:StyleSheet.hairlineWidth,backgroundColor:t.finish.highlight}}/>
    {!identityEdge ? <View accessible={false} pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={{position:"absolute",top:16,bottom:16,start:0,width:2,backgroundColor:t.accent,borderRadius:2}}/> : null}
    {children}
  </View>;
}

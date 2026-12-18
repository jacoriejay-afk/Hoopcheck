import { View } from "react-native";
import { groupCreditLines } from "../../../lib/hoopgroups/group-credit-display";
import { AppText as Text } from "./AppText";
import { useEntryTheme } from "../src/theme";

/** Accept only the existing post viewer's server-authorized accepted rows. */
export function GroupPostCredits({viewerProjection}:{viewerProjection:unknown}) {
  const theme=useEntryTheme();
  const lines=groupCreditLines(viewerProjection);
  if (!lines.length) return null;
  return <View testID="hoopgroups-post-credits" style={{gap:4,borderStartWidth:2,borderStartColor:theme.accent,paddingStart:10,alignSelf:"stretch"}}>
    {lines.map(line=><Text key={line.kind} style={{...theme.type.caption,color:theme.foreground,flexShrink:1}}><Text style={{fontWeight:"700"}}>{line.label}</Text>{" "}{line.text}</Text>)}
  </View>;
}

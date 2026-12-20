import {View} from "react-native";
import {AppText as Text} from "./AppText";
import {useEntryTheme} from "../src/theme";

export function MembershipTierPill({tier,paid}:{tier:string;paid:boolean}) {
  const t=useEntryTheme();
  const label=paid&&tier==="premium"?"Premium":paid&&tier==="pro"?"Pro":"Free";
  return <View accessibilityLabel={"Current membership: "+label} style={{alignSelf:"flex-start",flexShrink:0,borderRadius:t.radius.control,borderWidth:1,borderColor:t.border,backgroundColor:t.surface,paddingHorizontal:t.spacing.sm,paddingVertical:2}}>
    <Text numberOfLines={1} style={{...t.type.caption,color:t.foreground,fontWeight:"800"}}>{label}</Text>
  </View>;
}

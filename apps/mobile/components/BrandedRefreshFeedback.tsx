import { Platform, View } from "react-native";
import { BrandMark } from "./BrandLockup";
import { useEntryTheme } from "../src/theme";

// Keep the native scroll gesture and accessibility behavior. Skip the
// overlay on Expo Web, where RefreshControl is not a pull gesture.
export const refreshMarkTint = Platform.OS === "web" ? undefined : "transparent";

export function BrandedRefreshFeedback({ refreshing, label }: { refreshing: boolean; label: string }) {
  const theme=useEntryTheme();
  if (!refreshing || Platform.OS === "web") return null;
  return <View pointerEvents="none" accessible accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityState={{busy:true}} style={{position:"absolute",alignSelf:"center",top:6,zIndex:2,width:38,height:38,
      alignItems:"center",justifyContent:"center",borderRadius:19,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border}}>
    <BrandMark size={22} animated />
  </View>;
}

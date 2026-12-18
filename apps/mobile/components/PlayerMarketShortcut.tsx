import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppText";
import { nativeFeatureText } from "../src/native/featureCopy";
import { nativeDirection } from "../src/native/languageCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeMarketAvailability } from "../src/native/playerMarketTransport";
import { useEntryTheme } from "../src/theme";
import { marketRole, PLAYER_MARKET_NAVIGATION_ACCEPTED } from "../../../lib/player-market/player-market-release";

/** Discovery is role-based. The destination owns release, session and entitlement checks. */
export function PlayerMarketShortcut({ accountType, surface }: { accountType?: string; surface: "home" | "explore" }) {
  const router = useRouter();
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  if (!PLAYER_MARKET_NAVIGATION_ACCEPTED || !marketRole(accountType)) return null;
  const ft = (label: string) => nativeFeatureText(language, label);
  const ready = nativeMarketAvailability() === "ready";
  return (
    <Pressable
      accessibilityRole="link"
      testID={`${surface}-player-market`}
      onPress={() => router.push("/player-market")}
      style={({pressed}) => [styles.row, { backgroundColor:theme.surface,borderColor:theme.border,opacity:pressed?.72:1 }]}
    >
      <Ionicons accessible={false} name="briefcase-outline" size={22} color={theme.accentText}/>
      <View style={styles.copy}>
        <Text style={{color:theme.foreground,fontWeight:"700"}}>{ft("Player Market")}</Text>
        <Text style={{color:theme.muted,...theme.type.metadata}}>{ft(ready ? "Premium" : "Player Market is not available yet")}</Text>
      </View>
      <Ionicons accessible={false} name={nativeDirection(language)==="rtl"?"chevron-back":"chevron-forward"} size={18} color={theme.muted}/>
    </Pressable>
  );
}

const styles=StyleSheet.create({
  row:{minHeight:52,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,paddingVertical:8,borderWidth:StyleSheet.hairlineWidth,borderRadius:16},
  copy:{flex:1,minWidth:0},
});

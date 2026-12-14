import { Text, View, useWindowDimensions } from "react-native";
import { membershipAccessText } from "../../../lib/mobile-copy/membership-access-copy";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { Button, SectionHeader } from "../src/primitives";
import { Skeleton } from "./Motion";

const roleKeys = ["player", "coach", "manager", "agent", "scout", "fan"] as const;

/** Current server-verified permissions only. This preview never grants access or changes a plan. */
export function MembershipPreview() {
  const t = useEntryTheme();
  const { language } = useNativeLanguage();
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale >= 1.4;
  const { account, loading, retry } = useNativeAccount();
  const copy = (key: Parameters<typeof membershipAccessText>[1]) => membershipAccessText(language, key);
  if (loading) return <Skeleton review />;
  if (!account) return <View style={{ direction: nativeDirection(language), gap: t.spacing.sm }}>
    <Text accessibilityRole="alert" style={{ color: t.muted }}>{copy("unavailable")}</Text>
    <Button secondary onPress={retry}>{copy("retry")}</Button>
  </View>;
  const rights = [
    ["read", account.features.canReadHoopFeed], ["post", account.features.canWriteHoopFeed],
    ["games", account.features.canUseLiveGameHub], ["chat", account.features.canUseLiveGameChat],
    ["switch", account.features.canSwitchBasketballSide], ["groups", account.features.canUseFanGroups],
  ] as const;
  const role = roleKeys.find(key => key === (account.user.accountType === "club_admin" ? "manager" : account.user.accountType));
  const tier = account.tier === "free" ? copy("free") : account.tier === "premium" ? "Premium" : "Pro";
  return <View style={{ direction: nativeDirection(language), gap: t.spacing.md }}>
    <SectionHeader>{copy("title")}</SectionHeader>
    <View style={{ flexDirection:"row",flexWrap:"wrap",gap:t.spacing.xs }}>
      <Text style={{ color:t.foreground,...t.type.caption,fontWeight:"700" }}>{tier}</Text>
      {role ? <Text style={{ color:t.muted,...t.type.caption }}>{nativeText(language,"accountType")}: {nativeText(language,role)}</Text> : null}
    </View>
    <Text style={{ color:t.muted,...t.type.caption }}>{copy("description")}</Text>
    {rights.map(([label, included]) => <View key={label} style={{ flexDirection:stack?"column":"row",gap:stack?t.spacing.xs:t.spacing.md,alignItems:stack?"flex-start":"center",paddingVertical:t.spacing.md,borderBottomWidth:1,borderBottomColor:t.border }}>
      <Text style={{ flex:stack?undefined:1,minWidth:0,color:t.foreground,...t.type.body }}>{copy(label)}</Text>
      <Text style={{ color:included?t.success:t.muted,...t.type.caption,fontWeight:"700",maxWidth:stack?"100%":"44%",flexShrink:1 }}>{copy(included?"included":"excluded")}</Text>
    </View>)}
  </View>;
}

import { Text, View, useWindowDimensions } from "react-native";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { Button, SectionHeader } from "../src/primitives";
import { Skeleton } from "./Motion";
/** Current server-verified permissions only. This preview never grants access or changes a plan. */
export function MembershipPreview() {
  const t = useEntryTheme(); const {width,fontScale}=useWindowDimensions(); const stack=width<360||fontScale>=1.4; const { account, loading, error, retry } = useNativeAccount();
  if (loading) return <Skeleton review />;
  if (!account) return <View style={{ gap: t.spacing.sm }}><Text accessibilityRole="alert" style={{ color: t.muted }}>{error || "Verify your account to preview your access."}</Text><Button secondary onPress={retry}>Retry access preview</Button></View>;
  const rights = [
    ["Read HoopFeed", account.features.canReadHoopFeed], ["Post & react", account.features.canWriteHoopFeed],
    ["Game Center", account.features.canUseLiveGameHub], ["Live chat", account.features.canUseLiveGameChat],
    ["Switch basketball side", account.features.canSwitchBasketballSide], ["Join club groups", account.features.canUseFanGroups],
  ] as const;
  return <View style={{ gap: t.spacing.md }}><SectionHeader>Your membership access</SectionHeader><Text style={{ color: t.muted, ...t.type.caption }}>Current {account.tier} access for your {account.user.accountType.replaceAll("_", " ")} account. Individual screens also check role, moderation and game-room rules.</Text>
    {rights.map(([label, included]) => <View key={label} style={{ flexDirection:stack?"column":"row",gap:stack?t.spacing.xs:t.spacing.md,alignItems:stack?"flex-start":"center", paddingVertical: t.spacing.md, borderBottomWidth: 1, borderBottomColor: t.border }}><Text style={{ flex:stack?undefined:1,minWidth:0,color:t.foreground, ...t.type.body }}>{label}</Text><Text style={{ color: included ? t.success : t.muted, ...t.type.caption,fontWeight:"700",maxWidth:stack?"100%":"44%",flexShrink:1 }}>{included ? "Included" : "Not included"}</Text></View>)}
  </View>;
}

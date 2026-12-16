import { Text, View, Pressable, useWindowDimensions } from "react-native";
import { useState } from "react";
import { PLAN_PRICES } from "../../../lib/plan-comparison";
import { billingDisclosure, formatUsdReference } from "../../../lib/billing/regional-display";
import { nativeFeatureText } from "../src/native/featureCopy";
import { membershipAccessText } from "../../../lib/mobile-copy/membership-access-copy";
import { nativeDirection, nativeText } from "../src/native/languageCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { Button, SectionHeader } from "../src/primitives";
import { Skeleton } from "./Motion";

const roleKeys = ["player", "coach", "manager", "agent", "scout", "fan"] as const;

/** Current server-verified permissions only. This preview never grants access or changes a plan. */
export function MembershipPreview({ showPlanComparison = false }: { showPlanComparison?: boolean } = {}) {
  const t = useEntryTheme();
  const { language } = useNativeLanguage();
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale >= 1.4;
  const [expanded,setExpanded]=useState(false);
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
  const accountType = account.user.accountType;
  const comparison = role === "player" ? [
    { name: "Pro", body: copy("playerPro") }, { name: "Premium", body: copy("playerPremium"), extra: copy("countdownMobile") },
  ] : role === "fan" ? [
    { name: "Pro", body: copy("fanPro") }, { name: "Premium", body: copy("fanPremium"), extra: copy("fanReviewsAndTrust") },
  ] : account.user.accountType === "coach" || account.user.accountType === "manager" ? [
    { name: "Premium", body: copy("coachPremium") },
  ] : ["agent", "scout", "club_admin"].includes(accountType) ? [
    { name: "Pro", body: copy("playerPro") }, { name: "Premium", body: copy("noPremiumExtra") },
  ] : [];
  const tier = account.tier === "free" ? copy("free") : account.tier === "premium" ? "Premium" : "Pro";
  return <View style={{ direction: nativeDirection(language), gap: t.spacing.md }}>
    {showPlanComparison && comparison.length > 0 ? <View style={{ gap: t.spacing.sm }}>
      <SectionHeader>{comparison.length > 1 ? copy("compare") : "HoopCheck Premium"}</SectionHeader>
      <Text style={{color:t.muted,...t.type.caption}}>{billingDisclosure(language,"reference")}{role==="fan"?" Standard plan reference only; new fan purchases are unavailable.":""}</Text>
      <View style={{ flexDirection: stack ? "column" : "row", flexWrap: "wrap", gap: t.spacing.sm }}>
        {comparison.map(plan => <View key={plan.name} style={{ flexGrow: 1, flexBasis: stack ? "auto" : 150, minWidth: 0, gap: t.spacing.xs, padding: t.spacing.md, borderRadius: 16, borderWidth: 1, borderColor: plan.name === "Premium" ? t.accent : t.border, backgroundColor: t.surface }}>
          <Text accessibilityRole="header" style={{ color: t.foreground, ...t.type.body, fontWeight: "800" }}>{plan.name}</Text>
          <Text style={{color:t.foreground,fontSize:17,fontWeight:"800",flexShrink:1}}>{formatUsdReference(language,PLAN_PRICES[plan.name==="Premium"?"premium":"pro"].month)} / {nativeFeatureText(language,"month")}</Text>
          <Text style={{color:t.muted,...t.type.caption,flexShrink:1}}>{formatUsdReference(language,PLAN_PRICES[plan.name==="Premium"?"premium":"pro"]["6_month"])} · {nativeFeatureText(language,"6 months")}</Text>
          <Text style={{color:t.muted,...t.type.caption,flexShrink:1}}>{formatUsdReference(language,PLAN_PRICES[plan.name==="Premium"?"premium":"pro"].year)} · {nativeFeatureText(language,"year")}</Text>
          {expanded?<><Text style={{ color: t.muted, ...t.type.body }}>{plan.body}</Text>{"extra" in plan ? <Text style={{ color: t.muted, ...t.type.body }}>{plan.extra}</Text> : null}</>:null}
        </View>)}
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpanded(v=>!v)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accentText,...t.type.caption,fontWeight:"700"}}>{expanded?"−":"+"} {copy("compare")}</Text></Pressable>
    </View> : null}
    {showPlanComparison && ["ambassador", "admin", "moderator", "owner"].includes(accountType) ? <Text style={{ color: t.muted, ...t.type.body }}>{copy("roleNotMembership")}</Text> : null}
    <SectionHeader>{copy("title")}</SectionHeader>
    <View style={{ flexDirection:"row",flexWrap:"wrap",gap:t.spacing.xs }}>
      <Text style={{ color:t.foreground,...t.type.caption,fontWeight:"700" }}>{tier}</Text>
      {role ? <Text style={{ color:t.muted,...t.type.caption }}>{nativeText(language,"accountType")}: {nativeText(language,role)}</Text> : null}
    </View>
    <Text style={{ color:t.muted,...t.type.caption }}>{copy("description")}</Text>
    {rights.map(([label, included]) => <View key={label} style={{ flexDirection:stack?"column":"row",gap:stack?t.spacing.xs:t.spacing.md,alignItems:stack?"flex-start":"center",paddingVertical:t.spacing.sm,borderBottomWidth:1,borderBottomColor:t.border }}>
      <Text style={{ flex:stack?undefined:1,minWidth:0,color:t.foreground,...t.type.body }}>{copy(label)}</Text>
      <Text style={{ color:included?t.success:t.muted,...t.type.caption,fontWeight:"700",maxWidth:stack?"100%":"44%",flexShrink:1 }}>{copy(included?"included":"excluded")}</Text>
    </View>)}
  </View>;
}

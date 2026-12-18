import { canEnterNativeReels } from "../src/native/nativeReelCatalog";
import { showPublicScheduleLink } from "../../../lib/game-schedule/release";
import { CourtCardPress } from "./CourtCardPress";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppText";
import { BrandHeading } from "./BrandHeading";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { orderDiscoveryLinks, discoveryPriority } from "../src/native/roleDiscovery";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { ArenaIcon, type ArenaIconName } from "./ArenaIcon";
import { HoopWorld } from "./HoopWorld";
const directoryGlyphs: Record<string,ArenaIconName> = {"/teams":"teams","/womens":"groups","/coaches":"account","/leagues":"leagues","/players":"account","/hoopgroups":"groups","/fan-live":"live","/feed":"feed","/reels":"feed"};

const links = [
  { href: "/teams", title: "Teams", detail: "Research teams before you sign", icon: "basketball-outline", color: "button" },
  { href: "/womens", title: "Women’s teams", detail: "Explore women’s basketball", icon: "people-outline", color: "women" },
  { href: "/coaches", title: "Coaches", detail: "Check coaching reputations", icon: "school-outline", color: "coaches" },
  { href: "/leagues", title: "Leagues", detail: "Compare competitions", icon: "trophy-outline", color: "leagues" },
  { href: "/players", title: "Players", detail: "Discover basketball players", icon: "person-outline", color: "players" },
  { href: "/hoopgroups", title: "HoopGroups", detail: "Discover independent basketball communities", icon: "people-outline", color: "button" },
  { href: "/fan-live", title: "Game Schedule", detail: "Upcoming fixtures and chat", icon: "radio-outline", color: "button" },
  { href: "/feed", title: "HoopFeed", detail: "Community posts and comments", icon: "basketball-outline", color: "button" },
  { href: "/reels", title: "HoopReels", detail: "Watch published highlights", icon: "play-circle-outline", color: "button" },
] as const;
export function ExploreLinks({ publicOnly = false, compact = false, hideCoreDirectories = false }: { publicOnly?: boolean; compact?: boolean; hideCoreDirectories?: boolean }) {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme(); const router = useRouter();
  const { account } = useNativeAccount();
  // Public and noncompact surfaces retain their original directory order.
  const role = compact && !publicOnly ? account?.user.accountType : undefined;
  const priority = discoveryPriority(role);
  const visibleLinks = orderDiscoveryLinks(links.filter((_, index) => (!publicOnly || index < 5) && (!hideCoreDirectories || index >= 5)), role);
  const grouped = compact && !publicOnly;
  const watchReels=!publicOnly&&canEnterNativeReels(account?.features.canReadHoopFeed);
  const eligibleLinks = visibleLinks.filter(item => (item.href!=="/reels" || watchReels) && showPublicScheduleLink(item.href) && (!grouped || !account || item.href !== "/players" || canBrowsePlayers(role)));
  const sections = grouped ? [{title:"Basketball directories",items:eligibleLinks.filter(item=>!["/hoopgroups","/fan-live","/feed","/reels"].includes(item.href))},{title:"Community & games",items:eligibleLinks.filter(item=>["/hoopgroups","/fan-live","/feed","/reels"].includes(item.href))}] : [{title:"",items:eligibleLinks}];
  const gridStyle = compact ? { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8 } : { gap: theme.spacing.sm };
  return <View style={{gap:18,direction:nativeDirection(language)}}>
    {grouped && account ? <HoopWorld /> : null}
    {priority.length && !hideCoreDirectories ? <Text accessibilityRole="header" style={{ width: "100%", color: theme.muted, fontSize: 12, fontWeight: "700" }}>{ft("Suggested for your role")}</Text> : null}
    {sections.filter(section => section.items.length > 0).map(section=><View key={section.title || "all"} style={{gap:8}}>{section.title?<BrandHeading accessibilityRole="header" size="page">{ft(section.title)}</BrandHeading>:null}<View style={gridStyle}>
    {section.items.map((item) =>
      <CourtCardPress key={item.href} accessibilityRole="link" accessibilityLabel={ft(item.title)}
        testID={`directory-${item.title.toLowerCase()}`} onPress={() => router.push(item.href)}
        style={({ pressed }) => ({
          flexDirection: compact ? "column" : "row", alignItems: compact ? "stretch" : "center",
          ...(compact ? { width: "48%" as const, flexGrow: 1, minWidth:0, minHeight: 96, paddingHorizontal: 10, paddingVertical: 9, gap: 6 }
            : { minHeight: 70, padding: theme.spacing.md, gap: theme.spacing.md }),
          borderWidth: compact ? 1 : StyleSheet.hairlineWidth, borderRadius: theme.radius.card, borderColor: pressed ? theme.accent : theme.border,
          backgroundColor: pressed ? theme.accentSurface : compact ? theme.surface : "transparent",
        })}>
        <View style={{width:compact?38:42,height:compact?38:42,alignItems:"center",justifyContent:"center"}}>{item.href==="/reels"?<Ionicons accessible={false} name="play-circle-outline" size={24} color={theme.accent}/>:<ArenaIcon name={directoryGlyphs[item.href]??"search"} size={24} color={theme.accent}/>}</View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text numberOfLines={compact ? 2 : undefined} style={{ color: theme.foreground, fontSize: compact ? 15 : undefined,
            fontWeight: compact ? "700" : undefined, ...(!compact ? theme.type.section : {}) }}>{ft(item.title)}</Text>
          {!compact || priority.includes(item.href) ? <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>{ft(item.detail)}</Text> : null}
        </View>
        {!compact ? <Ionicons name={nativeDirection(language)==="rtl"?"arrow-back":"arrow-forward"} size={17} color={theme.muted} /> : null}
      </CourtCardPress>)}</View></View>)}
    {!publicOnly ? <View style={{gap:8}}>{grouped?<Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:19}}>{ft("Professional network & safety")}</Text>:null}<View style={gridStyle}>{([
      { kind: "agents", title: "Agents & Scouts", detail: "Discover professional showcases", icon: "briefcase-outline" },
      { kind: "creators", title: "Creators", detail: "Discover the basketball creator network", icon: "videocam-outline" },
      { kind: "safety", title: "Player Safety", detail: "Recognize and report suspicious offers", icon: "shield-checkmark-outline" },
    ] as const).map(item =>
      <CourtCardPress key={item.kind} accessibilityRole="link" accessibilityLabel={ft(item.title)}
        onPress={() => router.push({ pathname: "/account/network", params: { kind: item.kind } })}
        style={({ pressed }) => ({
          flexDirection: "row", alignItems: "center",
          ...(compact ? { width: "48%" as const, flexGrow: 1, minWidth:0, minHeight: 72, paddingHorizontal: 10, paddingVertical: 9, gap: 6 }
            : { minHeight: 70, padding: theme.spacing.md, gap: theme.spacing.md }),
          borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border,
          backgroundColor: pressed ? theme.accentSurface : "transparent",
        })}>
        <View style={{width:compact?34:42,height:compact?34:42,alignItems:"center",justifyContent:"center"}}><Ionicons name={item.icon} size={compact ? 20 : 23} color={theme.accent} /></View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text numberOfLines={compact ? 2 : undefined} style={{ color: theme.foreground, fontSize: compact ? 14 : undefined, fontWeight: compact ? "700" : undefined, ...(!compact ? theme.type.section : {}) }}>{ft(item.title)}</Text>
          {!compact ? <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>{ft(item.detail)}</Text> : null}
        </View>
        {!compact ? <Ionicons name={nativeDirection(language)==="rtl"?"arrow-back":"arrow-forward"} size={17} color={theme.foreground} /> : null}
      </CourtCardPress>)}</View></View> : null}
  </View>;
}

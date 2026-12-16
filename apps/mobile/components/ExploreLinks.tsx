import { CourtCardPress } from "./CourtCardPress";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { orderDiscoveryLinks, discoveryPriority } from "../src/native/roleDiscovery";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { ArenaIcon, type ArenaIconName } from "./ArenaIcon";
import { HoopWorld } from "./HoopWorld";
const directoryGlyphs: Record<string,ArenaIconName> = {"/teams":"teams","/womens":"groups","/coaches":"account","/leagues":"leagues","/players":"account","/hoopgroups":"groups","/fan-live":"live","/feed":"feed"};

const links = [
  { href: "/teams", title: "Teams", detail: "Research teams before you sign", icon: "basketball-outline", color: "button" },
  { href: "/womens", title: "Women’s teams", detail: "Explore women’s basketball", icon: "people-outline", color: "women" },
  { href: "/coaches", title: "Coaches", detail: "Check coaching reputations", icon: "school-outline", color: "coaches" },
  { href: "/leagues", title: "Leagues", detail: "Compare competitions", icon: "trophy-outline", color: "leagues" },
  { href: "/players", title: "Players", detail: "Discover basketball players", icon: "person-outline", color: "players" },
  { href: "/hoopgroups", title: "HoopGroups", detail: "Discover independent basketball communities", icon: "people-outline", color: "button" },
  { href: "/fan-live", title: "Game Schedule", detail: "Upcoming fixtures and chat", icon: "radio-outline", color: "button" },
  { href: "/feed", title: "HoopFeed", detail: "Community, comments and Reels", icon: "basketball-outline", color: "button" },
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
  const eligibleLinks = visibleLinks.filter(item => !grouped || !account || item.href !== "/players" || canBrowsePlayers(role));
  const sections = grouped ? [{title:"Basketball directories",items:eligibleLinks.filter(item=>!["/hoopgroups","/fan-live","/feed"].includes(item.href))},{title:"Community & games",items:eligibleLinks.filter(item=>["/hoopgroups","/fan-live","/feed"].includes(item.href))}] : [{title:"",items:eligibleLinks}];
  const gridStyle = compact ? { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8 } : { gap: theme.spacing.sm };
  return <View style={{gap:18,direction:nativeDirection(language)}}>
    {grouped && account ? <HoopWorld /> : null}
    {priority.length && !hideCoreDirectories ? <Text accessibilityRole="header" style={{ width: "100%", color: theme.muted, fontSize: 12, fontWeight: "700" }}>{ft("Suggested for your role")}</Text> : null}
    {sections.filter(section => section.items.length > 0).map(section=><View key={section.title || "all"} style={{gap:8}}>{section.title?<Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:theme.type.ui.fontFamily,fontSize:19,fontWeight:"700",letterSpacing:-.4}}>{ft(section.title)}</Text>:null}<View style={gridStyle}>
    {section.items.map((item) =>
      <CourtCardPress key={item.href} accessibilityRole="link" accessibilityLabel={ft(item.title)}
        testID={`directory-${item.title.toLowerCase()}`} onPress={() => router.push(item.href)}
        style={({ pressed }) => ({
          flexDirection: compact ? "column" : "row", alignItems: compact ? "stretch" : "center",
          ...(compact ? { width: "48%" as const, flexGrow: 1, minWidth:0, minHeight: 96, paddingHorizontal: 10, paddingVertical: 9, gap: 6 }
            : { minHeight: 70, padding: theme.spacing.md, gap: theme.spacing.md }),
          borderRadius: theme.radius.card,
          borderWidth: 1, borderColor: pressed ? theme.accent : theme.border,
          backgroundColor: pressed ? theme.accentSurface : theme.surface,
        })}>
        <View style={{width:compact?38:42,height:compact?38:42,borderRadius:12,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center"}}><ArenaIcon name={directoryGlyphs[item.href]??"search"} size={compact?24:24} color={item.href==="/womens"&&compact?theme.brand.women:theme.accent}/></View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text numberOfLines={compact ? 2 : undefined} style={{ color: theme.foreground, fontSize: compact ? 15 : undefined,
            fontWeight: compact ? "700" : undefined, ...(!compact ? theme.type.section : {}) }}>{ft(item.title)}</Text>
          {!compact || priority.includes(item.href) ? <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>{ft(item.detail)}</Text> : null}
        </View>
        {!compact ? <Ionicons name={nativeDirection(language)==="rtl"?"chevron-back":"chevron-forward"} size={17} color={theme.muted} /> : null}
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
          borderRadius: theme.radius.control, borderCurve: "continuous" as const, borderWidth: 1, borderColor: theme.border,
          backgroundColor: pressed ? theme.accentSurface : theme.surface,
        })}>
        <View style={{width:compact?34:42,height:compact?34:42,borderRadius:10,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center"}}><Ionicons name={item.icon} size={compact ? 20 : 23} color={theme.accent} /></View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text numberOfLines={compact ? 2 : undefined} style={{ color: theme.foreground, fontSize: compact ? 14 : undefined, fontWeight: compact ? "700" : undefined, ...(!compact ? theme.type.section : {}) }}>{ft(item.title)}</Text>
          {!compact ? <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>{ft(item.detail)}</Text> : null}
        </View>
        {!compact ? <Ionicons name={nativeDirection(language)==="rtl"?"chevron-back":"chevron-forward"} size={17} color={theme.foreground} /> : null}
      </CourtCardPress>)}</View></View> : null}
  </View>;
}

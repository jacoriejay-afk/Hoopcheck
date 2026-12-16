import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { formatNativeNumber } from "../src/native/languageFormat";
import { countryFlag } from "../src/countryFlag";
import { directoryCountryLabel } from "../../../lib/mobile-copy/directory-discovery-copy";
import { teamDetailText } from "../../../lib/mobile-copy/team-detail-copy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { EntityArtwork } from "./EntityArtwork";
import { NativeWatchButton } from "./NativeWatchButton";
import { ShareSheet } from "./ShareSheet";
import { correctionRecordFromPath } from "../src/native/dataCorrection";
import { BrandHeading } from "./BrandHeading";
import { AppText as Text } from "./AppText";
import { COURT_ART } from "./ReferenceCourt";

export const teamTabs = ["Overview", "Reviews", "Stats", "Roster"] as const;
export type TeamReferenceTab = (typeof teamTabs)[number];

export function TeamReferenceHero({ team, women = false }: {
  team: { id: string; name: string; country: string | null; city: string | null; league_name: string | null; logo_url?: string | null; logo_bg?: string | null };
  women?: boolean;
}) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const t = (value: string) => nativeFeatureText(language, value);
  const direction=nativeDirection(language);
  const {width,fontScale}=useWindowDimensions();
  const stackedActions=width<380||fontScale>1.15;
  const compactIdentity=width<345||fontScale>1.4;
  const country=team.country ? directoryCountryLabel(language,team.country,countryFlag(team.country)) : null;
  const edge=theme.accent;
  return <View testID="team-program-hero" style={{direction,backgroundColor:theme.background,overflow:"hidden",minHeight:232,justifyContent:"flex-end",paddingHorizontal:18,paddingVertical:18,gap:9}}>
    <Image accessible={false} alt="" source={COURT_ART} resizeMode="cover" style={[StyleSheet.absoluteFill,{width:"100%",height:"100%"}]} />
    <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,.69)","rgba(0,0,0,.86)","#050505"]} locations={[0,.49,1]} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" accessible={false} style={{position:"absolute",end:-17,top:0,width:106,height:7,backgroundColor:edge,transform:[{skewX:direction==="rtl"?"33deg":"-33deg"}]}}/>
    <Text style={{color:edge,fontWeight:"800",textTransform:"uppercase",letterSpacing:1,fontSize:11}}>{t(women ? "Women’s basketball" : "Men’s basketball")}</Text>
    <View style={{flexDirection:compactIdentity?"column":"row",alignItems:compactIdentity?"stretch":"center",gap:11}}>
      <EntityArtwork name={team.name} kind={women ? "women" : "teams"} size={69} logoUrl={team.logo_url} logoBg={team.logo_bg} />
      <View style={{flex:compactIdentity?undefined:1,minWidth:0,gap:3}}>
        <BrandHeading accessibilityRole="header" size="hero" tone="#FFFFFF" accessibilityLabel={team.name}>{team.name}</BrandHeading>
        <Text style={{color:"#FFFFFF",fontSize:13}}>{[team.city,country].filter(Boolean).join(", ")||t("Location not listed")}</Text>
      </View>
    </View>
    <View style={{flexDirection:stackedActions?"column":"row",flexWrap:stackedActions?"nowrap":"wrap",alignItems:stackedActions?"stretch":"center",minWidth:0,justifyContent:"space-between",gap:8,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:theme.border,paddingTop:6}}>
      {team.league_name ? <Text style={{color:"#D0D0D0",fontSize:12,flex:stackedActions?undefined:1,flexShrink:1,minWidth:0}}>{team.league_name}</Text>:null}
      <View style={{minWidth:0,maxWidth:"100%",flexShrink:1}}><NativeWatchButton targetType="team" targetId={team.id} prominent /></View>
    </View>
  </View>;
}

export function TeamReferenceActions({ id, name, women = false }: { id: string; name: string; women?: boolean }) {
  const router = useRouter();
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const t = (value: string) => nativeFeatureText(language, value);
  const path = `/${women ? "womens" : "teams"}/${id}`;
  const correction = correctionRecordFromPath(path);
  return <View style={{ gap: 4 }}>
    <Text style={{ color: theme.muted, fontSize: 12 }}>{teamDetailText(language).disclaimer}</Text>
    <ShareSheet title={name} path={path} />
    {process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED === "true" && correction ? <Pressable accessibilityRole="link"
      style={{ minHeight: 44, justifyContent: "center" }}
      onPress={() => router.push({ pathname: "/account/support", params: { correctionKind: correction.kind, correctionId: correction.entityId } })}>
      <Text style={{ color: theme.accentText, fontWeight: "700" }}>{t("Suggest a directory correction")}</Text>
    </Pressable> : null}
  </View>;
}

export function TeamReferenceTabs({ value, onChange, showRoster = true }: { value: TeamReferenceTab; onChange: (tab: TeamReferenceTab) => void; showRoster?: boolean }) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const {width,fontScale}=useWindowDimensions();
  const twoColumns=width<350||fontScale>1.24;
  return <View accessibilityRole="tablist" style={{ direction: nativeDirection(language), flexDirection:"row", flexWrap:twoColumns?"wrap":"nowrap", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border, backgroundColor: "transparent" }}>
    {teamTabs.filter(label => showRoster || label !== "Roster").map(label => <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: value === label }} aria-selected={value===label}
      onPress={() => onChange(label)} style={({ pressed }) => ({
        minHeight:48, flexBasis:twoColumns?"50%":0,flexGrow:twoColumns?0:1,minWidth:0,paddingHorizontal:7,paddingVertical:6, alignItems: "center", justifyContent: "center",
        borderBottomWidth: 2, borderBottomColor: value === label ? theme.button : "transparent", backgroundColor:pressed?theme.accentSurface:"transparent",
      })}>
      <Text style={{ fontSize: 13, color: value === label ? theme.accentText : theme.muted, fontWeight: value === label ? "800" : "600", textAlign: "center" }}>{nativeFeatureText(language, label)}</Text>
    </Pressable>)}
  </View>;
}

export function TeamReviewStars({ rating }: { rating: number | null }) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const copy = teamDetailText(language);
  if (rating == null || !Number.isFinite(rating) || rating < 0 || rating > 5) return <Text style={{ color: theme.muted, fontSize: 13 }}>{copy.missingRating}</Text>;
  const displayRating = formatNativeNumber(language, rating, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return <View accessible accessibilityLabel={copy.stars(displayRating, formatNativeNumber(language, 5))} style={{ direction: nativeDirection(language), flexDirection: "row", gap: 3, alignItems: "center" }}>
    {[1, 2, 3, 4, 5].map(step => <Ionicons accessible={false} key={step} name={rating >= step ? "star" : rating >= step - .5 ? "star-half" : "star-outline"} size={14} color={theme.accentText} />)}
    <Text style={{ color: theme.foreground, marginStart: 4, fontWeight: "800" }}>{displayRating}</Text>
  </View>;
}

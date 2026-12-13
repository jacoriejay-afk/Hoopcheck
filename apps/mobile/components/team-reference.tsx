import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { EntityArtwork } from "./EntityArtwork";
import { NativeWatchButton } from "./NativeWatchButton";
import { ShareSheet } from "./ShareSheet";
import { correctionRecordFromPath } from "../src/native/dataCorrection";
import { COURT_ART, referenceHeading } from "./ReferenceCourt";

export const teamTabs = ["Overview", "Reviews", "Stats", "Roster"] as const;
export type TeamReferenceTab = (typeof teamTabs)[number];

export function TeamReferenceHero({ team, women = false }: {
  team: { id: string; name: string; country: string | null; city: string | null; league_name: string | null; logo_url?: string | null; logo_bg?: string | null };
  women?: boolean;
}) {
  const { language } = useNativeLanguage();
  const t = (value: string) => nativeFeatureText(language, value);
  return <View style={{ backgroundColor: "#0A0A0C", overflow: "hidden", minHeight: 188, justifyContent: "flex-end", padding: 14, gap: 10 }}>
    <Image accessible={false} source={COURT_ART} resizeMode="cover" style={StyleSheet.absoluteFill} />
    <LinearGradient pointerEvents="none" colors={["rgba(6,6,8,.38)", "rgba(6,6,8,.82)", "#080809"]} locations={[0, .46, 1]} style={StyleSheet.absoluteFill} />
    <View style={{ gap: 8, direction: nativeDirection(language) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
        <EntityArtwork name={team.name} kind={women ? "women" : "teams"} size={66} logoUrl={team.logo_url} logoBg={team.logo_bg} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text accessibilityRole="header" style={[referenceHeading("#FFF", 25), { textTransform: "none" }]}>{team.name}</Text>
          <Text style={{ color: "#FFF", fontSize: 13 }}>{[team.city, team.country].filter(Boolean).join(", ") || t("Location not listed")}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ color: "#EFF0F2", fontSize: 12, flexShrink: 1 }}>{[team.league_name, t(women ? "Women’s basketball" : "Men’s basketball")].filter(Boolean).join(" · ")}</Text>
        <NativeWatchButton targetType="team" targetId={team.id} prominent />
      </View>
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
    <Text style={{ color: theme.muted, fontSize: 12 }}>Directory record · Details may change</Text>
    <ShareSheet title={name} path={path} />
    {process.env.EXPO_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED === "true" && correction ? <Pressable accessibilityRole="link"
      style={{ minHeight: 44, justifyContent: "center" }}
      onPress={() => router.push({ pathname: "/account/support", params: { correctionKind: correction.kind, correctionId: correction.entityId } })}>
      <Text style={{ color: theme.accentText, fontWeight: "700" }}>{t("Suggest a directory correction")}</Text>
    </Pressable> : null}
  </View>;
}

export function TeamReferenceTabs({ value, onChange }: { value: TeamReferenceTab; onChange: (tab: TeamReferenceTab) => void }) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  return <View accessibilityRole="tablist" style={{ direction: nativeDirection(language), flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border, backgroundColor: theme.surface }}>
    {teamTabs.map(label => <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: value === label }}
      onPress={() => onChange(label)} style={({ pressed }) => ({
        minHeight: 48, flex: 1, paddingHorizontal: 4, paddingVertical: 6, alignItems: "center", justifyContent: "center",
        borderBottomWidth: 3, borderBottomColor: value === label ? theme.button : "transparent", opacity: pressed ? .66 : 1,
      })}>
      <Text style={{ fontSize: 13, color: value === label ? theme.foreground : theme.muted, fontWeight: value === label ? "800" : "600", textAlign: "center" }}>{nativeFeatureText(language, label)}</Text>
    </Pressable>)}
  </View>;
}

export function TeamReviewStars({ rating }: { rating: number | null }) {
  const theme = useEntryTheme();
  if (rating == null || !Number.isFinite(rating) || rating < 0 || rating > 5) return <Text style={{ color: theme.muted, fontSize: 13 }}>Rating not listed</Text>;
  return <View accessible accessibilityLabel={`${rating} out of 5 stars`} style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
    {[1, 2, 3, 4, 5].map(step => <Ionicons accessible={false} key={step} name={rating >= step ? "star" : rating >= step - .5 ? "star-half" : "star-outline"} size={14} color={theme.accentText} />)}
    <Text style={{ color: theme.foreground, marginStart: 4, fontWeight: "800" }}>{rating.toFixed(1)}</Text>
  </View>;
}

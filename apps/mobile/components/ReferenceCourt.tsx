import { BrandHeading } from "./BrandHeading";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Image, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { useNativeAccount } from "../src/native/useNativeAccount";

// Metro bundles the existing HoopCheck artwork rather than embedding the reference screenshot.
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const COURT_ART = require("../assets/courtside-arena.webp");

const categories = [
  { title: "Teams", detail: "Find and review professional teams", href: "/teams", icon: "shield-outline", accent: "orange" },
  { title: "Coaches", detail: "Check coaching reputations", href: "/coaches", icon: "school-outline", accent: "ink" },
  { title: "Leagues", detail: "Explore leagues worldwide", href: "/leagues", icon: "trophy", accent: "orange" },
  { title: "Men’s basketball", detail: "Men’s teams and leagues", href: "/teams", icon: "basketball", accent: "ink" },
  { title: "Women’s basketball", detail: "Women’s teams and leagues", href: "/womens", icon: "basketball", accent: "pink" },
  { title: "Players", detail: "Find players by username", href: "/players", icon: "person-circle-outline", accent: "ink" },
  { title: "Reviews", detail: "Find a team’s approved reviews", href: "/teams", icon: "star", accent: "ink" },
  { title: "Alerts", detail: "Stay updated on your interests", href: "/notifications", icon: "notifications", accent: "orange" },
] as const;
const swatch = { orange: "#D94608", ink: "#131418", pink: "#C52666" };

export function ReferenceCategories({ grid = false, publicOnly = false }: { grid?: boolean; publicOnly?: boolean }) {
  const theme = useEntryTheme();
  const router = useRouter();
  const { language } = useNativeLanguage();
  const { account } = useNativeAccount();
  const { width, fontScale } = useWindowDimensions();
  const direction = nativeDirection(language);
  const gridColumns = grid && width >= 350 && fontScale < 1.3;
  const copy = (value: string) => nativeFeatureText(language, value);
  const items = categories.filter(item => !(grid && (item.title === "Alerts" || item.title === "Reviews" || item.title === "Men’s basketball")) &&
    !(publicOnly && item.href === "/notifications") && (item.href !== "/players" || !account || canBrowsePlayers(account.user.accountType)));
  return <View style={{ direction, flexDirection: gridColumns ? "row" : "column", flexWrap: gridColumns ? "wrap" : "nowrap", gap: grid ? 5 : 8 }}>
    {items.map(item => {
      const color = swatch[item.accent];
      const title = grid && item.title === "Teams" ? "Men’s teams" : item.title;
      return <Pressable key={item.title} accessibilityRole="link" accessibilityLabel={copy(title)} accessibilityHint={copy(item.detail)}
        testID={`directory-${item.title.toLowerCase()}`} onPress={() => router.push(item.title === "Reviews" ? { pathname: "/teams", params: { view: "reviews" } } : item.href)}
        style={({ pressed }) => [styles.tile, {
          width: gridColumns ? "48.5%" : "100%", minHeight: grid ? 66 : 61,
          borderColor: theme.dark ? theme.border : "#E6E7E8", backgroundColor: pressed ? theme.accentSurface : grid ? "transparent" : theme.surface,
          ...(grid ? { borderLeftWidth: 0, borderRightWidth: 0, borderTopWidth: 0, borderRadius: 0 } : {}),
          borderStartWidth: grid ? 0 : 4, borderStartColor: grid ? (theme.dark ? theme.border : "#E6E7E8") : color,
          alignItems: "center", flexDirection: "row",
        }]}>
        <View style={[styles.categoryIcon, { backgroundColor: color, width: grid ? 32 : 42, height: grid ? 32 : 42 }]}>
          <Ionicons accessible={false} name={item.icon} color="#FFF" size={grid ? 19 : 23} />
        </View>
        <View style={{ flex: 1, flexDirection: gridColumns ? "row" : "column", alignItems: gridColumns ? "center" : undefined, gap: 3 }}>
          <View style={{ flex: gridColumns ? 1 : undefined, minWidth: 0 }}>
            <BrandHeading size="label">{copy(title)}</BrandHeading>
            <Text style={{ color: theme.muted, fontSize: 11, lineHeight: 15 }}>{copy(item.detail)}</Text>
          </View>
          {gridColumns ? <Ionicons accessible={false} name={direction === "rtl" ? "chevron-back" : "chevron-forward"} size={15} color={theme.foreground} /> : null}
        </View>
        {!gridColumns ? <Ionicons accessible={false} name={direction === "rtl" ? "chevron-back" : "chevron-forward"} size={17} color={theme.foreground} /> : null}
      </Pressable>;
    })}
  </View>;
}

export function referenceHeading(color: string, fontSize = 25) {
  return { color, fontSize, lineHeight: Math.ceil(fontSize * 1.12), fontFamily: "HoopCheckDisplay", textTransform: "uppercase" as const };
}

export function ReferenceHero() {
  const router = useRouter();
  const { language } = useNativeLanguage();
  const direction = nativeDirection(language);
  const copy = (value: string) => nativeFeatureText(language, value);
  const { width } = useWindowDimensions();
  return <View style={styles.hero}>
    <View accessible={false} pointerEvents="none" style={[styles.artCrop, direction === "rtl" ? { left: 0, right: undefined, transform: [{ scaleX: -1 }] } : null]}>
      <Image source={COURT_ART} resizeMode="stretch" style={styles.ballArt} />
    </View>
    <LinearGradient pointerEvents="none" colors={["#0B0B0D", "#0B0B0D", "rgba(11,11,13,.72)", "rgba(11,11,13,.12)"]}
      locations={[0, .51, .67, 1]} start={direction === "rtl" ? { x: 1, y: 0 } : { x: 0, y: 0 }}
      end={direction === "rtl" ? { x: 0, y: 0 } : { x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" style={[styles.corner, direction === "rtl" && { left: undefined, right: -36 }]} />
    <View style={{ direction, alignItems: "flex-start", gap: 8, padding: 19, paddingVertical: 22 }}>
      <BrandHeading accessibilityRole="header" size="hero" tone="#FFF" style={{ maxWidth: 400, width: "84%", textAlign: "auto", ...(width < 360 ? {fontSize: 26, lineHeight: 32} : {}) }}>
        {copy("Know who you’re signing with.")}
      </BrandHeading>
      <Text style={{ color: "#F5F5F5", fontSize: 13, lineHeight: 18, width: "74%", maxWidth: 320 }}>
        {copy("Real ratings. Real feedback. Global basketball.")}
      </Text>
      <Pressable accessibilityRole="link" accessibilityLabel={copy("Explore directory")} testID="reference-explore-directory" onPress={() => router.push("/search")}
        style={({ pressed }) => [styles.heroButton, { opacity: pressed ? .78 : 1 }]}>
        <BrandHeading size="label" tone="#101012">{copy("Explore directory")}</BrandHeading>
        <Ionicons accessible={false} name={direction === "rtl" ? "arrow-back" : "arrow-forward"} size={17} color="#101012" />
      </Pressable>
    </View>
  </View>;
}

export function ReferenceSearchField({ value, onChange, onSubmit, onFocus, onBlur }: {
  value: string; onChange: (value: string) => void; onSubmit: () => void; onFocus?: () => void; onBlur?: () => void;
}) {
  const theme = useEntryTheme();
  const { language } = useNativeLanguage();
  const label = language === "en" ? "Search basketball directory" : nativeFeatureText(language, "Search basketball directory");
  return <View style={[styles.search, { direction: nativeDirection(language), backgroundColor: theme.input, borderColor: theme.dark ? theme.border : "#E2E3E5" }]}>
    <Ionicons accessible={false} name="search-outline" size={17} color={theme.muted} />
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} onFocus={onFocus} onBlur={onBlur}
      placeholder={nativeFeatureText(language, "Search teams, coaches, leagues…")} placeholderTextColor={theme.muted}
      returnKeyType="search" onSubmitEditing={onSubmit} autoCapitalize="none" autoCorrect={false} maxLength={100}
      style={{ color: theme.foreground, fontSize: 14, flex: 1, minWidth: 0, paddingVertical: 8, minHeight: 44, textAlign: "auto" }} />
    <Pressable accessibilityRole="button" accessibilityLabel={nativeFeatureText(language, "Search")} onPress={onSubmit}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: theme.button, opacity: pressed ? .75 : 1 })}>
      <Ionicons accessible={false} name="search" size={18} color="#111" />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  hero: { backgroundColor: "#0B0B0D", overflow: "hidden", minHeight: 198, justifyContent: "center" },
  artCrop: { position: "absolute", right: 0, top: 0, bottom: 0, width: "49%", overflow: "hidden" },
  ballArt: { position: "absolute", left: "-9%", width: "490%", height: "220%", bottom: "-15%" },
  corner: { position: "absolute", bottom: -15, left: -36, height: 32, width: 114, transform: [{ skewX: "-52deg" }], backgroundColor: "#FF5A1F" },
  heroButton: { maxWidth: "92%", minHeight: 44, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#FF641F" },
  tile: { borderRadius: 8, borderWidth: 1, padding: 9, gap: 7, flexGrow: 0 },
  categoryIcon: { alignItems: "center", justifyContent: "center", borderRadius: 11 },
  search: { minHeight: 44, borderWidth: 1, borderRadius: 7, paddingStart: 10, gap: 8, flexDirection: "row", alignItems: "center", overflow: "hidden" },
});

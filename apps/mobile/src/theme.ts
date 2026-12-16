import { useSyncExternalStore } from "react";
import { getThemePreference, getServerThemePreference, getGlassPreference, getServerGlassPreference, subscribeThemePreference, themeIsDark } from "./native/themePreference";
import type { GlassPreference } from "./native/glassPreference";
import { Platform, StyleSheet, useColorScheme } from "react-native";

// Mobile editorial tokens. Website tokens are intentionally independent.
export const tokens = {
  brand: { black: "#000000", offWhite: "#FFFFFF", orange: "#FF5A1F", women: "#FF5A1F" },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  touch: { standard: 44, prominent: 48 },
  loading: { compactOrbit: 34, orbit: 44, compactHeight: 48, height: 96, trackWidth: 88, trackHeight: 3, trackThumb: 30, skeletonRadius: 8 },
  glass: { navigationRadius: 24, blurIntensity: 55, backdropIntensity: 24, borderWidth: 1, shadowOffset: 7, shadowRadius: 10, elevation: 8 },
  radius: { control: 3, card: 0, hero: 0, pill: 999 },
  rule: StyleSheet.hairlineWidth,
  // components/TeamLogo.tsx; directory crest artwork is theme-independent.
  // TeamProfileHero.tsx: solid first gradient stop for native authored hero art.
  entityHero: { background: "#080808", ink: "#FFFFFF", muted: "#CFCFCF" },
  crest: { panel: "#1A1A1A", border: "#2D2D2D", ink: "#F7F7F5", palette: ["#8A2A0D", "#8C1B53", "#173C86", "#176C3D", "#4C2A90", "#7B5900"] },
  // Build 9 Premium Courtside 2.0: shared native presentation primitives.
  // Opt-in tokens; existing screens retain their current styles until reviewed.
  courtside: {
    navigation: { height: 60, radius: 24, iconSize: 24, touchTarget: 44, tabHeight: 52, safeBottom: 9, indicatorHeight: 2, horizontalInset: 9, tabPadding: 5, tabGap: 2 },
    card: { radius: 12, compactPadding: 12, featuredPadding: 16 },
    hero: { radius: 14, minHeight: 92 },
    sectionGap: 20,
    court: { background: "#0D1930", end: "#382024", ink: "#FFFFFF", muted: "#E3EAF1", line: "rgba(255,255,255,0.18)", orange: "#FF9855" },
    typography: { score: 32, hero: 30, eyebrow: 11 },
  },
  // QR codes require a fixed light optical background in either theme.
  qrSurface: "#FFFFFF",
  roles: { women: "#FF5A1F", coaches: "#FF5A1F", leagues: "#FF5A1F", players: "#FF5A1F", alerts: "#FF5A1F" },
  type: {
    brandHeading: { hero: 38, page: 31, section: 23, label: 15, navigation: 21 },
    ui: { fontFamily: Platform.select({ ios: "System", android: "sans-serif", default: "system-ui" }) || "System" },
    display: { fontFamily: "HoopCheckDisplay", fontSize: 38, fontWeight: "400" as const, letterSpacing: -.25, lineHeight: 44 },
    title: { fontFamily: Platform.select({ ios: "System", android: "sans-serif", default: "system-ui" }) || "System", fontSize: 27, lineHeight: 33, fontWeight: "700" as const, letterSpacing: -.7 },
    section: { fontSize: 17, fontWeight: "700" as const, lineHeight: 23, letterSpacing: -.25 },
    body: { fontSize: 15, lineHeight: 22 },
    caption: { fontSize: 12, lineHeight: 18 },
    metadata: { fontSize: 13, lineHeight: 18 },
    button: { fontSize: 15, lineHeight: 20, fontWeight: "700" as const, letterSpacing: -.1 },
    navigationTitle: { fontSize: 24, lineHeight: 30, fontFamily: "HoopCheckDisplay" },
    navigationLabel: { fontSize: 11, lineHeight: 15, letterSpacing: .1 },
    sheetTitle: { fontSize: 23, lineHeight: 29, fontWeight: "800" as const },
    numbers: { fontVariant: ["tabular-nums"] as ("tabular-nums")[] },
    fontFamily: Platform.select({ ios: "System", android: "sans-serif", default: "system-ui" }),
  },
};
export function getEntryTheme(dark: boolean, midnight = false, material: GlassPreference = "system") {
  midnight = dark && midnight;
  return {
    ...tokens, dark, midnight,
    glass: {
      ...tokens.glass,
      material,
      blurIntensity: material === "clear" ? 30 : material === "tinted" ? 70 : tokens.glass.blurIntensity,
      backdropIntensity: material === "clear" ? 16 : material === "tinted" ? 35 : tokens.glass.backdropIntensity,
    },
    background: midnight ? "#000000" : dark ? "#050505" : "#0B0B0B",
    surface: midnight ? "#101010" : dark ? "#131313" : "#181818",
    elevatedSurface: dark ? "#1A1A1A" : "#212121",
    foreground: "#FFFFFF",
    muted: dark ? "#BDBDBD" : "#D0D0D0",
    border: dark ? "#454545" : "#505050",
    input: dark ? "#101010" : "#151515",
    accent: tokens.brand.orange,
    accentSoft: tokens.brand.orange,
    accentText: tokens.brand.orange,
    glassBrandTint: "rgba(255,90,31,0.18)",
    glassTint: "rgba(10,10,10,0.68)",
    accentSurface: "#2B170E",
    chip: "#222222",
    onChip: "#F4F4F4",
    button: tokens.brand.orange, onButton: "#111111", cardRadius: tokens.radius.card,
    error: "#FFD7D7",
    success: "#F4F4F4",
    successSurface: "#222222",
    errorSurface: "#301916",
    glassFill: dark ? "rgba(12,12,12,0.88)" : "rgba(25,25,25,0.88)",
    glassBorder: "rgba(255,255,255,0.22)",
    navigationShadow: { shadowColor: "#000000", shadowOffset: { width: 0, height: tokens.glass.shadowOffset }, shadowRadius: tokens.glass.shadowRadius, shadowOpacity: dark ? .20 : .09, elevation: tokens.glass.elevation },
    shadow: { shadowColor: "#000000", shadowOffset: { width: 0, height: 12 }, shadowRadius: 32, shadowOpacity: dark ? .32 : .12, elevation: 8 },
  };
}
const themes = {
  system: [getEntryTheme(false), getEntryTheme(true), getEntryTheme(true, true)],
  clear: [getEntryTheme(false, false, "clear"), getEntryTheme(true, false, "clear"), getEntryTheme(true, true, "clear")],
  tinted: [getEntryTheme(false, false, "tinted"), getEntryTheme(true, false, "tinted"), getEntryTheme(true, true, "tinted")],
  solid: [getEntryTheme(false, false, "solid"), getEntryTheme(true, false, "solid"), getEntryTheme(true, true, "solid")],
};

export function useEntryTheme() {
  const preference = useSyncExternalStore(subscribeThemePreference, getThemePreference, getServerThemePreference);
  const glass = useSyncExternalStore(subscribeThemePreference, getGlassPreference, getServerGlassPreference);
  const dark = themeIsDark(preference, useColorScheme());
  return themes[glass][preference === "midnight" ? 2 : dark ? 1 : 0];
}
export type EntryTheme = ReturnType<typeof getEntryTheme>;

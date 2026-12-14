import { useSyncExternalStore } from "react";
import { getThemePreference, getServerThemePreference, getGlassPreference, getServerGlassPreference, subscribeThemePreference, themeIsDark } from "./native/themePreference";
import type { GlassPreference } from "./native/glassPreference";
import { Platform, useColorScheme } from "react-native";

// Canonical source: app/hoopcheck-theme-tokens.css and app/styles/liquid-glass.css.
export const tokens = {
  brand: { black: "#0A0A0A", offWhite: "#F7F7F5", orange: "#FF5A1F", women: "#E84393" },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  touch: { standard: 44, prominent: 48 },
  loading: { compactOrbit: 34, orbit: 44, compactHeight: 48, height: 96, trackWidth: 88, trackHeight: 3, trackThumb: 30, skeletonRadius: 8 },
  glass: { navigationRadius: 24, blurIntensity: 55, backdropIntensity: 24, borderWidth: 1, shadowOffset: 7, shadowRadius: 10, elevation: 8 },
  // Decision 18 (owner, Dec 10 2026): canonical card radius is 16px on web, iOS and Android;
  // the native scale now matches the web rungs (control 12 / card 16 / hero 20).
  radius: { control: 12, card: 16, hero: 20, pill: 999 },
  // components/TeamLogo.tsx; directory crest artwork is theme-independent.
  // TeamProfileHero.tsx: solid first gradient stop for native authored hero art.
  entityHero: { background: "#111827", ink: "#FFFFFF", muted: "#E5E7EB" },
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
  roles: { women: "#E84393", coaches: "#2456C8", leagues: "#1E9E50", players: "#6C3FD4", alerts: "#F5B800" },
  type: {
    brandHeading: { hero: 31, page: 29, section: 21, label: 16, navigation: 21 },
    ui: { fontFamily: Platform.select({ ios: "System", android: "sans-serif", default: "system-ui" }) || "System" },
    display: { fontFamily: "HoopCheckDisplay", fontSize: 36, fontWeight: "400" as const, letterSpacing: -.8, lineHeight: 38 },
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
    background: midnight ? "#000000" : dark ? tokens.brand.black : "#F4F4F1",
    surface: midnight ? "#111111" : dark ? "#171717" : "#FFFFFF",
    elevatedSurface: midnight ? "#1B1B1B" : dark ? "#1B1B1B" : "#FFFFFF",
    foreground: midnight ? "#FFFFFF" : dark ? tokens.brand.offWhite : "#171717",
    muted: midnight ? "#BDBDBD" : dark ? "#BDBDBD" : "#535353",
    border: midnight ? "#373737" : dark ? "#414141" : "#D2D2CC",
    input: midnight ? "#151515" : dark ? "#141414" : "#FFFFFF",
    accent: midnight ? "#FF9A63" : tokens.brand.orange,
    // accentSoft is the ONE canonical soft orange (formerly the midnight-only accent);
    // accentText mirrors web --hc-accent-text (#B83E14 on light).
    accentSoft: "#FF9A63",
    accentText: midnight ? "#FF9A63" : dark ? tokens.brand.orange : "#B83E14",
    glassBrandTint: dark ? "rgba(255,90,31,0.27)" : "rgba(255,118,57,0.20)",
    glassTint: midnight ? "rgba(10,10,10,0.6)" : dark ? "rgba(23,23,23,0.6)" : "rgba(247,247,245,0.6)",
    accentSurface: midnight ? "#321D14" : dark ? "#321D14" : "#FFEEE3",
    chip: midnight ? "#242424" : dark ? "#242424" : "#EFEFEA",
    onChip: midnight ? "#F0F0F0" : dark ? "#F7F7F5" : "#3A3A3A",
    button: tokens.brand.orange, onButton: "#111111", cardRadius: tokens.radius.card,
    error: dark ? "#FFD7D7" : "#9B2532",
    success: dark ? "#86E3B2" : "#176B46",
    successSurface: dark ? "#193328" : "#DDF7E8",
    errorSurface: dark ? "#351616" : "#FDEBED",
    glassFill: midnight ? "rgba(15,15,15,0.88)" : dark ? "rgba(23,23,23,0.88)" : "rgba(255,255,255,0.64)",
    glassBorder: midnight ? "rgba(255,255,255,0.24)" : dark ? "rgba(255,255,255,0.24)" : "rgba(255,255,255,0.94)",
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

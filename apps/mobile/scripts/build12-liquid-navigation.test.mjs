import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("native glass navigation is clear without opaque overlays; content remains solid", () => {
  const glass = read("../components/GlassSurface.tsx");
  assert.match(glass, /navigation = false/);
  assert.match(glass, /backgroundColor: opaque \? fill : "transparent"/);
  assert.match(glass, /glassEffectStyle=\{material === "tinted" \? "regular" : "clear"\}/);
  assert.doesNotMatch(glass, /LinearGradient/);
  assert.match(glass, /borderRadius: navigation \? theme\.glass\.navigationRadius : theme\.radius\.card/);
  assert.match(glass, /glassMaterial\(material, Platform\.OS !== "ios" \|\| reduceTransparency, navigation && !solid\)/);
  assert.match(glass, /isGlassEffectAPIAvailable\(\) && isLiquidGlassAvailable\(\)/);
  assert.match(glass, /<BlurView pointerEvents="none" accessible=\{false\}/);
});

test("bottom navigation uses a legible surface, customizable iOS glass and reduced transparency fallback", () => {
  const tabs = read("../components/TabBar.tsx");
  assert.match(tabs, /backgroundColor: nativeGlass \? "transparent" : translucent \? theme\.glassFill : theme\.surface/);
  assert.match(tabs, /glassEffectStyle=\{policy\.style\}/);
  assert.match(tabs, /colorScheme=\{theme\.dark \? "dark" : "light"\}/);
  assert.doesNotMatch(tabs, /LinearGradient/);
  assert.match(tabs, /AccessibilityInfo\.isReduceTransparencyEnabled\(\)/);
  assert.match(tabs, /glassMaterial\(theme\.glass\.material, Platform\.OS !== "ios" \|\| reduceTransparency\)/);
  assert.match(tabs, /position: "absolute" as const, left: 0, right: 0, bottom: 0/);
  assert.match(tabs, /marginBottom: Math\.max\(theme\.courtside\.navigation\.safeBottom, insets\.bottom\)/);
  assert.match(tabs, /<GestureDetector gesture=\{slide\} touchAction="pan-y"><View accessibilityRole="tablist"/);
});

test("Home safe-area header preserves glass controls without overlapping scrolling content", () => {
  const home = read("../app/dashboard.tsx");
  assert.match(home, /<GlassSurface navigation style=/);
  assert.match(home, /pinnedHeader: \{ flexShrink: 0/);
  assert.match(home, /scrollViewport: \{ flex: 1 \}/);
  assert.match(home, /scroll: \{ flexGrow: 1, paddingBottom: 100/);
  assert.doesNotMatch(home, /pinnedHeader: \{[^\n]*position: "absolute"/);
  assert.doesNotMatch(home, /insets\.top/);
  assert.match(home, /style=\{styles\.scrollViewport\} contentContainerStyle=\{styles\.scroll\}/);
  assert.doesNotMatch(home, /rgba\(255,135,67,\.65\)/);
  assert.doesNotMatch(home, /rgba\(255,255,255,\.75\)/);
  assert.match(home, /<SafeAreaView edges=\{\["top", "left", "right", "bottom"\]\}/);
  assert.match(home, /width < 300 \? <BrandLogo compact \/> : <BrandLogo markFirst \/>/);
  assert.match(home, /accessibilityLabel="Open account menu"/);
  assert.match(home, /item.label==="HoopChat"\) router\.push\(\{pathname:"\/notifications",params:\{tab:"chat"\}\}\)/);
  const account = read("../app/account.tsx");
  assert.match(account, /title="HoopChat"[^\n]*params:\{tab:"chat"\}/);
});

test("HoopCheck navigation uses recognizable Home and Search glyphs with consistent authored icon sizing", () => {
  const tabs = read("../components/TabBar.tsx");
  assert.match(tabs, /import \{ Ionicons \} from "@expo\/vector-icons"/);
  assert.match(tabs, /tab\.icon === "home" \? <Ionicons name=\{selected \? "home" : "home-outline"\}/);
  assert.match(tabs, /tab\.icon === "search" \? <Ionicons name=\{selected \? "search" : "search-outline"\}/);
  assert.match(tabs, /<ArenaIcon name=\{tab\.icon\} size=\{theme\.courtside\.navigation\.iconSize\}/);
  assert.match(tabs, /const nativeGlass = translucent && isGlassEffectAPIAvailable\(\) && isLiquidGlassAvailable\(\)/);
  assert.match(tabs, /observeReducedTransparency\(/);
  assert.match(read("../components/GlassSurface.tsx"), /observeReducedTransparency\(/);
});


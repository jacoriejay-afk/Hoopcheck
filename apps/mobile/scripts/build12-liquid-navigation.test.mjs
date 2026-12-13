import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("native glass navigation is clear without opaque overlays; content remains solid", () => {
  const glass = read("../components/GlassSurface.tsx");
  assert.match(glass, /navigation = false/);
  assert.match(glass, /backgroundColor: opaque \? theme\.surface : branded \?/);
  assert.match(glass, /glassEffectStyle=\{branded \? "regular" : "clear"\}/);
  assert.match(glass, /branded && !opaque \? <View pointerEvents="none"/);
  assert.match(glass, /animateReflection = branded && !opaque && !reduced/);
  assert.match(glass, /borderRadius: navigation \? theme\.glass\.navigationRadius : theme\.radius\.card/);
  assert.match(glass, /const opaque = solid \|\| !navigation \|\| \(Platform\.OS === "ios" && reduceTransparency\)/);
  assert.match(glass, /isGlassEffectAPIAvailable\(\) && isLiquidGlassAvailable\(\)/);
  assert.match(glass, /<BlurView pointerEvents="none" accessible=\{false\}/);
});

test("bottom navigation uses a legible surface, regular iOS glass and reduced transparency fallback", () => {
  const tabs = read("../components/TabBar.tsx");
  const glass = read("../components/GlassSurface.tsx");
  assert.match(tabs, /<GlassSurface navigation branded/);
  assert.match(glass, /glassEffectStyle=\{branded \? "regular" : "clear"\}/);
  assert.doesNotMatch(tabs, /colorScheme=/);
  assert.match(glass, /AccessibilityInfo\.isReduceTransparencyEnabled\(\)/);
  assert.match(glass, /Platform\.OS === "ios" && reduceTransparency/);
  assert.match(tabs, /if \(reduced \|\| previous\.width !== width/);
  assert.match(tabs, /position: "absolute" as const, left: 0, right: 0, bottom: 0/);
  assert.match(tabs, /paddingBottom: insets\.bottom/);
  assert.match(tabs, /<GestureDetector gesture=\{slide\} touchAction="pan-y"><View accessibilityRole="tablist"/);
});

test("Home safe-area header preserves glass controls without overlapping scrolling content", () => {
  const home = read("../app/dashboard.tsx");
  assert.match(home, /<GlassSurface navigation branded/);
  assert.match(home, /pinnedHeader: \{ flexShrink: 0/);
  assert.match(home, /scrollViewport: \{ flex: 1 \}/);
  assert.match(home, /paddingTop: 8, paddingBottom: 24/);
  assert.doesNotMatch(read("../components/TabBar.tsx"), /const floating = \[[^\]]*"\/dashboard"/);
  assert.doesNotMatch(home, /pinnedHeader: \{[^\n]*position: "absolute"/);
  assert.doesNotMatch(home, /insets\.top/);
  assert.match(home, /style=\{styles\.scrollViewport\} contentContainerStyle=\{styles\.scroll\}/);
  assert.doesNotMatch(home, /rgba\(255,135,67,\.65\)/);
  assert.doesNotMatch(home, /rgba\(255,255,255,\.75\)/);
  assert.match(home, /<SafeAreaView edges=\{\["top", "left", "right", "bottom"\]\}/);
  assert.match(home, /width < 410 \? <BrandLogo compact \/> : <BrandLogo \/>/);
  assert.match(home, /accessibilityLabel="Open account menu"/);
  assert.match(home, /item.label==="HoopChat"\) router\.push\(\{pathname:"\/notifications",params:\{tab:"chat"\}\}\)/);
  const account = read("../app/account.tsx");
  assert.match(account, /title="HoopChat"[^\n]*params:\{tab:"chat"\}/);
});

test("HoopCheck navigation uses the official Home mark and consistent authored icon sizing", () => {
  const tabs = read("../components/TabBar.tsx");
  assert.match(tabs, /import \{ BrandMark \} from "\.\/BrandLockup"/);
  assert.match(tabs, /tab\.icon === "home" \? <BrandMark size=\{theme\.courtside\.navigation\.iconSize\}/);
  assert.match(tabs, /<ArenaIcon name=\{tab\.icon\} size=\{theme\.courtside\.navigation\.iconSize\}/);
  assert.match(tabs, /<GlassSurface navigation branded/);
  assert.match(read("../components/GlassSurface.tsx"), /isGlassEffectAPIAvailable\(\) && isLiquidGlassAvailable\(\)/);
  assert.match(read("../components/GlassSurface.tsx"), /observeReducedTransparency\(/);
});


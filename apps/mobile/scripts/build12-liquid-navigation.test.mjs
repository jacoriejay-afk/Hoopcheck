import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mainDockDestinations } from "../src/native/mainDock.ts";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("native glass navigation is clear without opaque overlays; content remains solid", () => {
  const glass = read("../components/GlassSurface.tsx");
  assert.match(glass, /navigation = false/);
  assert.match(glass, /backgroundColor: opaque \? fill : "transparent"/);
  assert.match(glass, /glassEffectStyle=\{material === "tinted"/);
  assert.match(glass, /const chromeLayers = branded && navigation && !solid && material !== "solid"\s*&& \(Platform\.OS !== "ios" \|\| !reduceTransparency\) && \(fixedBackdrop \|\| translucentContent\)/);
  assert.match(glass, /chromeLayers \? <View pointerEvents="none" accessible=\{false\} importantForAccessibility="no-hide-descendants"/);
  assert.match(glass, /const liveBackdrop = chromeCanSample && !opaque && Platform\.OS === "ios"/);
  assert.match(glass, /liveBackdrop && branded && motionKey !== undefined[\s\S]*return reduced \? null : <ChromeReflectionMotion/);
  assert.match(glass, /borderRadius: navigation \? theme\.glass\.navigationRadius : theme\.radius\.card/);
  assert.match(glass, /glassMaterial\(material, Platform\.OS !== "ios" \|\| reduceTransparency, chromeCanSample\)/);
  assert.match(glass, /isGlassEffectAPIAvailable\(\) && isLiquidGlassAvailable\(\)/);
  assert.match(glass, /<BlurView pointerEvents="none" accessible=\{false\}/);
});

test("bottom navigation uses a legible surface, customizable iOS glass and reduced transparency fallback", () => {
  const tabs = read("../components/TabBar.tsx");
  const glass = read("../components/GlassSurface.tsx");
  assert.match(tabs, /<GlassSurface navigation branded/);
  assert.match(glass, /glassEffectStyle=\{material === "tinted"/);
  assert.doesNotMatch(tabs, /colorScheme=/);
  assert.match(glass, /AccessibilityInfo\.isReduceTransparencyEnabled\(\)/);
  assert.match(glass, /Platform\.OS !== "ios" \|\| reduceTransparency/);
  assert.match(tabs, /!reduced\?\{transform/); assert.match(tabs,/const floatingHome=Platform\.OS==="ios"&&\["\/dashboard","\/search","\/account","\/messages","\/feed","\/settings","\/appearance","\/account\/attendance","\/account\/personal-attendance","\/teams","\/leagues","\/womens","\/womens\/leagues","\/coaches","\/players","\/connections"\]\.includes\(path\);/); assert.match(tabs,/floatingHome\?\{position:"absolute" as const/);
  assert.match(tabs, /paddingBottom: insets\.bottom/);
});

test("Home safe-area header preserves glass controls and reserves the measured first-content inset", () => {
  const home = read("../app/dashboard.tsx");
  assert.match(home, /<GlassSurface navigation branded/);
  assert.match(home, /pinnedHeader: \{ position:"absolute",top:0/);
  assert.match(home, /scrollViewport: \{ flex: 1 \}/);
  assert.match(home, /scroll: \{ flexGrow: 1, paddingBottom: 24/);
  assert.doesNotMatch(read("../components/TabBar.tsx"), /const floating = \[[^\]]*"\/dashboard"/);
  assert.match(home, /pointerEvents="none" accessible=\{false\} style=\{\[styles\.statusInset,\{height:insets\.top,backgroundColor:theme\.background\}\]\}/);
  assert.doesNotMatch(home, /(?:pinnedHeader|scrollViewport)[^\n]*paddingTop:[^\n]*insets\.top/);
  assert.match(home, /style=\{styles\.scrollViewport\} contentContainerStyle=\{\[styles\.scroll,\{paddingTop:scrollTop\},Platform\.OS==="ios"\?\{paddingBottom:insets\.bottom\+100\}:null\]\}/);
  assert.doesNotMatch(home, /rgba\(255,135,67,\.65\)/);
  assert.doesNotMatch(home, /rgba\(255,255,255,\.75\)/);
  assert.match(home, /testID="home-account-menu"[^\n]*height-insets\.top-insets\.bottom/);
  assert.match(home, /<SafeAreaView pointerEvents="box-none" edges=\{\["top"\]\} style=\{styles\.pinnedHeader\}/);
  assert.match(home, /<HomeBrandLockup size=\{width<360\?29:width<400\?34:39\} \/>/);
  assert.match(home, /accessibilityLabel="Open account menu"/);
  assert.match(home, /label:"HoopChat",path:"\/messages"/);
  assert.match(home, /else router\.push\(item.path\)/);
  const account = read("../app/account.tsx");
  assert.match(account,/title="HoopChat"[^\n]*router\.push\("\/messages"\)/);
});

test("HoopCheck navigation uses recognizable Home and Search glyphs with consistent authored icon sizing", () => {
  const tabs = read("../components/TabBar.tsx");
  assert.match(tabs, /import \{ Ionicons \} from "@expo\/vector-icons"/); assert.match(tabs,/visibleMainDock\(dockLayout\)\.filter/);
  assert.match(tabs, /<GlassSurface navigation branded/);
  assert.match(read("../components/GlassSurface.tsx"), /isGlassEffectAPIAvailable\(\) && isLiquidGlassAvailable\(\)/);
  assert.match(read("../components/GlassSurface.tsx"), /observeReducedTransparency\(/);
});


test("Appearance shows the current five-item dock without interactive preview controls", () => {
  const preview = read("../components/glass-appearance-picker.tsx");
  assert.deepEqual(mainDockDestinations.map(({id,icon}) => [id,icon]), [
    ["home","home-outline"],["explore","search-outline"],["camera","camera-outline"],
    ["messages","chatbubble-ellipses-outline"],["profile","person-outline"],
  ]);
  const sample = preview.split('<View accessible={false} accessibilityElementsHidden')[1].split('accessibilityRole="radiogroup"')[0];
  assert.match(sample,/mainDockDestinations\.map/);
  assert.match(sample,/importantForAccessibility="no-hide-descendants"/);
  assert.match(sample,/direction: nativeDirection\(language\)/);
  assert.doesNotMatch(sample, /onPress|Pressable|notifications-outline/);
  const dock = read("../components/TabBar.tsx");
  assert.match(dock, /visibleMainDock\(dockLayout\)\.filter\(item=>item\.id!=="camera"\|\|Platform\.OS!=="web"\)/);
});

test("appearance strings cover all supported languages and distinguish Clear from the clear action", async () => {
  const { glassFinishCopy } = await import("../src/native/glassFinishCopy.ts");
  for (const locale of "en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ")) {
    const x = glassFinishCopy(locale);
    for (const option of ["system", "clear", "tinted", "solid"]) {
      assert.ok(x.options[option].title && x.options[option].detail, locale);
      if (locale !== "en") assert.notEqual(x.options[option].detail, glassFinishCopy("en").options[option].detail, locale);
    }
    assert.ok(x.error && x.instruction && x.current && x.transparency, locale);
  }
  assert.equal(glassFinishCopy("ar").options.clear.title, "شفاف");
  assert.equal(glassFinishCopy("he").options.clear.title, "שקוף");
});

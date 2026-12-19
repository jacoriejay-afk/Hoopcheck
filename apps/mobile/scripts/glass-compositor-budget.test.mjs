import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const base = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, base), "utf8");
const glass = read("components/GlassSurface.tsx");

test("only persistent navigation chrome explicitly opts into live background sampling", () => {
  const usages = ["app", "components"].flatMap((dir) => readdirSync(new URL(dir + "/", base), { recursive: true })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => dir + "/" + name));
  const allowed = ["app/dashboard.tsx", "app/index.tsx", "components/FeedReadingHeader.tsx", "components/NativePageHeader.tsx", "components/OrangeIdentityHeader.tsx", "components/TabBar.tsx"];
  const live = usages.filter((path) => /<GlassSurface\b[^>]*\bfixedBackdrop\b/.test(read(path))).sort();
  assert.deepEqual(live, allowed);
  for (const path of live) assert.equal([...read(path).matchAll(/<GlassSurface\b[^>]*\bfixedBackdrop\b/g)].length, path === "components/TabBar.tsx" ? 2 : 1, path);
  assert.match(read("app/feed.tsx"), /timelineFullScreen\?<FeedReadingHeader/);
  assert.match(read("components/FeedReadingHeader.tsx"), /<GlassSurface navigation branded fixedBackdrop clearChrome/);
  assert.match(glass, /fixedBackdrop = false/);
  assert.match(glass, /const chromeCanSample = navigation && fixedBackdrop && !translucentContent && !solid/);
  assert.match(glass, /chromeCanSample && !opaque && Platform.OS === "ios"/);
});

test("welcome is opaque and the settings chrome preview does not sample the live page", () => {
  assert.doesNotMatch(read("components/HomeWelcomeBanner.tsx"), /<GlassSurface/);
  assert.match(glass, /const contentCanBlend = navigation && translucentContent/);
  assert.match(read("components/glass-appearance-picker.tsx"), /<GlassSurface navigation translucentContent/);
  assert.match(glass, /liveBackdrop \? <BlurView/);
  assert.match(glass, /liveBackdrop && branded[^\n]*<ChromeReflection/);
  assert.match(glass, /if \(!chromeCanSample && !contentCanBlend\) return/);
  assert.match(glass, /return reduced \? null : <ChromeReflectionMotion/);
});

test("sheets retain the dismissible scrim without an additional glass compositor", () => {
  const sheet = read("components/Sheet.tsx");
  assert.doesNotMatch(sheet, /BlurView|GlassSurface/);
  assert.match(sheet, /pressBehavior=\{dismissible \? "close" : "none"\}/);
});

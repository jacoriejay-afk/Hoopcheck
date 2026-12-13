import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("native Liquid Glass requires runtime capability and respects Reduce Transparency", () => {
  const glass = read("../components/GlassSurface.tsx");
  const tabs = read("../components/TabBar.tsx");
  assert.match(tabs, /<GlassSurface navigation branded/);
  for (const src of [glass]) {
    assert.match(src, /isGlassEffectAPIAvailable\(\)/);
    assert.match(src, /isLiquidGlassAvailable\(\)/);
    assert.match(src, /isReduceTransparencyEnabled\(\)/);
    assert.match(src, /BlurView/);
  }
  assert.match(glass, /glassMaterial\(material, Platform\.OS !== "ios" \|\| reduceTransparency, navigation && !solid\)/);
  assert.match(tabs, /if \(keyboardVisible\) return null/);
  assert.match(tabs, /accessibilityRole="tablist"/);
  assert.match(tabs, /testID=\{/);
});

test("court design does not bypass privacy or membership gates", () => {
  const home = read("../components/HomeCourtside.tsx");
  const feed = read("../app/feed.tsx");
  const live = read("../app/fan-live.tsx");
  const groups = read("../app/team-hub/groups/index.tsx");
  const player = read("../app/players/[id].tsx");
  assert.match(home, /canReadHoopFeed/);
  assert.match(home, /canUseLiveGameHub/);
  assert.match(feed, /canWriteHoopFeed/);
  assert.match(feed, /canReadHoopFeed/);
  assert.match(live, /canUseLiveGameChat/);
  assert.match(groups, /readClubGroups/);
  assert.match(player, /readPlayerProfile/);
  assert.match(player, /player\.player_verified/);
  assert.match(player, /PlayerPassport/);
  assert.match(player, /Verified professional player/);
});

test("all five requested screens use the shared design language", () => {
  const banner = read("../components/CourtsideBanner.tsx");
  const home = read("../components/HomeCourtside.tsx");
  const feed = read("../app/feed.tsx");
  const live = read("../app/fan-live.tsx");
  const groups = read("../app/team-hub/groups/index.tsx");
  const player = read("../app/players/[id].tsx");
  assert.match(home, /ArenaHeading/);
  assert.match(home, /LinearGradient/);
  assert.match(groups, /CourtsideBanner/);
  assert.doesNotMatch(live, /CourtsideBanner/);
  assert.doesNotMatch(live, /GAME CENTER/, "Use the shared Live Games header");
  assert.doesNotMatch(feed, /CourtsideBanner/, "Build 11 uses compact feed tabs instead of a hero");
  assert.match(feed, /GlassSurface/, "Feed tabs preserve shared glass UI");
  assert.match(banner, /HOOPCHECK/);
  assert.match(banner, /HoopCheckDisplay/);
  assert.doesNotMatch(player, /LinearGradient/);
  assert.match(player, /fontFamily: "HoopCheckDisplay"[^\n]*color: theme.foreground/);
  assert.match(player, /hero: \{backgroundColor: theme.background,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border/);
  assert.match(player, /<CourtsideHeroLight/);
  assert.match(player, /accessibilityRole="header" style=\{\{\.\.\.theme\.type\.title,color:theme\.foreground\}\}>\{name\}/);
  assert.match(player, /backgroundColor:theme\.entityHero\.background/);
  assert.match(player, /ProfileAvatar/);
});

test("shared page titles and entity names keep full text at compact widths", () => {
  const header = read("../components/NativePageHeader.tsx");
  const entity = read("../components/EntityHero.tsx");
  assert.doesNotMatch(header, /numberOfLines=|adjustsFontSizeToFit/);
  assert.match(header, /accessibilityLabel=\{localizedTitle\}/);
  assert.match(header, /minWidth: 0/);
  assert.match(entity, /<Text accessibilityRole="header" style=\{\{ \.\.\.theme\.type\.title, color: theme\.foreground \}\}>\{name\}/);
  assert.match(entity, /<ShareSheet title=\{name\} path=\{path\}/);
});

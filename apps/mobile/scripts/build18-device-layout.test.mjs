import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Build 18: stack status area stays legible while detail content scrolls behind the glass", () => {
  const layout = read("../app/_layout.tsx");
  const header = read("../components/NativePageHeader.tsx");
  assert.match(layout, /headerTransparent: usesFloatingDetailHeader\(route.name,Platform.OS\)/);
  assert.doesNotMatch(layout, /headerTransparent: true/);
  assert.match(layout, /headerStyle: \{ backgroundColor: usesFloatingDetailHeader\(route.name,Platform.OS\) \? "transparent" : theme\.background \}/);
  assert.match(header, /backgroundColor: theme\.background/);
  assert.match(header, /paddingTop: insets\.top/);
  assert.match(header, /<GlassSurface navigation branded fixedBackdrop clearChrome/);
  for (const route of ["teams/[id]", "leagues/[id]", "womens/[id]", "womens/leagues/[id]", "players/[id]"]) {
    const page = read("../app/" + route + ".tsx");
    assert.doesNotMatch(page, /insets\.top/);
    if (route === "teams/[id]" || route === "womens/[id]") assert.match(page, /<TeamReferenceHero/);
    else assert.match(page, /paddingTop: 12/);
    assert.match(page, /edges=\{\["left", "right", "bottom"\]\}/);
    assert.match(page, /paddingBottom: 100/);
  }
});

test("Build 18: shared directory screens use one stack Back control", () => {
  for (const name of ["TeamDirectoryScreen", "LeagueDirectoryScreen"]) {
    const page = read("../components/" + name + ".tsx");
    assert.doesNotMatch(page, /styles\.back|router\.back\(\)|‹ Back/);
  }
  assert.match(read("../components/NativePageHeader.tsx"), /accessibilityLabel=\{nativeNavigationText\(language,"Back"\)\}/);
});

test("Home menu sits over a stable scroll viewport and stays below the measured glass header", () => {
  const page = read("../app/dashboard.tsx");
  assert.match(page, /const scrollTop=headerHeight\?\?\(insets.top\+homeChromeHeight\)/);
  assert.match(page, /pinnedHeader: \{ zIndex:2,alignItems:"stretch"/);
  assert.match(page, /<SafeAreaView edges=\{\["top"\]\} pointerEvents="box-none" style=\{\[styles\.pinnedHeader,\{backgroundColor:theme\.background\}\]\}/);
  assert.match(page, /scrollViewport: \{ flex: 1 \}/);
  assert.match(page, /styles\.accountMenu,\{top:scrollTop\+4,direction/);
  assert.match(page, /<\/DashboardScroll>\s*\{menuOpen && !searchOpen/);
  assert.match(page, /onScrollBeginDrag=\{\(\)=>setMenuOpen\(false\)\}/);
  assert.match(page, /scrollEnabled=\{!searchOpen\}/);
});

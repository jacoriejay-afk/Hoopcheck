import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("Build 18: stack headers reserve space and block scrolling content behind the status bar", () => {
  const layout = read("../app/_layout.tsx");
  const header = read("../components/NativePageHeader.tsx");
  assert.match(layout, /headerTransparent: false/);
  assert.doesNotMatch(layout, /headerTransparent: true/);
  assert.match(layout, /headerStyle: \{ backgroundColor: theme\.background \}/);
  assert.match(header, /backgroundColor: onArena \? "#09090B" : theme\.background/);
  assert.match(header, /paddingTop: insets\.top/);
  assert.match(header, /<GlassSurface navigation/);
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

test("Build 18: Home menu and search stay in flow with a dedicated scroll viewport", () => {
  const page = read("../app/dashboard.tsx");
  assert.match(page, /styles\.pinnedHeader, \{ backgroundColor: theme\.dark\?theme\.background:orangeIdentity\.lightBackground \}/);
  assert.match(page, /pinnedHeader: \{ flexShrink: 0/);
  assert.match(page, /scrollViewport: \{ flex: 1 \}/);
  assert.match(page, /alignSelf: "flex-end", direction, width: 260, maxWidth: "100%", marginTop: 6/);
  assert.doesNotMatch(page, /position: "absolute"/);
  assert.match(page, /onScrollBeginDrag=\{\(\)=>setMenuOpen\(false\)\}/);
  assert.match(page, /scrollEnabled=\{!searchOpen\}/);
});

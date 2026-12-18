import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
test("detail routes reserve measured floating-header height without duplicating safe-area clearance", () => {
  const layout = read("../app/_layout.tsx");
  const header = read("../components/NativePageHeader.tsx");
  assert.match(layout, /headerTransparent: usesFloatingDetailHeader\(route.name,Platform.OS\)/);
  assert.match(layout, /headerStyle: \{ backgroundColor: usesFloatingDetailHeader\(route.name,Platform.OS\) \? "transparent" : theme\.background \}/);
  assert.match(header, /paddingTop: insets\.top/);
  assert.match(header, /backgroundColor: theme\.background/);
  for (const route of ["players/[id]", "teams/[id]", "leagues/[id]", "womens/[id]", "womens/leagues/[id]"]) {
    const screen = read("../app/" + route + ".tsx");
    const config = layout.split("\n").find(line => line.includes('name="' + route + '"'));
    assert.ok(config, route);
    assert.doesNotMatch(config, /headerTransparent:\s*true|headerShown:\s*false/, route);
    assert.doesNotMatch(screen, /insets\.top/, route);
    assert.match(screen, /edges=\{\["left", "right", "bottom"\]\}/, route);
    assert.match(screen, /paddingBottom: 100/, route);
    assert.match(screen, /const headerInset = useDetailHeaderInset\(\)/, route);
    assert.match(screen, /contentInsetAdjustmentBehavior="never"/, route);
    if (route === "teams/[id]" || route === "womens/[id]") assert.match(screen, /<TeamReferenceHero/, route);
    else assert.match(screen, /paddingTop: 12 \+ headerInset, paddingBottom: 100/, route);
  }
  const reviewConfig = layout.split("\n").find(line => line.includes('name="teams/[id]/review"'));
  assert.ok(reviewConfig, "teams/[id]/review");
  assert.doesNotMatch(reviewConfig, /headerTransparent:\s*true|headerShown:\s*false/);
});
test("team and league identity uses a solid accent-edged section without an outlined hero card", () => {
  const hero = read("../components/EntityHero.tsx");
  const panel = read("../components/TipOffPanel.tsx");
  const team = read("../components/team-reference.tsx");
  assert.match(hero, /<TipOffPanel identityEdge testID="league-competition-masthead"/);
  assert.match(team, /<TipOffPanel identityEdge testID="team-program-hero"/);
  assert.match(panel, /backgroundColor: t\.surface, borderWidth: identityEdge \? 0 : StyleSheet\.hairlineWidth/);
  assert.match(panel, /identityEdge && \{ borderTopWidth: 2, borderTopColor: t\.accent \}/);
  assert.doesNotMatch(panel, /BlurView|GlassView/);
  assert.match(hero, /<DirectoryCrest name=\{name\}/);
  assert.match(hero, /<ShareSheet title=\{name\} path=\{path\}/);
});
test("compact score rows preserve provider freshness and unavailable scores", () => {
  const scoreboard = read("../components/Scoreboard.tsx");
  const games = read("../app/fan-live.tsx");
  assert.match(scoreboard, /size=\{featured \? 40 : 32\}/);
  assert.match(scoreboard, /score \?\? "—"/);
  assert.match(scoreboard, /providerReceiptLabel\(game\.score_updated_at, nowMs\)/);
  assert.doesNotMatch(games, /<CourtsideBanner/);
  assert.doesNotMatch(games, /<PressableCard/);
  assert.match(games, /<GameFixtureCard game=\{item\}/);
});

test("iPhone directory details draw through the dock without covering their last row", async () => {
  const { usesFloatingMainDock, mainDockScrollClearance } = await import("../src/native/mainDock.ts");
  for (const [path, file] of [
    ["/teams/example", "teams/[id]"], ["/womens/example", "womens/[id]"],
    ["/leagues/example", "leagues/[id]"], ["/womens/leagues/example", "womens/leagues/[id]"],
    ["/players/example", "players/[id]"], ["/coaches/example", "coaches/[id]"],
  ]) {
    assert.equal(usesFloatingMainDock(path, "ios"), true, path);
    assert.equal(usesFloatingMainDock(path + "/", "ios"), true, path);
    assert.equal(usesFloatingMainDock(path, "android"), false, path);
    assert.equal(usesFloatingMainDock(path, "web"), false, path);
    const screen=read("../app/" + file + ".tsx");
    assert.ok(Number(screen.match(/paddingBottom:\s*(100)/)?.[1]) > mainDockScrollClearance);
    assert.match(screen, /"bottom"\]|100\+insets\.bottom/, path);
  }
  for (const path of ["/teams/example/review", "/coaches/example/review", "/womens/leagues", "/player-market", "/messages", "/reels", "/account/edit"]) {
    assert.equal(usesFloatingMainDock(path, "ios"), false, path);
  }
  assert.doesNotMatch(read("../app/_layout.tsx"), /onArena=/);
  const header=read("../components/NativePageHeader.tsx");
  assert.match(header, /<GlassSurface navigation branded fixedBackdrop clearChrome/);
  assert.match(header, /solid=\{Platform\.OS==="android"\}/);
});

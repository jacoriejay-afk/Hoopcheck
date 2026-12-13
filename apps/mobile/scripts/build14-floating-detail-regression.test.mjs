import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
test("detail routes reserve stack header space without duplicating top safe-area clearance", () => {
  const layout = read("../app/_layout.tsx");
  const header = read("../components/NativePageHeader.tsx");
  assert.match(layout, /headerTransparent: false/);
  assert.match(layout, /headerStyle: \{ backgroundColor: theme\.background \}/);
  assert.match(header, /paddingTop: insets\.top/);
  assert.match(header, /backgroundColor: onArena \? "#09090B" : theme\.background/);
  for (const route of ["players/[id]", "teams/[id]", "leagues/[id]", "womens/[id]", "womens/leagues/[id]"]) {
    const screen = read("../app/" + route + ".tsx");
    const config = layout.split("\n").find(line => line.includes('name="' + route + '"'));
    assert.ok(config, route);
    assert.doesNotMatch(config, /headerTransparent:\s*true|headerShown:\s*false/, route);
    assert.doesNotMatch(screen, /insets\.top/, route);
    assert.match(screen, /edges=\{\["left", "right", "bottom"\]\}/, route);
    assert.match(screen, /paddingBottom: 100/, route);
    if (route === "teams/[id]" || route === "womens/[id]") assert.match(screen, /<TeamReferenceHero/, route);
    else assert.match(screen, /paddingTop: 12, paddingBottom: 100/, route);
  }
  const reviewConfig = layout.split("\n").find(line => line.includes('name="teams/[id]/review"'));
  assert.ok(reviewConfig, "teams/[id]/review");
  assert.doesNotMatch(reviewConfig, /headerTransparent:\s*true|headerShown:\s*false/);
});
test("team and league identity uses a solid accent-edged section without an outlined hero card", () => {
  const hero = read("../components/EntityHero.tsx");
  assert.match(hero, /backgroundColor: theme\.surface, borderLeftWidth: 4, borderLeftColor: theme\.button/);
  assert.doesNotMatch(hero, /borderTopWidth|\bborderWidth:/);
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
  assert.match(games, /<Scoreboard game=\{item\}/);
});

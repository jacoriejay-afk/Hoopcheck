import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { recentScoreMotion } from "../src/native/gameFreshness.ts";

const read = path => readFileSync(new URL(path,import.meta.url),"utf8");
test("only fresh and current provider timestamps within five minutes can animate a live score",()=>{
  const now=Date.parse("2026-12-14T10:15:00Z");
  assert.equal(recentScoreMotion(new Date(now-299_999).toISOString(),now),true);
  assert.equal(recentScoreMotion(new Date(now-300_000).toISOString(),now),false);
  assert.equal(recentScoreMotion(new Date(now+1).toISOString(),now),false);
  assert.equal(recentScoreMotion(null,now),false);
  assert.match(read("../components/Scoreboard.tsx"),/motionLive = active && live && recentScoreMotion\(game\.score_updated_at, nowMs\)/);
  assert.match(read("../components/Scoreboard.tsx"),/running=\{motionLive && !reduced\}/);
});
test("the refresh mark reflects real refresh state without intercepting touches",()=>{
  const mark=read("../components/BrandedRefreshFeedback.tsx");
  assert.match(mark,/if \(!refreshing \|\| Platform\.OS === "web"\) return null/);
  assert.match(mark,/pointerEvents="none"/);
  assert.match(mark,/<BrandMark size=\{22\} animated/);
  assert.match(read("../app/feed.tsx"),/onRefresh=\{\(\)=>void refreshFeed\(true\)\}/);
});
test("the dock animates its glyph, preserves immediate peer navigation, and respects reduced motion",()=>{
  const dock=read("../components/TabBar.tsx"),root=read("../app/_layout.tsx");
  assert.match(dock,/if\(reduced\|\|icon===active\)return <Ionicons[^\n]+name=\{current\?active:icon\}/);
  assert.match(dock,/const transition=\{\s*transitionProperty:\["opacity","transform"\]/);
  assert.match(dock,/router\.navigate\(mainDockRoutes\[item.id\]\)/);
  assert.match(root,/reduced \|\| peerRoutes\.has\(route\.name\) \? "none"/);
  assert.match(root,/gestureEnabled:\s*!entryRoutes\.has\(route\.name\) && route\.name !== "index" &&\s*\(Platform\.OS === "ios" \|\| !peerRoutes\.has\(route\.name\)\)/);
  assert.match(root,/contentStyle: \{ backgroundColor: theme\.background \}/);
});

test("shared Court buttons use immediate static feedback with Reduce Motion", () => {
  const source = read("../components/CourtPress.tsx");
  assert.match(source, /pressOpacity\.set\(reduced \? \.72 : withTiming\(/);
  assert.match(source, /if\(!reduced && !disabled\)\{pressScale\.set\(withSpring/);
  assert.match(source, /else\{pressScale\.set\(1\);pressOpacity\.set\(1\);\}/);
  assert.match(source, /cancelAnimation\(pressOpacity\);\s*pressScale\.set\(1\);\s*pressOpacity\.set\(pressed\.current \? \.72 : 1\)/);
});

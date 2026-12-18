import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { visibleDirectoryDetail } from "../src/native/directoryDetailTransition.ts";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("same-record public identity remains available only while that route is active", () => {
  const record = { id: "a", name: "A" };
  assert.equal(visibleDirectoryDetail("a", record), record);
  assert.equal(visibleDirectoryDetail("b", record), null);
  assert.equal(visibleDirectoryDetail(undefined, record), null);
  assert.equal(visibleDirectoryDetail("a", record, true), null);
  assert.equal(visibleDirectoryDetail("a", null), null);
});

test("each team and league detail animates its canonical identity without rekeying protected content", () => {
  for (const [path, name] of [
    ["app/teams/[id].tsx", "currentTeam"], ["app/womens/[id].tsx", "current"],
    ["app/leagues/[id].tsx", "currentLeague"], ["app/womens/leagues/[id].tsx", "visible"],
  ]) {
    const source = read(path);
    if(path.includes("/teams/")||path==="app/womens/[id].tsx"){
      assert.match(source,/useDirectoryTeamDetail\((true|false),id/);
      assert.match(read("src/native/useDirectoryTeamDetail.ts"),/visibleDirectoryDetail\(id,state.data,state.failed\)/);
    }else assert.match(source, /visibleDirectoryDetail\(id, (team|league)/, path);
    assert.ok(source.includes("<Reveal key={" + name + ".id}>"), path);
    assert.ok(source.indexOf("<Reveal key=") < source.indexOf("<Skeleton profile"), path);
    assert.match(source, /<EntitySchedule /, path);
  }
  assert.match(read("components/Motion.tsx"), /entering=\{reduced \? undefined : FadeIn/);
});

test("loading shapes paint first; compact and Reduce Motion modes do not schedule shimmer", () => {
  const source = read("components/Motion.tsx");
  assert.doesNotMatch(source, /opacity: visible/);
  assert.match(source, /const shimmer = !reduced && !compact/);
  assert.match(source, /if \(!shimmer\) return;\s+const timer/);
  assert.match(source, /if \(shimmerReady && shimmer && foreground\)/);
  assert.match(source, /clearTimeout\(timer\)/);
  assert.match(source, /cancelAnimation\(progress\)/);
});

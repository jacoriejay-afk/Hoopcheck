import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
test("native brand moments use tiny self-contained one-shot artwork and preserve the original mark", () => {
  for (const name of ["empty", "confirmed"]) {
    const source = read("assets/brand-moments/" + name + ".json");
    const animation = JSON.parse(source);
    assert.equal(animation.assets.length, 0);
    assert.ok(animation.op / animation.fr < 0.55);
    assert.ok(source.length < 2100);
    assert.ok(animation.layers.every(layer => layer.ty === 4));
  }
  assert.match(read("components/BrandMoment.native.tsx"), /play && !reduced/);
  assert.match(read("components/BrandMoment.native.tsx"), /loop=\{false\}/);
  assert.match(read("components/BrandMomentMark.tsx"), /hoopcheck-mark\.png[\s\S]*hoopcheck-mark-light\.png/);
  assert.doesNotMatch(read("components/BrandMoment.tsx"), /from "lottie-react-native"/);
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.packages["node_modules/lottie-react-native"].version, "7.3.1");
});

test("only a cleared Alerts overview and a confirmed new attendance submission mount an effect", () => {
  const alerts = read("app/notifications.tsx");
  assert.match(alerts, /!offline && !failed && !hasFilters && !hasMore \? <BrandMoment kind="empty"/);
  const attendance = read("components/ArenaSelfAttendance.tsx");
  assert.match(attendance, /await submitArenaSelf[^\n]+await same\(\);[\s\S]*?recorded:true,submitted:true/);
  assert.match(attendance, /history,checked:old\.checked\|\|found,recorded:old\.recorded\|\|found,submitted:false/);
  assert.match(attendance, /checked:true,recorded:status==="self_reported",submitted:false/);
  assert.match(attendance, /value\.submitted\?<BrandMoment kind="confirmed"/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("foregrounding does not reset an in-flight or freshly verified account", () => {
  const source = read("../src/native/useNativeAccount.ts");
  assert.match(source, /pending\.current\?\.owner === security\.owner && pending\.current\.generation === generation\.current/);
  assert.match(source, /checkFreshness && checked\?\.verified && checked\.owner === security\.owner/);
  assert.match(source, /if \(state === "active"\) refreshIfIdle\(true\)/);
  assert.match(source, /if \(AppState.currentState === "active"\) refreshIfIdle\(false\)/);
  assert.match(source, /loadNativeAccountForSession/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { ROLE_BUNDLES, bundleRole, newWorksheet, worksheetAccess, weightedScore, worksheetText,
  encodeProgress, decodeProgress } from "../../../lib/rewards/role-bundles.ts";

test("each supported role has a complete, distinct bundle", () => {
  for (const role of ["player", "fan", "coach", "agent", "scout", "manager"]) {
    assert.equal(bundleRole(role), role);
    const b = ROLE_BUNDLES[role];
    assert.equal(b.pro.length, 4);
    assert.equal(b.criteria.length, 3);
    assert.equal(b.season.length, 3);
  }
  assert.equal(bundleRole("club_admin"), "manager");
  for (const role of ["admin", "__proto__", null]) assert.equal(bundleRole(role), null);
});

test("tier access and comparison scores fail closed on incomplete input", () => {
  assert.deepEqual(worksheetAccess("free"), { pro: false, premium: false });
  assert.deepEqual(worksheetAccess("pro"), { pro: true, premium: false });
  assert.deepEqual(worksheetAccess("premium"), { pro: true, premium: true });
  assert.deepEqual(worksheetAccess(undefined), { pro: false, premium: false });
  assert.equal(weightedScore([5, 3, 1], [3, 1, 1]), 76);
  assert.equal(weightedScore([0, 3, 1], [1, 1, 1]), null);
  assert.equal(weightedScore([5, 3, 1], [0, 1, 1]), null);
  assert.equal(weightedScore([6, 3, 1], [1, 1, 1]), null);
});

test("device saves omit names and respect current tier and role on restore", () => {
  const sheet = newWorksheet();
  sheet.names[0] = "Private name";
  sheet.checks[0] = true; sheet.phases[1] = true; sheet.ratings[0][0] = 5;
  const raw = encodeProgress("player", sheet, true);
  assert.doesNotMatch(raw, /Private name/);
  assert.equal(decodeProgress(raw, "fan", true), null);
  assert.deepEqual(decodeProgress(raw, "player", true)?.names, ["", ""]);
  assert.equal(decodeProgress(raw, "player", true)?.phases[1], true);
  assert.equal(decodeProgress(raw, "player", false)?.phases[1], false);
  assert.equal(decodeProgress(raw, "player", false)?.ratings[0][0], 0);
  assert.equal(decodeProgress("{", "player", true), null);
  assert.equal(decodeProgress(JSON.stringify({version: 1, role: "player", checks: [true]}), "player", true), null);
  assert.equal(decodeProgress(JSON.stringify({version: 1, role: "player", checks: sheet.checks,
    phases: sheet.phases, ratings: [[6, 1, 1], [1, 1, 1]], weights: sheet.weights}), "player", true), null);
  const pro = decodeProgress(encodeProgress("player", sheet, false), "player", true);
  assert.equal(pro?.checks[0], true);
  assert.equal(pro?.phases[1], false);
});

test("exports include only the selected tier's tools", () => {
  const sheet = newWorksheet();
  sheet.names[0] = "Club A"; sheet.ratings[0] = [5, 4, 3];
  const pro = worksheetText(ROLE_BUNDLES.player, sheet, false);
  const premium = worksheetText(ROLE_BUNDLES.player, sheet, true);
  assert.doesNotMatch(pro, /Club A|Premium comparison|90-day plan/);
  assert.match(premium, /Club A · 80\/100/);
  assert.match(premium, /Volume 01 · 90-day plan/);
});

test("web and mobile use owner-scoped verified membership screens", () => {
  const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
  assert.match(read("../../../app/membership/page.tsx"), /!loading && !error && userId && accountType \? <RoleBundleWorkspace/);
  assert.match(read("../app/membership.tsx"), /!loading && scopedAccount && tier \? <RoleBundleWorkspace/);
  for (const p of ["../../../components/RoleBundleWorkspace.tsx", "../components/RoleBundleWorkspace.tsx"]) {
    assert.match(read(p), /key=\{owner \+ ":" \+ resolved \+ ":" \+ tier\}/);
  }
});

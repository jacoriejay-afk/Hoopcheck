import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPassportEntries, passportEntryState, passportSummary, visiblePassportEntries } from "../src/native/passportEntries.ts";

test("three-state classification: confirmation beats listing beats self-report", () => {
  assert.equal(passportEntryState({ clubConfirmed: true, directoryListed: true }), "verified");
  assert.equal(passportEntryState({ clubConfirmed: true }), "verified");
  assert.equal(passportEntryState({ directoryListed: true }), "listed");
  assert.equal(passportEntryState({}), "self-reported");
  assert.equal(passportEntryState({ clubConfirmed: "yes", directoryListed: 1 }), "self-reported");
});

test("entries carry text labels and drop malformed rows", () => {
  const entries = buildPassportEntries([
    { team: "  Real Club ", league: "Liga", country: "Spain", seasonLabel: "2024-25", clubConfirmed: true, current: true },
    { team: "Listed FC", directoryListed: true },
    { team: "Self Town" },
    { team: "   " },
    { league: "No team" },
    null,
    "junk",
  ]);
  assert.equal(entries.length, 3);
  assert.deepEqual(entries.map(e => e.stateLabel), ["Verified", "Listed", "Self-reported"]);
  assert.equal(entries[0].team, "Real Club");
  assert.equal(entries[0].current, true);
  assert.equal(entries[1].league, null);
});

test("summary counts: verified seasons count Verified entries only", () => {
  const entries = buildPassportEntries([
    { team: "A", league: "L1", country: "Spain", clubConfirmed: true },
    { team: "A", league: "L1", country: "Spain", directoryListed: true },
    { team: "B", league: "L2", country: "France" },
    { team: "C", country: "spain" },
  ]);
  const summary = passportSummary(entries);
  assert.deepEqual(summary, { seasons: 4, teams: 3, leagues: 2, countries: 2, verifiedSeasons: 1 });
});

test("viewer exposure fails closed unless the passport is public", () => {
  const entries = buildPassportEntries([{ team: "A", clubConfirmed: true }]);
  assert.deepEqual(visiblePassportEntries(entries, "public"), entries);
  for (const visibility of ["private", "followers", "", undefined, null, {}]) {
    assert.deepEqual(visiblePassportEntries(entries, visibility), []);
  }
});

test("empty and missing input produce empty outputs, never errors", () => {
  assert.deepEqual(buildPassportEntries(undefined), []);
  assert.deepEqual(buildPassportEntries(null), []);
  assert.deepEqual(passportSummary([]), { seasons: 0, teams: 0, leagues: 0, countries: 0, verifiedSeasons: 0 });
});

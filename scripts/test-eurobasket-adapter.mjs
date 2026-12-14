import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const load = (path, requires = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, (key) => { if (Object.hasOwn(requires, key)) return requires[key]; throw Error("Unexpected import " + key); }); return exports; };
const rights = load("../lib/hoopdata-provider-rights.ts");
const eb = load("../lib/eurobasket-adapter.ts", { "./hoopdata-provider-rights": rights, "./directory-sync/types": {} });

// Fixture in Eurobasket's publicly documented page shape. Synthetic person;
// no real Eurobasket data is reproduced and no network is used.
const playerPage = {
  name: "Fixture Guard", heightCm: 191, weightKg: 84, born: "Mar 4, 1999", birthPlace: "Baku",
  nationality: "Azerbaijan", position: "PG", currentTeam: "Fixture BC",
  career: [
    { season: "2023-2024", team: "Fixture BC", league: "ABL", country: "Azerbaijan" },
    { season: "2022-2023", team: "Fixture BC", league: "ABL", country: "Azerbaijan" },
    { season: "not-a-season", team: "Dropped Row", league: "ABL", country: "Azerbaijan" },
  ],
};

test("player page maps into the directory model; malformed career rows drop", () => {
  const mapped = eb.mapEurobasketPlayer(playerPage);
  assert.equal(mapped.displayName, "Fixture Guard");
  assert.equal(mapped.birthdate, "1999-03-04");
  assert.equal(mapped.height, "191 cm");
  assert.equal(mapped.source, "eurobasket");
  assert.equal(mapped.careerStops.length, 2);
  assert.equal(mapped.careerStops[0].teamName, "Fixture BC");
  assert.throws(() => eb.mapEurobasketPlayer({ name: "  " }));
});

test("born-date parsing handles Eurobasket and ISO shapes only", () => {
  assert.equal(eb.parseEurobasketBorn("Dec 30, 1984"), "1984-12-30");
  assert.equal(eb.parseEurobasketBorn("1984-12-30T00:00:00Z"), "1984-12-30");
  assert.equal(eb.parseEurobasketBorn("30 Dec 1984"), null);
  assert.equal(eb.parseEurobasketBorn(null), null);
});

test("team page maps without inventing an external id", () => {
  const { team, rosterNames } = eb.mapEurobasketTeam({ name: "Fixture BC", country: "Azerbaijan", city: "Baku", league: "ABL", roster: [{ name: "Fixture Guard" }, { name: " " }] });
  assert.equal(team.externalId, null);
  assert.equal(team.leagueName, "ABL");
  assert.deepEqual(rosterNames, ["Fixture Guard"]);
});

const grant = {
  provider: "eurobasket", competitionId: "league-1", kind: "directory", plan: "trial",
  evidenceRef: "review-1", reviewerId: "owner", reviewedAt: "2026-12-01T00:00:00Z", validUntil: "2027-06-01T00:00:00Z",
  uses: ["evaluate", "web-display"], status: "approved", retentionHours: 24,
  attribution: "Data: Eurobasket", upstreamRightsConfirmed: true, artworkPermissionConfirmed: false, appStorePermissionConfirmed: false,
};
const now = new Date("2026-12-10T00:00:00Z");

test("rights gate: adapter flag off denies even with an approved grant", () => {
  const verdict = eb.assertEurobasketUseAllowed({ grants: [grant], competitionId: "league-1", kind: "directory", use: "evaluate", plan: "trial", now, env: {} });
  assert.equal(verdict.allowed, false); assert.equal(verdict.reason, "adapter-disabled");
});

test("rights gate: flag on + approved grant allows; missing grant denies", () => {
  const env = { HOOPCHECK_EUROBASKET_ADAPTER_ENABLED: "true" };
  const ok = eb.assertEurobasketUseAllowed({ grants: [grant], competitionId: "league-1", kind: "directory", use: "evaluate", plan: "trial", now, env });
  assert.equal(ok.allowed, true);
  const denied = eb.assertEurobasketUseAllowed({ grants: [], competitionId: "league-1", kind: "directory", use: "evaluate", plan: "trial", now, env });
  assert.equal(denied.allowed, false);
});

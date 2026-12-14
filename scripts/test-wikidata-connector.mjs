import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const load = (path, requires = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, (key) => { if (Object.hasOwn(requires, key)) return requires[key]; throw Error("Unexpected import " + key); }); return exports; };
const wd = load("../lib/wikidata-basketball.ts");
// Recorded fixtures only; no network in tests. Q36159 is LeBron James's real
// Wikidata item; Q999xxx ids are synthetic fixture ids in the same shape.
const playersFixture = JSON.parse(readFileSync(new URL("./fixtures/wikidata-sparql-players.json", import.meta.url), "utf8"));
const teamsFixture = JSON.parse(readFileSync(new URL("./fixtures/wikidata-sparql-teams.json", import.meta.url), "utf8"));

test("SPARQL builders pin validated QIDs and reject bad input", () => {
  const sparql = wd.buildWikidataPlayerSparql(["Q36159", "Q36159", "Q999001"]);
  assert.match(sparql, /wd:Q36159 wd:Q999001/);
  assert.match(sparql, /wdt:P106 wd:Q3665646/);
  assert.throws(() => wd.buildWikidataPlayerSparql(["Q0", "X123", "../etc"]));
  assert.throws(() => wd.buildWikidataPlayerSparql([]));
  assert.throws(() => wd.buildWikidataTeamSparql(Array.from({ length: 101 }, (_, i) => "Q" + (i + 1))));
});

test("player fixture parses into the directory model with provenance", () => {
  const players = wd.parseWikidataPlayers(playersFixture);
  assert.equal(players.length, 2);
  const mapped = wd.mapWikidataPlayerToDirectory(players[0]);
  assert.equal(mapped.externalId, "Q36159");
  assert.equal(mapped.displayName, "LeBron James");
  assert.equal(mapped.firstName, "LeBron"); assert.equal(mapped.lastName, "James");
  assert.equal(mapped.birthdate, "1984-12-30");
  assert.equal(mapped.height, "206 cm");
  assert.equal(mapped.position, "small forward");
  assert.equal(mapped.currentTeam, "Los Angeles Lakers");
  assert.equal(mapped.source, "wikidata");
});

test("sparse fixture rows stay sparse: missing fields map to null, never invented", () => {
  const sparse = wd.mapWikidataPlayerToDirectory(wd.parseWikidataPlayers(playersFixture)[1]);
  assert.equal(sparse.height, null); assert.equal(sparse.position, null);
  assert.equal(sparse.birthdate, null); assert.equal(sparse.currentTeam, null);
  assert.equal(sparse.nationality, "Azerbaijan");
});

test("coverage audit reports sparsity honestly", () => {
  const audit = wd.auditWikidataPlayerCoverage(wd.parseWikidataPlayers(playersFixture));
  assert.deepEqual(audit, { source: "wikidata", total: 2, withBirthdate: 1, withNationality: 2, withHeight: 1, withPosition: 1, withCurrentTeam: 1, complete: 1 });
});

test("team fixture parses and maps; missing league stays null", () => {
  const teams = wd.parseWikidataTeams(teamsFixture);
  assert.equal(teams.length, 2);
  assert.equal(wd.mapWikidataTeamToDirectory(teams[0]).leagueName, "Azerbaijan Basketball League");
  assert.equal(wd.mapWikidataTeamToDirectory(teams[1]).leagueName, null);
});

test("malformed payloads parse to empty, never throw", () => {
  assert.deepEqual(wd.parseWikidataPlayers(null), []);
  assert.deepEqual(wd.parseWikidataPlayers({ results: { bindings: [{ playerLabel: { value: "No Qid" } }] } }), []);
  assert.deepEqual(wd.parseWikidataTeams("nope"), []);
});

test("sync entry point is flag-gated and fails before any network use when off", async () => {
  await assert.rejects(
    wd.syncWikidataPlayers(["Q36159"], {}, () => { throw Error("network must not be called"); }),
    { message: "Wikidata sync is disabled" },
  );
  let seenUrl = "";
  const result = await wd.syncWikidataPlayers(["Q36159"], { HOOPCHECK_WIKIDATA_SYNC_ENABLED: "true" }, async (url) => {
    seenUrl = String(url);
    return { ok: true, status: 200, json: async () => playersFixture };
  });
  assert.match(seenUrl, /^https:\/\/query\.wikidata\.org\/sparql\?query=/);
  assert.equal(result.players.length, 2);
  assert.equal(result.coverage.total, 2);
});
